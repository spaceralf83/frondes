import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, LogOut, UserPlus, X } from 'lucide-react';
import type { AuthSession } from '../types/mastodon';
import { getDisplayName } from '../utils/format';
import { getQualifiedHandle, getSessionKey } from '../utils/sessions';

interface AccountListContentProps {
  sessions: AuthSession[];
  activeKey: string | null;
  onSwitchAccount: (key: string) => void;
  onAddAccount: () => void;
  onLogoutAccount: (key: string) => void;
  onAfterAction?: () => void;
}

function AccountListContent({
  sessions,
  activeKey,
  onSwitchAccount,
  onAddAccount,
  onLogoutAccount,
  onAfterAction,
}: AccountListContentProps) {
  return (
    <>
      <div className="account-switcher-list" role="menu" aria-label="Angemeldete Accounts">
        {sessions.map((item) => {
          const key = getSessionKey(item);
          const isActive = key === activeKey;
          const displayName = getDisplayName(item.account);
          const handle = getQualifiedHandle(item);

          return (
            <div key={key} className={`account-switcher-item ${isActive ? 'active' : ''}`}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className="account-switcher-select"
                onClick={() => {
                  if (!isActive) {
                    onSwitchAccount(key);
                  }
                  onAfterAction?.();
                }}
              >
                <img
                  src={item.account.avatar}
                  alt={displayName}
                  className="avatar avatar-sm"
                />
                <div className="account-switcher-meta">
                  <div className="account-switcher-name">
                    <span>{displayName}</span>
                    {item.isDemo && <span className="brand-badge">DEMO</span>}
                  </div>
                  <div className="account-switcher-handle">{handle}</div>
                </div>
                {isActive && (
                  <Check
                    size={18}
                    className="account-switcher-check"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                className="icon-btn account-switcher-logout"
                onClick={() => {
                  onLogoutAccount(key);
                  onAfterAction?.();
                }}
                aria-label={`${handle} abmelden`}
                title={`${handle} abmelden`}
              >
                <LogOut size={16} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="account-switcher-divider" />

      <button
        type="button"
        className="account-switcher-action"
        onClick={() => {
          onAfterAction?.();
          onAddAccount();
        }}
      >
        <UserPlus size={18} aria-hidden="true" />
        <span>Weiteren Account hinzufügen</span>
      </button>
    </>
  );
}

interface DesktopAccountSwitcherProps {
  sessions: AuthSession[];
  activeSession: AuthSession;
  onSwitchAccount: (key: string) => void;
  onAddAccount: () => void;
  onLogoutAccount: (key: string) => void;
}

export function DesktopAccountSwitcher({
  sessions,
  activeSession,
  onSwitchAccount,
  onAddAccount,
  onLogoutAccount,
}: DesktopAccountSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeKey = getSessionKey(activeSession);
  const displayName = getDisplayName(activeSession.account);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="account-switcher-wrap">
      {open && (
        <div
          className="account-switcher-popover"
          aria-label="Account wechseln"
        >
          <AccountListContent
            sessions={sessions}
            activeKey={activeKey}
            onSwitchAccount={onSwitchAccount}
            onAddAccount={onAddAccount}
            onLogoutAccount={onLogoutAccount}
            onAfterAction={() => setOpen(false)}
          />
        </div>
      )}

      <button
        id="account-switcher-btn"
        type="button"
        className={`account-pill ${open ? 'open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account wechseln (${displayName})`}
        title={
          sessions.length > 1
            ? `Account wechseln (${sessions.length} angemeldet)`
            : 'Account-Menü öffnen'
        }
      >
        <span className="account-pill-avatar-wrap">
          <img
            src={activeSession.account.avatar}
            alt={displayName}
            className="avatar"
          />
          {sessions.length > 1 && (
            <span className="account-count-badge" aria-hidden="true">
              {sessions.length}
            </span>
          )}
        </span>
        <div className="account-pill-info">
          <div className="account-pill-name">{displayName}</div>
          <div className="account-pill-handle">{getQualifiedHandle(activeSession)}</div>
        </div>
        <ChevronsUpDown
          size={17}
          className="account-pill-chevron"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

interface MobileAccountButtonProps {
  activeSession: AuthSession;
  accountCount: number;
  onClick: () => void;
}

export function MobileAccountButton({
  activeSession,
  accountCount,
  onClick,
}: MobileAccountButtonProps) {
  const displayName = getDisplayName(activeSession.account);

  return (
    <button
      type="button"
      className="mobile-account-btn"
      onClick={onClick}
      aria-label={`Account wechseln (${displayName})`}
      title="Account wechseln"
    >
      <img
        src={activeSession.account.avatar}
        alt={displayName}
        className="mobile-account-avatar"
      />
      {accountCount > 1 && (
        <span className="mobile-account-badge" aria-hidden="true">
          {accountCount}
        </span>
      )}
    </button>
  );
}

interface AccountSwitcherModalProps {
  sessions: AuthSession[];
  activeKey: string | null;
  onSwitchAccount: (key: string) => void;
  onAddAccount: () => void;
  onLogoutAccount: (key: string) => void;
  onClose: () => void;
}

export function AccountSwitcherModal({
  sessions,
  activeKey,
  onSwitchAccount,
  onAddAccount,
  onLogoutAccount,
  onClose,
}: AccountSwitcherModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop account-switcher-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-switcher-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card account-switcher-modal">
        <div className="modal-header">
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Schließen"
          >
            <X size={20} />
          </button>
          <span id="account-switcher-modal-title" className="modal-title">
            Accounts
          </span>
          <span style={{ width: 34 }} aria-hidden="true" />
        </div>

        <div className="account-switcher-modal-body">
          <AccountListContent
            sessions={sessions}
            activeKey={activeKey}
            onSwitchAccount={onSwitchAccount}
            onAddAccount={onAddAccount}
            onLogoutAccount={onLogoutAccount}
            onAfterAction={onClose}
          />
        </div>
      </div>
    </div>
  );
}
