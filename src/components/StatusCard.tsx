import { useMemo, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Heart,
  Languages,
  MessageCircle,
  Pencil,
  Play,
  Repeat2,
  Trash2,
} from 'lucide-react';
import type { Account, Status } from '../types/mastodon';
import {
  formatCount,
  formatFullDate,
  formatRelativeTime,
  getDisplayName,
  sanitizeDisplayNameHtml,
  sanitizeStatusContent,
  sanitizeStatusHtml,
} from '../utils/format';
import {
  isTranslationSupported,
  translateStatusHtml,
} from '../translation/bergamot';
import {
  canTranslateBetween,
  getLanguageName,
  normalizeLanguage,
  resolveSourceLanguage,
} from '../translation/language';
import {
  extractClickedHashtag,
  extractPosterInstanceUrl,
} from '../utils/hashtagTimeline';
import { MediaModal } from './MediaModal';

interface StatusCardProps {
  status: Status;
  sourceServer?: string;
  resolving?: boolean;
  currentUserId: string;
  focal?: boolean;
  onReply: (status: Status) => void | Promise<void>;
  onToggleLike: (status: Status) => Promise<void>;
  onToggleBoost: (status: Status) => Promise<void>;
  onToggleBookmark?: (status: Status) => Promise<void>;
  onEdit?: (status: Status) => void;
  onDelete?: (status: Status) => Promise<void>;
  onOpenThread: (status: Status) => void | Promise<void>;
  onSelectAccount: (account: Account) => void | Promise<void>;
  onSelectHashtag?: (hashtag: string, posterInstanceUrl?: string) => void;
}

export function StatusCard({
  status,
  sourceServer,
  resolving = false,
  currentUserId,
  focal = false,
  onReply,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onEdit,
  onDelete,
  onOpenThread,
  onSelectAccount,
  onSelectHashtag,
}: StatusCardProps) {
  const isReblog = Boolean(status.reblog);
  const target = status.reblog || status;
  const [cwExpanded, setCwExpanded] = useState(false);
  const [replying, setReplying] = useState(false);
  const [liking, setLiking] = useState(false);
  const [boosting, setBoosting] = useState(false);
  const [bookmarking, setBookmarking] = useState(false);
  const [activeMediaIndex, setActiveMediaIndex] = useState<number | null>(null);
  const [translated, setTranslated] = useState<{
    statusId: string;
    html: string;
  } | null>(null);
  const [translationVisible, setTranslationVisible] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState(false);

  const hasSpoiler = Boolean(target.spoiler_text?.trim());
  const displayNameHtml = useMemo(
    () => sanitizeDisplayNameHtml(getDisplayName(target.account), target.account.emojis),
    [target.account],
  );
  const boosterDisplayName = isReblog ? getDisplayName(status.account) : '';
  const boosterDisplayNameHtml = useMemo(
    () =>
      isReblog
        ? sanitizeDisplayNameHtml(boosterDisplayName, status.account.emojis)
        : '',
    [isReblog, boosterDisplayName, status.account.emojis],
  );
  const sanitizedContent = useMemo(
    () => sanitizeStatusContent(target.content, target.emojis),
    [target.content, target.emojis],
  );
  const contentHtml = sanitizedContent.html;
  const targetLanguage = normalizeLanguage(document.documentElement.lang) ?? 'de';
  const sourceLanguage = useMemo(
    () => resolveSourceLanguage(sanitizedContent.text, target.language),
    [sanitizedContent.text, target.language],
  );
  const canTranslate =
    isTranslationSupported() &&
    sourceLanguage !== null &&
    canTranslateBetween(sourceLanguage, targetLanguage);
  const translatedHtml =
    translated?.statusId === target.id ? translated.html : null;
  const showingTranslation = translationVisible && translatedHtml !== null;
  const displayedContentHtml =
    showingTranslation && translatedHtml ? translatedHtml : contentHtml;
  const translationLabel = translating
    ? 'Übersetze …'
    : showingTranslation
      ? 'Original anzeigen'
      : translatedHtml
        ? 'Übersetzung anzeigen'
        : 'Beitrag übersetzen';
  const isOwnStatus = !sourceServer && !isReblog && target.account.id === currentUserId;
  const canEdit = Boolean(isOwnStatus && onEdit);
  const canDelete = Boolean(isOwnStatus && onDelete);
  const visualMedia = target.media_attachments.filter((m) => m.type !== 'audio');
  const audioMedia = target.media_attachments.filter((m) => m.type === 'audio');

  function handleCardClick(e: React.MouseEvent) {
    if (focal || resolving) return;
    // Ignore clicks on interactive elements or links inside post content
    const el = e.target as HTMLElement;
    if (el.closest('a, button, video, audio')) return;
    void onOpenThread(target);
  }

  function handleContentClick(e: React.MouseEvent) {
    if (!onSelectHashtag) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const hashtag = extractClickedHashtag(
      {
        href: anchor.getAttribute('href'),
        text: anchor.textContent,
        classList: Array.from(anchor.classList),
        rel: anchor.getAttribute('rel'),
      },
      target.tags,
    );
    if (!hashtag) return;
    e.preventDefault();
    e.stopPropagation();
    const posterInstanceUrl = extractPosterInstanceUrl(
      target,
      sourceServer,
      anchor.getAttribute('href'),
    );
    onSelectHashtag(hashtag, posterInstanceUrl);
  }

  function openAccount(e: React.MouseEvent, account: Account) {
    e.stopPropagation();
    if (resolving) return;
    void onSelectAccount(account);
  }

  function handleAccountClick(e: React.MouseEvent) {
    openAccount(e, target.account);
  }

  function handleBoosterClick(e: React.MouseEvent) {
    openAccount(e, status.account);
  }

  async function handleTranslate(e: React.MouseEvent) {
    e.stopPropagation();
    if (showingTranslation) {
      setTranslationVisible(false);
      return;
    }
    if (translatedHtml) {
      setTranslationVisible(true);
      return;
    }
    if (!sourceLanguage || translating) return;

    setTranslating(true);
    setTranslationError(false);
    try {
      const result = await translateStatusHtml(
        contentHtml,
        sourceLanguage,
        targetLanguage,
      );
      setTranslated({
        statusId: target.id,
        html: sanitizeStatusHtml(result, target.emojis),
      });
      setTranslationVisible(true);
    } catch {
      setTranslationError(true);
    } finally {
      setTranslating(false);
    }
  }

  async function handleReply(e: React.MouseEvent) {
    e.stopPropagation();
    if (replying || resolving) return;
    setReplying(true);
    try {
      await onReply(target);
    } finally {
      setReplying(false);
    }
  }

  async function handleLike(e: React.MouseEvent) {
    e.stopPropagation();
    if (liking || resolving) return;
    setLiking(true);
    try {
      await onToggleLike(target);
    } finally {
      setLiking(false);
    }
  }

  async function handleBoost(e: React.MouseEvent) {
    e.stopPropagation();
    if (boosting || resolving) return;
    setBoosting(true);
    try {
      await onToggleBoost(target);
    } finally {
      setBoosting(false);
    }
  }

  async function handleBookmark(e: React.MouseEvent) {
    e.stopPropagation();
    if (bookmarking || resolving || !onToggleBookmark) return;
    setBookmarking(true);
    try {
      await onToggleBookmark(target);
    } finally {
      setBookmarking(false);
    }
  }

  return (
    <article
      className={`status-card ${focal ? 'focal' : ''}`}
      onClick={handleCardClick}
      aria-busy={resolving || undefined}
    >
      {sourceServer && (
        <div className="status-context-banner external-source-banner">
          <ExternalLink size={14} aria-hidden="true" />
          <span>von Server {sourceServer}</span>
          {resolving && (
            <span className="external-resolving-indicator" role="status">
              <span className="spinner spinner-inline" aria-hidden="true" />
              <span>Lade über deine Instanz…</span>
            </span>
          )}
        </div>
      )}

      {isReblog && (
        <div className="status-context-banner">
          <button
            type="button"
            className="status-context-banner-btn"
            onClick={handleBoosterClick}
            aria-label={`Profil von ${boosterDisplayName} öffnen`}
          >
            <Repeat2 size={14} aria-hidden="true" />
            <span className="status-context-banner-text">
              <span
                className="status-context-banner-name"
                dangerouslySetInnerHTML={{ __html: boosterDisplayNameHtml }}
              />{' '}
              hat geboostet
            </span>
          </button>
        </div>
      )}

      <div className="status-row">
        <button
          type="button"
          onClick={handleAccountClick}
          style={{ alignSelf: 'flex-start' }}
          aria-label={`Profil von ${getDisplayName(target.account)} öffnen`}
        >
          <img
            src={target.account.avatar}
            alt={getDisplayName(target.account)}
            className="avatar"
            loading="lazy"
          />
        </button>

        <div className="status-main">
          <div className="status-header">
            <span
              className="status-author-name"
              onClick={handleAccountClick}
              dangerouslySetInnerHTML={{ __html: displayNameHtml }}
            />
            <span className="status-author-handle">@{target.account.acct}</span>
            {!focal && (
              <>
                <span className="status-dot">·</span>
                <time
                  className="status-time"
                  dateTime={target.created_at}
                  title={formatFullDate(target.created_at)}
                >
                  {formatRelativeTime(target.created_at)}
                </time>
                {target.edited_at && (
                  <>
                    <span className="status-dot">·</span>
                    <span
                      className="status-edited-label"
                      title={`Bearbeitet am ${formatFullDate(target.edited_at)}`}
                    >
                      Bearbeitet
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          {hasSpoiler && (
            <div className="status-cw-box">
              <span>{target.spoiler_text}</span>
              <button
                type="button"
                className="status-cw-toggle"
                onClick={(e) => {
                  e.stopPropagation();
                  setCwExpanded((v) => !v);
                }}
              >
                {cwExpanded ? 'Verbergen' : 'Anzeigen'}
              </button>
            </div>
          )}

          {(!hasSpoiler || cwExpanded) && (
            <>
              <div
                className="status-content"
                lang={showingTranslation ? targetLanguage : sourceLanguage ?? undefined}
                onClick={handleContentClick}
                dangerouslySetInnerHTML={{ __html: displayedContentHtml }}
              />

              {canTranslate && sourceLanguage && (
                <div className="status-translation-controls">
                  <button
                    type="button"
                    className="status-translate-button"
                    onClick={handleTranslate}
                    disabled={translating}
                    aria-pressed={showingTranslation}
                    title="Lokal im Browser mit Bergamot übersetzen"
                  >
                    <Languages size={14} aria-hidden="true" />
                    <span aria-live="polite">{translationLabel}</span>
                  </button>
                  {showingTranslation && (
                    <span className="status-translation-meta">
                      Lokal übersetzt aus {getLanguageName(sourceLanguage)} mit{' '}
                      <a
                        href="/bergamot/NOTICE.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => event.stopPropagation()}
                      >
                        Bergamot
                      </a>
                    </span>
                  )}
                  {translationError && (
                    <span className="status-translation-error" role="alert">
                      Übersetzung fehlgeschlagen. Beim ersten Laden werden Internet und
                      zusätzliche Sprachdaten benötigt.
                    </span>
                  )}
                </div>
              )}

              {visualMedia.length > 0 && (
                <div
                  className={`media-grid count-${Math.min(visualMedia.length, 4)}`}
                >
                  {visualMedia.slice(0, 4).map((media, idx) => {
                    const isVideo = media.type === 'video' || media.type === 'gifv';
                    const extraCount = idx === 3 && visualMedia.length > 4 ? visualMedia.length - 4 : 0;

                    return (
                      <button
                        key={media.id}
                        type="button"
                        className="media-tile"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMediaIndex(idx);
                        }}
                        aria-label={
                          isVideo
                            ? media.description
                              ? `Video öffnen: ${media.description}`
                              : 'Video im Modal öffnen'
                            : media.description
                              ? `Bild öffnen: ${media.description}`
                              : 'Bild im Modal öffnen'
                        }
                      >
                        {isVideo ? (
                          <>
                            <video
                              src={media.url}
                              poster={media.preview_url || undefined}
                              className="media-item"
                              preload="metadata"
                              autoPlay={media.type === 'gifv'}
                              loop={media.type === 'gifv'}
                              muted
                              playsInline
                            />
                            {media.type === 'video' ? (
                              <span className="media-play-badge" aria-hidden="true">
                                <Play size={22} fill="currentColor" />
                              </span>
                            ) : (
                              <span className="media-badge" aria-hidden="true">
                                GIF
                              </span>
                            )}
                          </>
                        ) : (
                          <img
                            src={media.preview_url || media.url}
                            alt={media.description || 'Medienanhang'}
                            className="media-item"
                            loading="lazy"
                          />
                        )}

                        {media.description?.trim() && media.type !== 'gifv' && (
                          <span className="media-badge" aria-hidden="true">
                            ALT
                          </span>
                        )}

                        {extraCount > 0 && (
                          <span className="media-more-overlay" aria-hidden="true">
                            +{extraCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {audioMedia.length > 0 && (
                <div className="media-audio-list">
                  {audioMedia.map((media) => (
                    <audio
                      key={media.id}
                      src={media.url}
                      controls
                      className="media-audio"
                      onClick={(e) => e.stopPropagation()}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {focal && (
            <div className="focal-meta">
              <span>{formatFullDate(target.created_at)}</span>
              {target.edited_at && (
                <span title={`Bearbeitet am ${formatFullDate(target.edited_at)}`}>
                  Bearbeitet: {formatFullDate(target.edited_at)}
                </span>
              )}
              <span>
                <strong>{target.reblogs_count}</strong> Boosts
              </span>
              <span>
                <strong>{target.favourites_count}</strong> Likes
              </span>
            </div>
          )}

          <div className="status-actions">
            <button
              type="button"
              className="action-btn reply"
              onClick={handleReply}
              disabled={replying || resolving}
              aria-label="Antworten"
              title="Antworten"
            >
              <MessageCircle size={18} />
              <span>{formatCount(target.replies_count)}</span>
            </button>

            <button
              type="button"
              className={`action-btn boost ${target.reblogged ? 'active' : ''}`}
              onClick={handleBoost}
              disabled={boosting || resolving || target.visibility === 'direct'}
              aria-label={target.reblogged ? 'Boost entfernen' : 'Boosten'}
              title={target.reblogged ? 'Boost entfernen' : 'Boosten'}
            >
              <Repeat2 size={19} />
              <span>{formatCount(target.reblogs_count)}</span>
            </button>

            <button
              type="button"
              className={`action-btn like ${target.favourited ? 'active' : ''}`}
              onClick={handleLike}
              disabled={liking || resolving}
              aria-label={target.favourited ? 'Like entfernen' : 'Liken'}
              title={target.favourited ? 'Like entfernen' : 'Liken'}
            >
              <Heart
                size={18}
                fill={target.favourited ? 'currentColor' : 'none'}
              />
              <span>{formatCount(target.favourites_count)}</span>
            </button>

            {onToggleBookmark && (
              <button
                type="button"
                className={`action-btn bookmark ${target.bookmarked ? 'active' : ''}`}
                onClick={handleBookmark}
                disabled={bookmarking || resolving}
                aria-label={
                  target.bookmarked ? 'Lesezeichen entfernen' : 'Als Lesezeichen speichern'
                }
                title={
                  target.bookmarked ? 'Lesezeichen entfernen' : 'Als Lesezeichen speichern'
                }
              >
                <Bookmark
                  size={18}
                  fill={target.bookmarked ? 'currentColor' : 'none'}
                />
              </button>
            )}

            {canEdit || canDelete ? (
              <div className="status-owner-actions">
                {canEdit && (
                  <button
                    type="button"
                    className="action-btn reply"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit?.(target);
                    }}
                    aria-label="Beitrag bearbeiten"
                    title="Beitrag bearbeiten"
                  >
                    <Pencil size={16} />
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    className="action-btn danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDelete?.(target);
                    }}
                    aria-label="Beitrag löschen"
                    title="Beitrag löschen"
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
            ) : target.url || sourceServer ? (
              <a
                href={target.url || target.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="action-btn reply"
                onClick={(e) => e.stopPropagation()}
                aria-label={
                  sourceServer
                    ? `Original von Server ${sourceServer} öffnen`
                    : 'Original öffnen'
                }
                title="Original öffnen"
              >
                <ExternalLink size={16} />
                {sourceServer && <span>Original</span>}
              </a>
            ) : (
              <span />
            )}
          </div>
        </div>
      </div>

      {activeMediaIndex !== null && visualMedia.length > 0 && (
        <MediaModal
          items={visualMedia}
          initialIndex={activeMediaIndex}
          onClose={() => setActiveMediaIndex(null)}
        />
      )}
    </article>
  );
}
