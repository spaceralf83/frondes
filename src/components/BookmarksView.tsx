import type { ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Account, Status } from '../types/mastodon';
import { StatusCard } from './StatusCard';

interface BookmarksViewProps {
  currentUserId: string;
  statuses: Status[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  headerLeftSlot?: ReactNode;
  onRefresh: () => void;
  onLoadMore: () => void;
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

export function BookmarksView({
  currentUserId,
  statuses,
  loading,
  loadingMore,
  hasMore,
  error,
  headerLeftSlot,
  onRefresh,
  onLoadMore,
  onReply,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onEdit,
  onDelete,
  onOpenThread,
  onSelectAccount,
  onSelectHashtag,
}: BookmarksViewProps) {
  return (
    <section aria-label="Lesezeichen">
      <header className="sticky-header">
        <div className="header-bar">
          <div className="header-left">
            {headerLeftSlot}
            <h1 className="header-title">Lesezeichen</h1>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Lesezeichen aktualisieren"
            title="Aktualisieren"
          >
            <RefreshCw size={18} />
          </button>
        </div>
      </header>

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
          <h2>Noch keine Lesezeichen</h2>
          <p>
            Speichere Beiträge mit dem Lesezeichen-Symbol, um sie hier jederzeit schnell
            wiederzufinden.
          </p>
        </div>
      ) : (
        <>
          {statuses.map((status) => (
            <StatusCard
              key={status.id}
              status={status}
              currentUserId={currentUserId}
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
              {loadingMore ? 'Lade ältere Lesezeichen…' : 'Ältere Lesezeichen laden'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
