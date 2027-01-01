import type { FediverseClient } from '../api/client';
import type { Account, CreateStatusPayload, Status, StatusTag } from '../types/mastodon';
import { Composer, type ComposerSubmitMeta } from './Composer';
import { OfflineSyncBar } from './OfflineSyncBar';
import { StatusCard } from './StatusCard';

interface HomeViewProps {
  client: FediverseClient;
  currentUser: Account;
  maxCharacters: number;
  knownHashtags: StatusTag[];
  knownAccounts: Account[];
  offlineEnabled?: boolean;
  outboxCount?: number;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  onSync?: () => void;
  statuses: Status[];
  pendingNewCount: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  onShowNewPosts: () => void;
  onLoadMore: () => void;
  onCreatePost: (payload: CreateStatusPayload, meta: ComposerSubmitMeta) => Promise<void>;
  onReply: (status: Status) => void;
  onToggleLike: (status: Status) => Promise<void>;
  onToggleBoost: (status: Status) => Promise<void>;
  onToggleBookmark: (status: Status) => Promise<void>;
  onEdit?: (status: Status) => void;
  onDelete: (status: Status) => Promise<void>;
  onOpenThread: (status: Status) => void;
  onSelectAccount: (account: Account) => void;
  onSelectHashtag?: (hashtag: string, posterInstanceUrl?: string) => void;
}

export function HomeView({
  client,
  currentUser,
  maxCharacters,
  knownHashtags,
  knownAccounts,
  offlineEnabled = false,
  outboxCount = 0,
  lastSyncedAt = null,
  syncing = false,
  onSync,
  statuses,
  pendingNewCount,
  loading,
  loadingMore,
  hasMore,
  error,
  onShowNewPosts,
  onLoadMore,
  onCreatePost,
  onReply,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onEdit,
  onDelete,
  onOpenThread,
  onSelectAccount,
  onSelectHashtag,
}: HomeViewProps) {
  return (
    <section aria-label="Home Timeline">
      {offlineEnabled && onSync && (
        <OfflineSyncBar
          cachedCount={statuses.length}
          outboxCount={outboxCount}
          lastSyncedAt={lastSyncedAt}
          syncing={syncing}
          onSync={onSync}
        />
      )}

      <div className="home-composer">
        <Composer
          client={client}
          currentUser={currentUser}
          maxCharacters={maxCharacters}
          knownHashtags={knownHashtags}
          knownAccounts={knownAccounts}
          offlineMode={offlineEnabled}
          allowSchedule={!offlineEnabled}
          onSubmit={onCreatePost}
        />
      </div>

      {pendingNewCount > 0 && (
        <button
          id="show-new-posts-banner"
          type="button"
          className="new-posts-banner"
          onClick={onShowNewPosts}
        >
          {pendingNewCount === 1
            ? '1 neuen Beitrag anzeigen'
            : `${pendingNewCount} neue Beiträge anzeigen`}
        </button>
      )}

      {error && (
        <div style={{ padding: 16 }}>
          <div className="alert-box alert-error" role="alert">
            {error}
          </div>
        </div>
      )}

      {loading && statuses.length === 0 ? (
        <div className="loading-center">
          <span className="spinner" />
        </div>
      ) : statuses.length === 0 ? (
        <div className="empty-state">
          <h2>{offlineEnabled ? 'Noch keine Offline-Beiträge' : 'Deine Timeline ist noch leer'}</h2>
          <p>
            {offlineEnabled
              ? 'Tippe auf „Sync“, um Beiträge und Medien für die Offline-Nutzung zu laden.'
              : 'Suche nach Accounts im Fediverse und folge ihnen, oder verfasse deinen ersten Beitrag.'}
          </p>
        </div>
      ) : (
        <>
          {statuses.map((status) => (
            <StatusCard
              key={status.id}
              status={status}
              currentUserId={currentUser.id}
              onReply={onReply}
              onToggleLike={onToggleLike}
              onToggleBoost={onToggleBoost}
              onToggleBookmark={onToggleBookmark}
              onEdit={onEdit}
              onDelete={onDelete}
              onOpenThread={onOpenThread}
              onSelectAccount={onSelectAccount}
              onSelectHashtag={onSelectHashtag}
            />
          ))}

          {hasMore && (
            <button
              type="button"
              className="load-more-btn"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? 'Lade ältere Beiträge…' : 'Ältere Beiträge laden'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
