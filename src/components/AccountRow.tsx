import type { Account, Relationship } from '../types/mastodon';
import { getDisplayName, sanitizeDisplayNameHtml, stripHtml } from '../utils/format';
import { AccountActionButtons } from './AccountActionButtons';

interface AccountRowProps {
  account: Account;
  relationship?: Relationship;
  currentUserId: string;
  compact?: boolean;
  onSelectAccount: (account: Account) => void;
  onToggleFollow: (accountId: string, currentlyFollowing: boolean) => Promise<void>;
  onToggleBlock: (accountId: string, currentlyBlocking: boolean) => Promise<void>;
}

export function AccountRow({
  account,
  relationship,
  currentUserId,
  compact = false,
  onSelectAccount,
  onToggleFollow,
  onToggleBlock,
}: AccountRowProps) {
  const isMe = account.id === currentUserId;
  const displayNameHtml = sanitizeDisplayNameHtml(getDisplayName(account), account.emojis);
  const bioText = compact ? '' : stripHtml(account.note);

  return (
    <div
      className="account-row"
      onClick={() => onSelectAccount(account)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectAccount(account);
        }
      }}
    >
      <img
        src={account.avatar}
        alt={getDisplayName(account)}
        className={`avatar ${compact ? 'avatar-sm' : ''}`}
        loading="lazy"
      />
      <div className="account-row-main">
        <div className="account-row-header">
          <div className="account-row-names">
            <div
              className="account-row-display"
              dangerouslySetInnerHTML={{ __html: displayNameHtml }}
            />
            <div className="account-row-handle">
              @{account.acct}
              {relationship?.followed_by && (
                <span className="follows-you-badge">Folgt dir</span>
              )}
            </div>
          </div>

          {!isMe && (
            <AccountActionButtons
              account={account}
              relationship={relationship}
              compact={compact}
              onToggleFollow={onToggleFollow}
              onToggleBlock={onToggleBlock}
            />
          )}
        </div>

        {bioText && <div className="account-row-bio">{bioText}</div>}
      </div>
    </div>
  );
}
