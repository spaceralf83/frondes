import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock3, Film, Music, Send, Trash2 } from 'lucide-react';
import type { StatusVisibility } from '../types/mastodon';
import type { OutboxItem, OutboxMedia } from '../utils/offline';

const VISIBILITY_LABELS: Record<StatusVisibility, string> = {
  public: 'Öffentlich',
  unlisted: 'Nicht gelistet',
  private: 'Nur Follower',
  direct: 'Direkt',
};

interface OutboxPanelProps {
  items: OutboxItem[];
  syncing: boolean;
  onDelete: (id: string) => Promise<void>;
}

function OutboxMediaPreview({ media }: { media: Extract<OutboxMedia, { kind: 'new' }> }) {
  const url = useMemo(() => URL.createObjectURL(media.blob), [media.blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const label = media.description || media.name;

  if (media.mimeType.startsWith('image/')) {
    return <img className="outbox-media-preview" src={url} alt={label} />;
  }
  if (media.mimeType.startsWith('video/')) {
    return <video className="outbox-media-preview" src={url} controls preload="metadata" aria-label={label} />;
  }
  if (media.mimeType.startsWith('audio/')) {
    return (
      <div className="outbox-audio-preview">
        <Music size={20} aria-hidden="true" />
        <audio src={url} controls preload="metadata" aria-label={label} />
      </div>
    );
  }
  return (
    <div className="outbox-file-preview">
      <Film size={20} aria-hidden="true" />
      <span>{media.name}</span>
    </div>
  );
}

function formatCreatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OutboxPanel({ items, syncing, onDelete }: OutboxPanelProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="outbox-panel" aria-labelledby="outbox-title">
      <div className="outbox-section-header">
        <div>
          <h2 id="outbox-title">Postausgang</h2>
          <p>Beiträge werden erst beim manuellen Sync veröffentlicht.</p>
        </div>
        <span className="outbox-count">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="outbox-empty">
          <Send size={22} aria-hidden="true" />
          <span>Der Postausgang ist leer.</span>
        </div>
      ) : (
        <div className="outbox-list">
          {items.map((item) => {
            const newMedia = item.media.filter(
              (media): media is Extract<OutboxMedia, { kind: 'new' }> => media.kind === 'new',
            );
            const existingCount = item.media.length - newMedia.length;
            const visibility = item.payload.visibility || 'public';
            const isDeleting = deletingId === item.id;
            const isConfirming = confirmDeleteId === item.id;
            return (
              <article key={item.id} className="outbox-card">
                <div className="outbox-card-header">
                  <span className="outbox-pending-badge">
                    <Clock3 size={13} aria-hidden="true" />
                    Wartet auf Sync
                  </span>
                  <time dateTime={item.createdAt}>{formatCreatedAt(item.createdAt)}</time>
                </div>
                <div className="outbox-meta-tags">
                  {item.payload.in_reply_to_id && <span>Antwort</span>}
                  <span>{VISIBILITY_LABELS[visibility]}</span>
                  {existingCount > 0 && <span>{existingCount} vorhandene Medien</span>}
                </div>
                {item.payload.spoiler_text && (
                  <div className="scheduled-cw-badge">
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>CW: {item.payload.spoiler_text}</span>
                  </div>
                )}
                {item.payload.status && <div className="outbox-card-text">{item.payload.status}</div>}
                {newMedia.length > 0 && (
                  <div className="outbox-media-grid" aria-label="Lokal gespeicherte Medien">
                    {newMedia.map((media) => (
                      <OutboxMediaPreview key={media.id} media={media} />
                    ))}
                  </div>
                )}
                <div className="outbox-card-actions">
                  <button
                    type="button"
                    className={`scheduled-delete-btn ${isConfirming ? 'armed' : ''}`}
                    disabled={syncing || isDeleting}
                    onClick={() => void handleDelete(item.id)}
                    onBlur={() => {
                      if (confirmDeleteId === item.id) setConfirmDeleteId(null);
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>
                      {isDeleting
                        ? 'Wird gelöscht …'
                        : isConfirming
                          ? 'Wirklich löschen?'
                          : 'Aus Postausgang löschen'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
