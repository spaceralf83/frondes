import { useEffect, useRef, useState } from 'react';
import { Ban, BellPlus, BellRing } from 'lucide-react';
import type { Account, Relationship } from '../types/mastodon';
import {
  CONFIRM_RESET_DELAY_MS,
  resolveBlockTap,
  resolveFollowTap,
  type ArmedAccountAction,
} from '../utils/accountActions';

interface AccountActionButtonsProps {
  account: Account;
  relationship?: Relationship;
  compact?: boolean;
  showNotify?: boolean;
  onToggleFollow: (accountId: string, currentlyFollowing: boolean) => Promise<void>;
  onToggleBlock: (accountId: string, currentlyBlocking: boolean) => Promise<void>;
  onToggleNotify?: (accountId: string, currentlyNotifying: boolean) => Promise<void>;
}

export function AccountActionButtons({
  account,
  relationship,
  compact = false,
  showNotify = false,
  onToggleFollow,
  onToggleBlock,
  onToggleNotify,
}: AccountActionButtonsProps) {
  const isFollowing = Boolean(relationship?.following);
  const isRequested = Boolean(relationship?.requested);
  const isNotifying = Boolean(relationship?.notifying);
  const isBlocking = Boolean(relationship?.blocking);
  const isFollowingOrRequested = isFollowing || isRequested;
  const contextKey = `${account.id}:${isFollowing ? 1 : 0}:${isRequested ? 1 : 0}:${isBlocking ? 1 : 0}`;

  const [armedState, setArmedState] = useState<{
    contextKey: string;
    action: ArmedAccountAction;
  }>({ contextKey, action: null });
  const [followBusy, setFollowBusy] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const armedAction: ArmedAccountAction =
    armedState.contextKey === contextKey ? armedState.action : null;

  function setArmedAction(action: ArmedAccountAction) {
    setArmedState({ contextKey, action });
  }

  // Auto-cancel armed state after inactivity, outside tap, or Escape key
  useEffect(() => {
    if (!armedAction) return;

    const timer = window.setTimeout(() => {
      setArmedState({ contextKey, action: null });
    }, CONFIRM_RESET_DELAY_MS);

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setArmedState({ contextKey, action: null });
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setArmedState({ contextKey, action: null });
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [armedAction, contextKey]);

  async function handleFollowClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (followBusy || blockBusy || isBlocking) return;

    const { nextArmed, execute } = resolveFollowTap(isFollowingOrRequested, armedAction);
    setArmedAction(nextArmed);
    if (!execute) return;

    setFollowBusy(true);
    try {
      await onToggleFollow(account.id, execute === 'unfollow');
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleBlockClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (blockBusy || followBusy) return;

    const { nextArmed, execute } = resolveBlockTap(isBlocking, armedAction);
    setArmedAction(nextArmed);
    if (!execute) return;

    setBlockBusy(true);
    try {
      await onToggleBlock(account.id, execute === 'unblock');
    } finally {
      setBlockBusy(false);
    }
  }

  async function handleNotifyClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (notifyBusy || !isFollowing || !onToggleNotify) return;
    setArmedAction(null);
    setNotifyBusy(true);
    try {
      await onToggleNotify(account.id, isNotifying);
    } finally {
      setNotifyBusy(false);
    }
  }

  const isUnfollowArmed = armedAction === 'unfollow' && isFollowingOrRequested;
  const isBlockArmed = armedAction === 'block' && !isBlocking;
  const isUnblockArmed = armedAction === 'unblock' && isBlocking;
  const isBlockConfirming = isBlockArmed || isUnblockArmed;

  const followLabel = followBusy
    ? '…'
    : isUnfollowArmed
      ? isRequested && !isFollowing
        ? 'Anfrage abbrechen?'
        : 'Wirklich entfolgen?'
      : isRequested
        ? 'Angefragt'
        : isFollowing
          ? 'Folge ich'
          : 'Folgen';

  const blockLabel = blockBusy
    ? '…'
    : isBlockArmed
      ? 'Wirklich blockieren?'
      : isUnblockArmed
        ? 'Wirklich entblocken?'
        : isBlocking
          ? 'Blockiert'
          : 'Blockieren';

  const compactIdleBlock = compact && !isBlocking && !isBlockConfirming && !blockBusy;

  return (
    <div
      ref={containerRef}
      className={`account-actions-group ${compact ? 'compact' : ''}`}
      onClick={(event) => event.stopPropagation()}
    >
      {showNotify && isFollowing && !isBlocking && onToggleNotify && (
        <button
          id="account-notify-btn"
          type="button"
          className={`profile-notify-btn ${isNotifying ? 'active' : ''}`}
          disabled={notifyBusy}
          onClick={handleNotifyClick}
          aria-pressed={isNotifying}
          aria-label={
            isNotifying
              ? `Beitrags-Mitteilungen für @${account.acct} deaktivieren`
              : `Mitteilungen für neue Beiträge von @${account.acct} aktivieren`
          }
          title={
            isNotifying
              ? 'Beitrags-Mitteilungen aktiv (zum Deaktivieren klicken)'
              : 'Mitteilungen für neue Beiträge aktivieren'
          }
        >
          {isNotifying ? <BellRing size={18} /> : <BellPlus size={18} />}
        </button>
      )}

      {!isBlocking && (
        <button
          type="button"
          className={
            isUnfollowArmed
              ? 'btn-outline btn-confirm-danger'
              : isFollowingOrRequested
                ? 'btn-outline following'
                : 'btn-solid'
          }
          disabled={followBusy || blockBusy}
          onClick={handleFollowClick}
          aria-live="polite"
        >
          {followLabel}
        </button>
      )}

      <button
        type="button"
        className={
          isBlockConfirming
            ? 'btn-outline btn-confirm-danger'
            : isBlocking
              ? 'btn-outline btn-blocked'
              : `btn-outline btn-block-account ${compactIdleBlock ? 'icon-only' : ''}`
        }
        disabled={blockBusy || followBusy}
        onClick={handleBlockClick}
        aria-live="polite"
        aria-label={
          isBlockArmed
            ? `Blockieren von @${account.acct} bestätigen`
            : isUnblockArmed
              ? `Entblocken von @${account.acct} bestätigen`
              : isBlocking
                ? `@${account.acct} ist blockiert – zum Entblocken tippen`
                : `@${account.acct} blockieren`
        }
        title={
          isBlockArmed
            ? 'Erneut tippen zum Blockieren'
            : isUnblockArmed
              ? 'Erneut tippen zum Entblocken'
              : isBlocking
                ? 'Blockiert – zum Entblocken tippen'
                : 'Account blockieren'
        }
      >
        <Ban size={14} aria-hidden="true" />
        {!compactIdleBlock && <span>{blockLabel}</span>}
      </button>
    </div>
  );
}
