import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  AtSign,
  CalendarClock,
  Film,
  Hash,
  ImagePlus,
  Music,
  Send,
  X,
} from 'lucide-react';
import type { FediverseClient } from '../api/client';
import type {
  Account,
  CreateStatusPayload,
  Status,
  StatusTag,
  StatusVisibility,
} from '../types/mastodon';
import { formatCount, getDisplayName } from '../utils/format';
import {
  getActiveHashtagAtCursor,
  rankSimilarHashtags,
  type ActiveHashtagToken,
  type RankedHashtag,
} from '../utils/hashtags';
import {
  getActiveMentionAtCursor,
  rankMentionAccounts,
  type ActiveMentionToken,
  type RankedMentionAccount,
} from '../utils/mentions';
import {
  formatScheduledCountdown,
  formatScheduledDateTime,
  getDefaultScheduledDate,
  getMinScheduledDate,
  getTomorrowMorningDate,
  toLocalDateTimeInputValue,
  validateScheduledAt,
} from '../utils/scheduledStatuses';

const MAX_ATTACHMENTS = 4;
const MAX_ALT_TEXT_LENGTH = 1500;

interface DraftAttachment {
  id: string;
  file: File;
  previewUrl: string;
  kind: 'image' | 'video' | 'audio';
  description: string;
}

interface ComposerProps {
  client?: FediverseClient;
  currentUser: Account;
  maxCharacters?: number;
  knownHashtags?: StatusTag[];
  knownAccounts?: Account[];
  replyTo?: Status | null;
  placeholder?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  constrainHeight?: boolean;
  onSubmit: (payload: CreateStatusPayload) => Promise<void>;
}

const VISIBILITY_LABELS: Record<StatusVisibility, string> = {
  public: 'Öffentlich',
  unlisted: 'Nicht gelistet',
  private: 'Nur Follower',
  direct: 'Direkt',
};

export function Composer({
  client,
  currentUser,
  maxCharacters = 500,
  knownHashtags = [],
  knownAccounts = [],
  replyTo,
  placeholder = 'Was passiert gerade?',
  submitLabel = 'Posten',
  autoFocus = false,
  constrainHeight = false,
  onSubmit,
}: ComposerProps) {
  const initialMention =
    replyTo && replyTo.account.id !== currentUser.id ? `@${replyTo.account.acct} ` : '';
  const minHeight = replyTo ? 80 : 60;

  const [text, setText] = useState(initialMention);
  const [cursorPos, setCursorPos] = useState(initialMention.length);
  const [showCw, setShowCw] = useState(Boolean(replyTo?.spoiler_text));
  const [spoilerText, setSpoilerText] = useState(replyTo?.spoiler_text || '');
  const [visibility, setVisibility] = useState<StatusVisibility>(
    replyTo?.visibility || 'public',
  );
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledInput, setScheduledInput] = useState('');
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [animateHeight, setAnimateHeight] = useState(false);

  // Hashtag & mention autocomplete state
  const [remoteTags, setRemoteTags] = useState<StatusTag[]>([]);
  const [searchingTags, setSearchingTags] = useState(false);
  const [remoteAccounts, setRemoteAccounts] = useState<Account[]>([]);
  const [searchingAccounts, setSearchingAccounts] = useState(false);
  const [dismissedTokenKey, setDismissedTokenKey] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentsRef = useRef<DraftAttachment[]>([]);
  const lastMeasuredWidthRef = useRef<number>(0);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const syncTextareaHeight = useCallback(() => {
    const textarea = textareaRef.current;
    const shell = shellRef.current;
    const mirror = mirrorRef.current;
    if (!textarea || !shell || !mirror) return;

    const rawMirrorHeight = Math.ceil(mirror.scrollHeight);
    const maxAllowed = constrainHeight
      ? Math.max(minHeight, Math.floor(window.innerHeight * 0.48))
      : Infinity;

    let nextHeight = Math.max(minHeight, rawMirrorHeight);
    let isCapped = false;

    if (nextHeight > maxAllowed) {
      nextHeight = maxAllowed;
      isCapped = true;
    }

    // Update the textarea height immediately without CSS transitions so the browser
    // never scrolls top lines upward while the outer shell animates smoothly.
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = isCapped ? 'auto' : 'hidden';

    if (!isCapped && textarea.scrollHeight > nextHeight) {
      nextHeight = textarea.scrollHeight;
      textarea.style.height = `${nextHeight}px`;
    }

    if (!isCapped) {
      textarea.scrollTop = 0;
    }

    shell.style.height = `${nextHeight}px`;
  }, [constrainHeight, minHeight]);

  useLayoutEffect(() => {
    syncTextareaHeight();
  }, [text, syncTextareaHeight]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      setAnimateHeight(true);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;

    lastMeasuredWidthRef.current = shell.clientWidth;

    const handleWindowResize = () => {
      if (constrainHeight) {
        syncTextareaHeight();
      }
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextWidth = Math.round(entry.contentRect.width);
        if (nextWidth !== lastMeasuredWidthRef.current) {
          lastMeasuredWidthRef.current = nextWidth;
          syncTextareaHeight();
        }
      });
      observer.observe(shell);
    }

    window.addEventListener('resize', handleWindowResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [constrainHeight, syncTextareaHeight]);

  const activeHashtag: ActiveHashtagToken | null = useMemo(
    () => getActiveHashtagAtCursor(text, cursorPos),
    [text, cursorPos],
  );

  const activeMention: ActiveMentionToken | null = useMemo(
    () => getActiveMentionAtCursor(text, cursorPos),
    [text, cursorPos],
  );

  const activeTokenKey = activeHashtag
    ? `#${activeHashtag.start}:${activeHashtag.query}`
    : activeMention
      ? `@${activeMention.start}:${activeMention.query}`
      : null;
  const isDismissed = activeTokenKey !== null && dismissedTokenKey === activeTokenKey;

  // Query server for similar existing hashtags when user types a hashtag
  useEffect(() => {
    if (!client || !activeHashtag || isDismissed) {
      return;
    }

    const query = activeHashtag.query;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setSearchingTags(true);
      try {
        const primary = await client.searchHashtags(query, 10);
        if (cancelled) return;

        let combined = primary;
        // If user typed a longer tag with few direct hits (e.g. slight variation/typo),
        // also query a shorter prefix so similar existing hashtags are discovered.
        if (query.length >= 4 && primary.length < 3) {
          const prefix = query.slice(0, 3);
          try {
            const broader = await client.searchHashtags(prefix, 10);
            if (!cancelled && broader.length > 0) {
              combined = [...primary, ...broader];
            }
          } catch {
            // Non-fatal fallback
          }
        }

        if (!cancelled) {
          setRemoteTags(combined);
        }
      } catch {
        if (!cancelled) {
          setRemoteTags([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingTags(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [client, activeHashtag, isDismissed]);

  // Query server for known accounts when user types @HANDLE or @HANDLE@SERVERNAME
  useEffect(() => {
    if (!client || !activeMention || isDismissed) {
      return;
    }

    const { query, handleQuery, serverQuery } = activeMention;
    const primaryQuery = serverQuery === '' ? handleQuery : query;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setSearchingAccounts(true);
      try {
        const primary = await client.searchAccounts(primaryQuery, 10);
        if (cancelled) return;

        let combined = primary;
        // If user is filtering by @handle@server and the instance returned few matches,
        // also query by handle alone so client-side ranking can filter matching servers.
        if (serverQuery && primary.length < 3 && handleQuery.length >= 1) {
          try {
            const broader = await client.searchAccounts(handleQuery, 10);
            if (!cancelled && broader.length > 0) {
              combined = [...primary, ...broader];
            }
          } catch {
            // Non-fatal fallback
          }
        }

        if (!cancelled) {
          setRemoteAccounts(combined);
        }
      } catch {
        if (!cancelled) {
          setRemoteAccounts([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingAccounts(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [client, activeMention, isDismissed]);

  const hashtagSuggestions: RankedHashtag[] = useMemo(() => {
    if (!activeHashtag || isDismissed) return [];
    const candidates = [...remoteTags, ...knownHashtags];
    return rankSimilarHashtags(activeHashtag.query, candidates, 6);
  }, [activeHashtag, isDismissed, remoteTags, knownHashtags]);

  const mentionSuggestions: RankedMentionAccount[] = useMemo(() => {
    if (!activeMention || isDismissed) return [];
    const candidates = [
      ...remoteAccounts,
      ...knownAccounts,
      ...(replyTo ? [replyTo.account] : []),
    ];
    return rankMentionAccounts(activeMention.query, candidates, 6);
  }, [activeMention, isDismissed, remoteAccounts, knownAccounts, replyTo]);

  const showHashtagPopover =
    Boolean(activeHashtag) && !isDismissed && (hashtagSuggestions.length > 0 || searchingTags);
  const showMentionPopover =
    Boolean(activeMention) &&
    !isDismissed &&
    (mentionSuggestions.length > 0 || searchingAccounts);
  const showSuggestionsPopover = showHashtagPopover || showMentionPopover;

  const activeSuggestionCount = showHashtagPopover
    ? hashtagSuggestions.length
    : showMentionPopover
      ? mentionSuggestions.length
      : 0;
  const safeHighlightIndex =
    activeSuggestionCount > 0 ? Math.min(highlightedIndex, activeSuggestionCount - 1) : 0;

  const totalLength = text.length + (showCw ? spoilerText.length : 0);
  const remaining = maxCharacters - totalLength;
  const isOver = remaining < 0;
  const isEmpty = text.trim().length === 0 && attachments.length === 0;

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setError(`Maximal ${MAX_ATTACHMENTS} Anhänge pro Beitrag möglich.`);
      return;
    }

    const accepted: DraftAttachment[] = [];
    let skippedUnsupported = false;
    let skippedLimit = false;

    for (const file of incoming) {
      if (accepted.length >= remainingSlots) {
        skippedLimit = true;
        break;
      }

      let kind: DraftAttachment['kind'] | null = null;
      if (file.type.startsWith('image/')) {
        kind = 'image';
      } else if (file.type.startsWith('video/')) {
        kind = 'video';
      } else if (file.type.startsWith('audio/')) {
        kind = 'audio';
      }

      if (!kind) {
        skippedUnsupported = true;
        continue;
      }

      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        kind,
        description: '',
      });
    }

    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }

    if (skippedUnsupported) {
      setError('Nur Bild-, Video- und Audiodateien können angehängt werden.');
    } else if (skippedLimit) {
      setError(`Es wurden nur die ersten ${MAX_ATTACHMENTS} Anhänge übernommen.`);
    } else {
      setError(null);
    }
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      addFiles(e.target.files);
    }
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = e.clipboardData?.files;
    if (!files || files.length === 0) return;
    const mediaFiles = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/') || f.type.startsWith('audio/'),
    );
    if (mediaFiles.length > 0) {
      e.preventDefault();
      addFiles(mediaFiles);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  }

  function updateAttachmentDescription(id: string, description: string) {
    setAttachments((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, description: description.slice(0, MAX_ALT_TEXT_LENGTH) }
          : item,
      ),
    );
  }

  function applyHashtagSuggestion(tag: StatusTag) {
    if (!activeHashtag) return;
    const before = text.slice(0, activeHashtag.start);
    const after = text.slice(activeHashtag.end);
    const needsSpace = after.length === 0 || !/^\s/.test(after);
    const insertion = `#${tag.name}${needsSpace ? ' ' : ''}`;
    const nextText = `${before}${insertion}${after}`;
    const nextCursor = before.length + insertion.length;

    setText(nextText);
    setCursorPos(nextCursor);
    setDismissedTokenKey(null);
    setHighlightedIndex(0);

    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function applyMentionSuggestion(account: Account) {
    if (!activeMention) return;
    const before = text.slice(0, activeMention.start);
    const after = text.slice(activeMention.end);
    const needsSpace = after.length === 0 || !/^\s/.test(after);
    const insertion = `@${account.acct}${needsSpace ? ' ' : ''}`;
    const nextText = `${before}${insertion}${after}`;
    const nextCursor = before.length + insertion.length;

    setText(nextText);
    setCursorPos(nextCursor);
    setDismissedTokenKey(null);
    setHighlightedIndex(0);

    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  const scheduleValidation = showSchedule ? validateScheduledAt(scheduledInput) : null;
  const minScheduledInput = showSchedule ? toLocalDateTimeInputValue(getMinScheduledDate()) : '';

  function handleToggleSchedule() {
    setShowSchedule((prev) => {
      const next = !prev;
      if (next && !scheduledInput) {
        setScheduledInput(toLocalDateTimeInputValue(getDefaultScheduledDate()));
      }
      if (!next) {
        setScheduledInput('');
      }
      return next;
    });
    setError(null);
  }

  function applySchedulePreset(date: Date) {
    setShowSchedule(true);
    setScheduledInput(toLocalDateTimeInputValue(date));
    setError(null);
  }

  async function submitPost() {
    if (isEmpty || isOver || submitting) return;

    let scheduledAtIso: string | undefined;
    if (showSchedule) {
      const liveValidation = validateScheduledAt(scheduledInput);
      if (!liveValidation.valid) {
        setError(liveValidation.error);
        return;
      }
      scheduledAtIso = liveValidation.isoString;
    }

    setSubmitting(true);
    setError(null);
    try {
      let mediaIds: string[] | undefined;

      if (attachments.length > 0) {
        if (!client) {
          throw new Error('Medien-Upload ist derzeit nicht verfügbar.');
        }
        setUploadingMedia(true);
        mediaIds = [];
        for (const item of attachments) {
          const uploaded = await client.uploadMedia(
            item.file,
            item.description.trim() || undefined,
          );
          mediaIds.push(uploaded.id);
        }
        setUploadingMedia(false);
      }

      await onSubmit({
        status: text.trim(),
        in_reply_to_id: replyTo?.id,
        visibility,
        spoiler_text: showCw && spoilerText.trim() ? spoilerText.trim() : undefined,
        sensitive: showCw && spoilerText.trim().length > 0,
        media_ids: mediaIds,
        scheduled_at: scheduledAtIso,
      });

      for (const item of attachments) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setAttachments([]);
      setText(replyTo ? initialMention : '');
      setCursorPos(replyTo ? initialMention.length : 0);
      setRemoteTags([]);
      setRemoteAccounts([]);
      setDismissedTokenKey(null);
      setShowSchedule(false);
      setScheduledInput('');
      if (!replyTo) {
        setSpoilerText('');
        setShowCw(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Post konnte nicht gesendet werden.');
    } finally {
      setUploadingMedia(false);
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitPost();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (showSuggestionsPopover && activeSuggestionCount > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % activeSuggestionCount);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex(
          (prev) => (prev - 1 + activeSuggestionCount) % activeSuggestionCount,
        );
        return;
      }
      if ((e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        if (showHashtagPopover) {
          applyHashtagSuggestion(hashtagSuggestions[safeHighlightIndex].tag);
        } else if (showMentionPopover) {
          applyMentionSuggestion(mentionSuggestions[safeHighlightIndex].account);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDismissedTokenKey(activeTokenKey);
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitPost();
    }
  }

  function syncCursorFromElement(el: HTMLTextAreaElement) {
    setCursorPos(el.selectionStart ?? el.value.length);
  }

  return (
    <form className="composer" onSubmit={handleFormSubmit}>
      <img
        src={currentUser.avatar}
        alt={getDisplayName(currentUser)}
        className="avatar"
      />
      <div className="composer-body">
        {replyTo && (
          <div className="composer-reply-hint">
            Antwort an <strong>@{replyTo.account.acct}</strong>
          </div>
        )}

        {showCw && (
          <input
            type="text"
            className="composer-cw-input"
            placeholder="Inhaltswarnung / Thema (optional)…"
            value={spoilerText}
            onChange={(e) => setSpoilerText(e.target.value)}
          />
        )}

        <div className="composer-input-wrap">
          <div
            ref={shellRef}
            className={`composer-textarea-shell ${animateHeight ? 'is-animated' : ''}`}
            onScroll={(e) => {
              e.currentTarget.scrollTop = 0;
            }}
          >
            <textarea
              ref={textareaRef}
              className="composer-textarea"
              placeholder={placeholder}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCursorPos(e.target.selectionStart ?? e.target.value.length);
                setDismissedTokenKey(null);
                setHighlightedIndex(0);
              }}
              onClick={(e) => syncCursorFromElement(e.currentTarget)}
              onKeyUp={(e) => syncCursorFromElement(e.currentTarget)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              rows={replyTo ? 3 : 2}
              autoFocus={autoFocus}
              aria-label={replyTo ? 'Antwort verfassen' : 'Neuen Beitrag verfassen'}
              aria-autocomplete={showSuggestionsPopover ? 'list' : 'none'}
              aria-expanded={showSuggestionsPopover}
            />
          </div>

          <div
            ref={mirrorRef}
            className="composer-textarea-mirror"
            aria-hidden="true"
          >
            {text ? `${text}\u200b` : '\u200b'}
          </div>

          {showHashtagPopover && (
            <div
              className="hashtag-suggestions"
              role="listbox"
              aria-label="Ähnliche vorhandene Hashtags"
            >
              <div className="hashtag-suggestions-header">
                <span className="hashtag-suggestions-title">
                  <Hash size={13} />
                  <span>Ähnliche vorhandene Hashtags</span>
                </span>
                {searchingTags && (
                  <span
                    className="spinner"
                    style={{ width: 13, height: 13, borderWidth: 2 }}
                    aria-label="Suche Hashtags"
                  />
                )}
              </div>

              {hashtagSuggestions.length === 0 ? (
                <div className="hashtag-suggestion-empty">Suche passende Hashtags…</div>
              ) : (
                hashtagSuggestions.map((item, idx) => (
                  <button
                    key={item.tag.name.toLowerCase()}
                    type="button"
                    role="option"
                    aria-selected={idx === safeHighlightIndex}
                    className={`hashtag-suggestion-item ${
                      idx === safeHighlightIndex ? 'active' : ''
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyHashtagSuggestion(item.tag);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                  >
                    <div className="hashtag-suggestion-main">
                      <span className="hashtag-suggestion-name">#{item.tag.name}</span>
                      {item.recentUses > 0 && (
                        <span className="hashtag-suggestion-meta">
                          {formatCount(item.recentUses)} Beiträge
                        </span>
                      )}
                    </div>
                    <span className={`hashtag-match-badge ${item.matchKind}`}>
                      {item.matchKind === 'exact'
                        ? 'Vorhanden'
                        : item.matchKind === 'prefix'
                          ? 'Vorschlag'
                          : 'Ähnlich'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {showMentionPopover && (
            <div
              className="hashtag-suggestions"
              role="listbox"
              aria-label="Bekannte Accounts"
            >
              <div className="hashtag-suggestions-header">
                <span className="hashtag-suggestions-title">
                  <AtSign size={13} />
                  <span>Bekannte Accounts</span>
                </span>
                {searchingAccounts && (
                  <span
                    className="spinner"
                    style={{ width: 13, height: 13, borderWidth: 2 }}
                    aria-label="Suche Accounts"
                  />
                )}
              </div>

              {mentionSuggestions.length === 0 ? (
                <div className="hashtag-suggestion-empty">Suche passende Accounts…</div>
              ) : (
                mentionSuggestions.map((item, idx) => (
                  <button
                    key={item.account.acct.toLowerCase()}
                    type="button"
                    role="option"
                    aria-selected={idx === safeHighlightIndex}
                    className={`hashtag-suggestion-item ${
                      idx === safeHighlightIndex ? 'active' : ''
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyMentionSuggestion(item.account);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                  >
                    <div className="mention-suggestion-lead">
                      <img
                        src={item.account.avatar}
                        alt=""
                        className="mention-suggestion-avatar"
                      />
                      <div className="hashtag-suggestion-main">
                        <span className="hashtag-suggestion-name">
                          {getDisplayName(item.account)}
                        </span>
                        <span className="hashtag-suggestion-meta">@{item.account.acct}</span>
                      </div>
                    </div>
                    <span className={`hashtag-match-badge ${item.matchKind}`}>
                      {item.matchKind === 'exact'
                        ? 'Vorhanden'
                        : item.matchKind === 'prefix'
                          ? 'Vorschlag'
                          : 'Ähnlich'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="composer-char-row">
          <span
            className={`char-counter ${isOver ? 'over' : remaining <= 40 ? 'warn' : ''}`}
            aria-live="polite"
          >
            {remaining}
          </span>
        </div>

        {attachments.length > 0 && (
          <div className="composer-attachments" aria-label="Angehängte Medien">
            {attachments.map((item, idx) => (
              <div key={item.id} className="composer-attachment-card">
                <div className="composer-attachment-thumb">
                  {item.kind === 'image' ? (
                    <img
                      src={item.previewUrl}
                      alt={item.description || item.file.name}
                      className="composer-attachment-media"
                    />
                  ) : item.kind === 'video' ? (
                    <>
                      <video
                        src={item.previewUrl}
                        className="composer-attachment-media"
                        muted
                        playsInline
                        preload="metadata"
                      />
                      <span className="composer-attachment-kind" aria-hidden="true">
                        <Film size={12} />
                      </span>
                    </>
                  ) : (
                    <div className="composer-attachment-audio-icon" aria-hidden="true">
                      <Music size={22} />
                    </div>
                  )}
                </div>

                <div className="composer-attachment-meta">
                  <div className="composer-attachment-header">
                    <span className="composer-attachment-name" title={item.file.name}>
                      {item.file.name}
                    </span>
                    <button
                      type="button"
                      className="composer-attachment-remove"
                      onClick={() => removeAttachment(item.id)}
                      disabled={submitting}
                      aria-label={`Anhang ${idx + 1} entfernen`}
                      title="Anhang entfernen"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <input
                    type="text"
                    className="composer-alt-input"
                    placeholder="Alt-Text (Beschreibung für Barrierefreiheit)…"
                    value={item.description}
                    onChange={(e) => updateAttachmentDescription(item.id, e.target.value)}
                    maxLength={MAX_ALT_TEXT_LENGTH}
                    disabled={submitting}
                    aria-label={`Alt-Text für Anhang ${idx + 1}`}
                  />

                  {item.description.length > 0 && (
                    <div className="composer-alt-counter">
                      ALT · {item.description.length}/{MAX_ALT_TEXT_LENGTH}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {showSchedule && (
          <div className="composer-schedule-panel" aria-label="Zeitgesteuerte Veröffentlichung">
            <div className="composer-schedule-header">
              <span className="composer-schedule-title">
                <CalendarClock size={15} />
                <span>Veröffentlichung planen</span>
              </span>
              <button
                type="button"
                className="composer-attachment-remove"
                onClick={handleToggleSchedule}
                disabled={submitting}
                aria-label="Zeitplanung entfernen"
                title="Zeitplanung entfernen"
              >
                <X size={15} />
              </button>
            </div>

            <div className="composer-schedule-controls">
              <input
                type="datetime-local"
                className="composer-schedule-input"
                value={scheduledInput}
                min={minScheduledInput}
                onChange={(e) => {
                  setScheduledInput(e.target.value);
                  setError(null);
                }}
                disabled={submitting}
                aria-label="Veröffentlichungszeitpunkt"
              />
              <div className="composer-schedule-presets">
                <button
                  type="button"
                  className="composer-schedule-preset-btn"
                  onClick={() => applySchedulePreset(new Date(Date.now() + 15 * 60_000))}
                  disabled={submitting}
                >
                  +15 Min.
                </button>
                <button
                  type="button"
                  className="composer-schedule-preset-btn"
                  onClick={() => applySchedulePreset(new Date(Date.now() + 60 * 60_000))}
                  disabled={submitting}
                >
                  +1 Std.
                </button>
                <button
                  type="button"
                  className="composer-schedule-preset-btn"
                  onClick={() => applySchedulePreset(getTomorrowMorningDate())}
                  disabled={submitting}
                >
                  Morgen 09:00
                </button>
              </div>
            </div>

            {scheduleValidation && (
              <div
                className={`composer-schedule-hint ${scheduleValidation.valid ? '' : 'is-error'}`}
                role={scheduleValidation.valid ? undefined : 'alert'}
              >
                {scheduleValidation.valid ? (
                  <>
                    Geplant für <strong>{formatScheduledDateTime(scheduleValidation.isoString)}</strong>{' '}
                    ({formatScheduledCountdown(scheduleValidation.isoString)})
                  </>
                ) : (
                  scheduleValidation.error
                )}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="alert-box alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="composer-toolbar">
          <div className="composer-tools-left">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*"
              multiple
              onChange={handleFileSelect}
              hidden
            />

            <button
              type="button"
              className={`composer-tool-btn ${attachments.length > 0 ? 'active' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              disabled={!client || submitting || attachments.length >= MAX_ATTACHMENTS}
              title={
                attachments.length >= MAX_ATTACHMENTS
                  ? `Maximal ${MAX_ATTACHMENTS} Anhänge erreicht`
                  : 'Bild, Video oder Audio anhängen'
              }
              aria-label="Medien anhängen"
            >
              <ImagePlus size={16} />
              <span>
                {attachments.length > 0
                  ? `${attachments.length}/${MAX_ATTACHMENTS}`
                  : 'Medien'}
              </span>
            </button>

            <button
              type="button"
              className={`composer-tool-btn ${showCw ? 'active' : ''}`}
              onClick={() => setShowCw((v) => !v)}
              title="Inhaltswarnung (CW) hinzufügen"
            >
              <AlertTriangle size={15} />
              <span>CW</span>
            </button>

            <button
              type="button"
              className={`composer-tool-btn ${showSchedule ? 'active' : ''}`}
              onClick={handleToggleSchedule}
              disabled={submitting}
              title="Beitrag für später planen"
              aria-label="Zeitgesteuert veröffentlichen"
              aria-pressed={showSchedule}
            >
              <CalendarClock size={15} />
              <span>Planen</span>
            </button>

            <select
              className="visibility-select"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as StatusVisibility)}
              aria-label="Sichtbarkeit"
            >
              {(Object.keys(VISIBILITY_LABELS) as StatusVisibility[]).map((vis) => (
                <option key={vis} value={vis}>
                  {VISIBILITY_LABELS[vis]}
                </option>
              ))}
            </select>
          </div>

          <div className="composer-tools-right">
            <button
              type="submit"
              className="btn-primary"
              disabled={
                isEmpty ||
                isOver ||
                submitting ||
                Boolean(showSchedule && scheduleValidation && !scheduleValidation.valid)
              }
            >
              {submitting ? (
                <>
                  <span className="spinner" style={{ width: 15, height: 15, borderWidth: 2 }} />
                  {uploadingMedia && <span>Lädt hoch…</span>}
                </>
              ) : showSchedule ? (
                <>
                  <CalendarClock size={14} />
                  <span>{replyTo ? 'Antwort planen' : 'Planen'}</span>
                </>
              ) : (
                <>
                  <Send size={14} />
                  <span>{submitLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
