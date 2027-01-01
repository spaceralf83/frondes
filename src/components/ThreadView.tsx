import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { FediverseClient } from '../api/client';
import type {
  Account,
  CreateStatusPayload,
  CreateStatusResult,
  Status,
  StatusTag,
} from '../types/mastodon';
import { extractKnownAccounts } from '../utils/mentions';
import { isScheduledStatus } from '../utils/scheduledStatuses';
import {
  buildOptimisticThreadContext,
  computeComposerRevealScrollDelta,
} from '../utils/threadTransition';
import { Composer, type ComposerSubmitMeta } from './Composer';
import { StatusCard } from './StatusCard';

interface ThreadViewProps {
  client: FediverseClient;
  status: Status;
  currentUser: Account;
  maxCharacters: number;
  knownHashtags: StatusTag[];
  knownAccounts: Account[];
  offlineMode?: boolean;
  onBack: () => void;
  onReplySubmit: (
    payload: CreateStatusPayload,
    meta: ComposerSubmitMeta,
  ) => Promise<CreateStatusResult | null>;
  onToggleLike: (status: Status) => Promise<void>;
  onToggleBoost: (status: Status) => Promise<void>;
  onToggleBookmark: (status: Status) => Promise<void>;
  onEdit?: (status: Status) => void;
  lastEditedStatus?: Status | null;
  onDelete: (status: Status) => Promise<void>;
  onOpenThread: (status: Status) => void;
  onSelectAccount: (account: Account) => void;
  onSelectHashtag?: (hashtag: string, posterInstanceUrl?: string) => void;
}

interface PendingThreadTransition {
  targetId: string;
  composerTopBefore: number | null;
  targetTopBefore: number | null;
}

interface PendingFocalAnchor {
  focalId: string;
  focalTopBefore: number;
}

const COMPOSER_MOVE_DURATION_MS = 340;
const COMPOSER_MOVE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function getScrollContainer(sectionEl: HTMLElement | null): HTMLElement | null {
  const center = sectionEl?.closest('.center-column');
  if (center instanceof HTMLElement) {
    const style = window.getComputedStyle(center);
    if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
      return center;
    }
  }
  return null;
}

export function ThreadView({
  client,
  status: initialStatus,
  currentUser,
  maxCharacters,
  knownHashtags,
  knownAccounts,
  offlineMode = false,
  onBack,
  onReplySubmit,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onEdit,
  lastEditedStatus,
  onDelete,
  onOpenThread,
  onSelectAccount,
  onSelectHashtag,
}: ThreadViewProps) {
  const [focalStatus, setFocalStatus] = useState<Status>(initialStatus);
  const [ancestors, setAncestors] = useState<Status[]>([]);
  const [descendants, setDescendants] = useState<Status[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingContext, setRefreshingContext] = useState(false);
  const [isComposerMoving, setIsComposerMoving] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const composerSlotRef = useRef<HTMLDivElement | null>(null);
  const statusNodesRef = useRef(new Map<string, HTMLDivElement>());
  const composerAnimRef = useRef<Animation | null>(null);
  const focalAnimRef = useRef<Animation | null>(null);
  const pendingTransitionRef = useRef<PendingThreadTransition | null>(null);
  const pendingAnchorRef = useRef<PendingFocalAnchor | null>(null);
  const optimisticTargetIdRef = useRef<string | null>(null);

  const threadStateRef = useRef({
    focalStatus,
    ancestors,
    descendants,
  });
  threadStateRef.current = { focalStatus, ancestors, descendants };

  const registerStatusNode = useCallback(
    (statusId: string) => (node: HTMLDivElement | null) => {
      if (node) {
        statusNodesRef.current.set(statusId, node);
      } else {
        statusNodesRef.current.delete(statusId);
      }
    },
    [],
  );

  const threadKnownAccounts = useMemo(
    () =>
      extractKnownAccounts({
        statuses: [focalStatus, ...ancestors, ...descendants],
        extraAccounts: knownAccounts,
      }),
    [focalStatus, ancestors, descendants, knownAccounts],
  );

  useEffect(() => {
    return () => {
      composerAnimRef.current?.cancel();
      focalAnimRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!lastEditedStatus) return;
    setFocalStatus((prev) => (prev.id === lastEditedStatus.id ? lastEditedStatus : prev));
    setAncestors((prev) =>
      prev.map((s) => (s.id === lastEditedStatus.id ? lastEditedStatus : s)),
    );
    setDescendants((prev) =>
      prev.map((s) => (s.id === lastEditedStatus.id ? lastEditedStatus : s)),
    );
  }, [lastEditedStatus]);

  const applyOptimisticFocus = useCallback((target: Status): boolean => {
    const {
      focalStatus: prevFocal,
      ancestors: prevAncestors,
      descendants: prevDescendants,
    } = threadStateRef.current;

    const allCurrent = [...prevAncestors, prevFocal, ...prevDescendants];
    const inDescendants = prevDescendants.some((st) => st.id === target.id);
    const inAncestors = prevAncestors.some((st) => st.id === target.id);

    if (!inDescendants && !inAncestors) {
      return false;
    }

    const composerTopBefore =
      composerSlotRef.current?.getBoundingClientRect().top ?? null;
    const targetTopBefore =
      statusNodesRef.current.get(target.id)?.getBoundingClientRect().top ?? null;

    pendingTransitionRef.current = {
      targetId: target.id,
      composerTopBefore,
      targetTopBefore,
    };
    optimisticTargetIdRef.current = target.id;

    const optimistic = buildOptimisticThreadContext(
      allCurrent,
      target,
      inDescendants ? [...prevAncestors, prevFocal] : [],
    );

    setFocalStatus(target);
    setAncestors(optimistic.ancestors);
    setDescendants(optimistic.descendants);
    setLoading(false);
    setRefreshingContext(true);
    return true;
  }, []);

  useEffect(() => {
    const isAlreadyOptimistic = optimisticTargetIdRef.current === initialStatus.id;
    optimisticTargetIdRef.current = null;
    const isSameFocal = threadStateRef.current.focalStatus.id === initialStatus.id;

    let isInThreadTransition = isAlreadyOptimistic;
    if (!isAlreadyOptimistic && !isSameFocal) {
      isInThreadTransition = applyOptimisticFocus(initialStatus);
      if (!isInThreadTransition) {
        setFocalStatus(initialStatus);
        setAncestors([]);
        setDescendants([]);
        setLoading(true);
        setRefreshingContext(false);
      }
    }

    if (offlineMode) {
      setFocalStatus(initialStatus);
      setLoading(false);
      setRefreshingContext(false);
      return;
    }

    let cancelled = false;
    async function load() {
      if (!isInThreadTransition) {
        setLoading(true);
      } else {
        setRefreshingContext(true);
      }
      try {
        const [fresh, ctx] = await Promise.all([
          client.getStatus(initialStatus.id).catch(() => initialStatus),
          client.getStatusContext(initialStatus.id).catch(() => ({
            ancestors: [],
            descendants: [],
          })),
        ]);
        if (cancelled) return;

        // Preserve focal post viewport position if newly fetched ancestors change height above it.
        const focalEl = statusNodesRef.current.get(fresh.id);
        if (focalEl && isInThreadTransition) {
          pendingAnchorRef.current = {
            focalId: fresh.id,
            focalTopBefore: focalEl.getBoundingClientRect().top,
          };
        }

        setFocalStatus(fresh);
        setAncestors(ctx.ancestors);
        setDescendants(ctx.descendants);
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshingContext(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [client, initialStatus, applyOptimisticFocus, offlineMode]);

  // Smoothly anchor the tapped post and FLIP-animate the inline Compose bar to it.
  useLayoutEffect(() => {
    const transition = pendingTransitionRef.current;
    if (!transition || transition.targetId !== focalStatus.id) return;
    pendingTransitionRef.current = null;

    const container = getScrollContainer(sectionRef.current);
    const targetEl = statusNodesRef.current.get(focalStatus.id);
    const composerEl = composerSlotRef.current;

    // 1. Keep the tapped post visually anchored where the user tapped it.
    if (targetEl && transition.targetTopBefore !== null) {
      const targetTopAfter = targetEl.getBoundingClientRect().top;
      const anchorDelta = targetTopAfter - transition.targetTopBefore;
      if (Math.abs(anchorDelta) > 0.5) {
        if (container) {
          container.scrollTop += anchorDelta;
        } else {
          window.scrollBy(0, anchorDelta);
        }
      }
    }

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    // 2. Glide the Compose bar smoothly from its previous position to below the tapped post.
    if (
      !prefersReducedMotion &&
      composerEl &&
      transition.composerTopBefore !== null &&
      typeof composerEl.animate === 'function'
    ) {
      composerAnimRef.current?.cancel();
      const composerTopAfter = composerEl.getBoundingClientRect().top;
      const deltaY = transition.composerTopBefore - composerTopAfter;

      if (Math.abs(deltaY) > 1) {
        setIsComposerMoving(true);
        const anim = composerEl.animate(
          [
            { transform: `translate3d(0, ${deltaY}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: COMPOSER_MOVE_DURATION_MS,
            easing: COMPOSER_MOVE_EASING,
          },
        );
        composerAnimRef.current = anim;
        const finish = () => {
          if (composerAnimRef.current === anim) {
            composerAnimRef.current = null;
            setIsComposerMoving(false);
          }
        };
        anim.onfinish = finish;
        anim.oncancel = finish;
      }
    }

    // 3. If scroll clamping shifted the tapped post (e.g. near top of thread), glide it smoothly too.
    if (
      !prefersReducedMotion &&
      targetEl &&
      transition.targetTopBefore !== null &&
      typeof targetEl.animate === 'function'
    ) {
      focalAnimRef.current?.cancel();
      const settledTargetTop = targetEl.getBoundingClientRect().top;
      const targetDeltaY = transition.targetTopBefore - settledTargetTop;
      if (Math.abs(targetDeltaY) > 1) {
        const anim = targetEl.animate(
          [
            { transform: `translate3d(0, ${targetDeltaY}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: COMPOSER_MOVE_DURATION_MS,
            easing: COMPOSER_MOVE_EASING,
          },
        );
        focalAnimRef.current = anim;
        const finish = () => {
          if (focalAnimRef.current === anim) {
            focalAnimRef.current = null;
          }
        };
        anim.onfinish = finish;
        anim.oncancel = finish;
      }
    }

    // 4. Gently reveal the focused post and Compose bar if the Compose bar extends below viewport.
    if (targetEl && composerEl) {
      const viewportRect = container?.getBoundingClientRect();
      const viewportTop = viewportRect ? viewportRect.top : 0;
      const viewportBottom = viewportRect ? viewportRect.bottom : window.innerHeight;
      const stickyHeaderHeight = headerRef.current?.getBoundingClientRect().height ?? 0;

      const revealDelta = computeComposerRevealScrollDelta({
        viewportTop,
        viewportBottom,
        stickyHeaderHeight,
        focalTop: targetEl.getBoundingClientRect().top,
        composerBottom: composerEl.getBoundingClientRect().bottom,
      });

      if (Math.abs(revealDelta) > 1) {
        const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
        if (container) {
          container.scrollBy({ top: revealDelta, behavior });
        } else {
          window.scrollBy({ top: revealDelta, behavior });
        }
      }
    }
  }, [focalStatus.id]);

  // Keep the focused post steady when newly fetched ancestors arrive asynchronously.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor || anchor.focalId !== focalStatus.id) return;
    pendingAnchorRef.current = null;

    const targetEl = statusNodesRef.current.get(focalStatus.id);
    if (!targetEl) return;

    const focalTopAfter = targetEl.getBoundingClientRect().top;
    const delta = focalTopAfter - anchor.focalTopBefore;
    if (Math.abs(delta) > 0.5) {
      const container = getScrollContainer(sectionRef.current);
      if (container) {
        container.scrollTop += delta;
      } else {
        window.scrollBy(0, delta);
      }
    }
  }, [ancestors, focalStatus.id]);

  const pendingFocusComposerRef = useRef(false);

  const focusInlineComposer = useCallback(() => {
    const textarea = composerSlotRef.current?.querySelector('textarea');
    if (!textarea) return;
    textarea.focus({ preventScroll: true });
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  useEffect(() => {
    if (!pendingFocusComposerRef.current) return;
    pendingFocusComposerRef.current = false;
    focusInlineComposer();
  }, [focalStatus.id, focusInlineComposer]);

  const handleOpenThreadPost = useCallback(
    (target: Status) => {
      if (target.id === threadStateRef.current.focalStatus.id) return;
      applyOptimisticFocus(target);
      onOpenThread(target);
    },
    [applyOptimisticFocus, onOpenThread],
  );

  const handleReplyInThread = useCallback(
    (target: Status) => {
      if (target.id === threadStateRef.current.focalStatus.id) {
        const container = getScrollContainer(sectionRef.current);
        const targetEl = statusNodesRef.current.get(target.id);
        const composerEl = composerSlotRef.current;
        if (targetEl && composerEl) {
          const viewportRect = container?.getBoundingClientRect();
          const viewportTop = viewportRect ? viewportRect.top : 0;
          const viewportBottom = viewportRect ? viewportRect.bottom : window.innerHeight;
          const stickyHeaderHeight =
            headerRef.current?.getBoundingClientRect().height ?? 0;
          const revealDelta = computeComposerRevealScrollDelta({
            viewportTop,
            viewportBottom,
            stickyHeaderHeight,
            focalTop: targetEl.getBoundingClientRect().top,
            composerBottom: composerEl.getBoundingClientRect().bottom,
          });
          if (Math.abs(revealDelta) > 1) {
            const prefersReducedMotion = window.matchMedia(
              '(prefers-reduced-motion: reduce)',
            ).matches;
            const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
            if (container) {
              container.scrollBy({ top: revealDelta, behavior });
            } else {
              window.scrollBy({ top: revealDelta, behavior });
            }
          }
        }
        focusInlineComposer();
        return;
      }

      pendingFocusComposerRef.current = true;
      handleOpenThreadPost(target);
    },
    [focusInlineComposer, handleOpenThreadPost],
  );

  function updateLocalStatus(id: string, updater: (s: Status) => Status) {
    setFocalStatus((prev) => (prev.id === id ? updater(prev) : prev));
    setAncestors((prev) => prev.map((s) => (s.id === id ? updater(s) : s)));
    setDescendants((prev) => prev.map((s) => (s.id === id ? updater(s) : s)));
  }

  async function handleLike(target: Status) {
    await onToggleLike(target);
    updateLocalStatus(target.id, (s) => ({
      ...s,
      favourited: !s.favourited,
      favourites_count: s.favourited
        ? Math.max(0, s.favourites_count - 1)
        : s.favourites_count + 1,
    }));
  }

  async function handleBoost(target: Status) {
    await onToggleBoost(target);
    updateLocalStatus(target.id, (s) => ({
      ...s,
      reblogged: !s.reblogged,
      reblogs_count: s.reblogged
        ? Math.max(0, s.reblogs_count - 1)
        : s.reblogs_count + 1,
    }));
  }

  async function handleBookmark(target: Status) {
    await onToggleBookmark(target);
    updateLocalStatus(target.id, (s) => ({
      ...s,
      bookmarked: !s.bookmarked,
    }));
  }

  return (
    <section ref={sectionRef} className="thread-view" aria-label="Beitrag und Antworten">
      <header ref={headerRef} className="sticky-header">
        <div className="header-bar">
          <div className="header-left">
            <button
              type="button"
              className="icon-btn"
              onClick={onBack}
              aria-label="Zurück"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="header-title">Beitrag</h1>
          </div>
        </div>
      </header>

      {ancestors.map((st) => (
        <div key={st.id} ref={registerStatusNode(st.id)} className="thread-status-item">
          <StatusCard
            status={st}
            currentUserId={currentUser.id}
            onReply={handleReplyInThread}
            onToggleLike={handleLike}
            onToggleBoost={handleBoost}
            onToggleBookmark={handleBookmark}
            onEdit={onEdit}
            onDelete={onDelete}
            onOpenThread={handleOpenThreadPost}
            onSelectAccount={onSelectAccount}
            onSelectHashtag={onSelectHashtag}
          />
        </div>
      ))}

      <div
        key={focalStatus.id}
        ref={registerStatusNode(focalStatus.id)}
        className="thread-status-item is-focal"
      >
        <StatusCard
          status={focalStatus}
          currentUserId={currentUser.id}
          focal
          onReply={handleReplyInThread}
          onToggleLike={handleLike}
          onToggleBoost={handleBoost}
          onToggleBookmark={handleBookmark}
          onEdit={onEdit}
          onDelete={async (st) => {
            await onDelete(st);
            onBack();
          }}
          onOpenThread={handleOpenThreadPost}
          onSelectAccount={onSelectAccount}
          onSelectHashtag={onSelectHashtag}
        />
      </div>

      <div
        ref={composerSlotRef}
        className={`thread-composer-slot ${isComposerMoving ? 'is-moving' : ''}`}
      >
        <Composer
          client={client}
          currentUser={currentUser}
          maxCharacters={maxCharacters}
          knownHashtags={knownHashtags}
          knownAccounts={threadKnownAccounts}
          replyTo={focalStatus}
          offlineMode={offlineMode}
          allowSchedule={!offlineMode}
          placeholder="Deine Antwort posten…"
          submitLabel="Antworten"
          onSubmit={async (payload, meta) => {
            const created = await onReplySubmit(payload, meta);
            if (created && !isScheduledStatus(created)) {
              setDescendants((prev) => [...prev, created]);
              setFocalStatus((prev) => ({
                ...prev,
                replies_count: prev.replies_count + 1,
              }));
            }
          }}
        />
      </div>

      {loading || (refreshingContext && descendants.length === 0) ? (
        <div className="loading-center">
          <span className="spinner" />
        </div>
      ) : descendants.length === 0 ? (
        <div className="empty-state">
          <p>Noch keine Antworten. Schreibe die erste Antwort!</p>
        </div>
      ) : (
        descendants.map((reply) => (
          <div
            key={reply.id}
            ref={registerStatusNode(reply.id)}
            className="thread-status-item"
          >
            <StatusCard
              status={reply}
              currentUserId={currentUser.id}
              onReply={handleReplyInThread}
              onToggleLike={handleLike}
              onToggleBoost={handleBoost}
              onToggleBookmark={handleBookmark}
              onEdit={onEdit}
              onDelete={async (st) => {
                await onDelete(st);
                setDescendants((prev) => prev.filter((item) => item.id !== st.id));
              }}
              onOpenThread={handleOpenThreadPost}
              onSelectAccount={onSelectAccount}
              onSelectHashtag={onSelectHashtag}
            />
          </div>
        ))
      )}
    </section>
  );
}
