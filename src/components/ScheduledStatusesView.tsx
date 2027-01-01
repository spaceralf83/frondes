import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  Film,
  Music,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { ScheduledStatus, StatusVisibility } from '../types/mastodon';
import type { OutboxItem } from '../utils/offline';
import { OfflineSyncBar } from './OfflineSyncBar';
import { OutboxPanel } from './OutboxPanel';
import {
  formatScheduledCountdown,
  formatScheduledDateTime,
  getMinScheduledDate,
  getTomorrowMorningDate,
  toLocalDateTimeInputValue,
  validateScheduledAt,
} from '../utils/scheduledStatuses';

const VISIBILITY_LABELS: Record<StatusVisibility, string> = {
  public: 'Öffentlich',
  unlisted: 'Nicht gelistet',
  private: 'Nur Follower',
  direct: 'Direkt',
};

interface ScheduledStatusesViewProps {
  statuses: ScheduledStatus[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  headerLeftSlot?: ReactNode;
  offlineEnabled?: boolean;
  outboxItems?: OutboxItem[];
  cachedStatusCount?: number;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  onSync?: () => void;
  onDeleteOutbox?: (id: string) => Promise<void>;
  onRefresh: () => void;
  onLoadMore: () => void;
  onEdit: (status: ScheduledStatus) => void;
  onUpdateSchedule: (id: string, scheduledAt: string) => Promise<void>;
  onCancelSchedule: (id: string) => Promise<void>;
  onOpenCompose: () => void;
}

export function ScheduledStatusesView({
  statuses,
  loading,
  loadingMore,
  hasMore,
  error,
  headerLeftSlot,
  offlineEnabled = false,
  outboxItems = [],
  cachedStatusCount = 0,
  lastSyncedAt = null,
  syncing = false,
  onSync,
  onDeleteOutbox,
  onRefresh,
  onLoadMore,
  onEdit,
  onUpdateSchedule,
  onCancelSchedule,
  onOpenCompose,
}: ScheduledStatusesViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function startEditing(item: ScheduledStatus) {
    const parsed = new Date(item.scheduled_at);
    const initial = Number.isNaN(parsed.getTime())
      ? getMinScheduledDate()
      : parsed;
    setEditingId(item.id);
    setEditValue(toLocalDateTimeInputValue(initial));
    setEditError(null);
    setConfirmDeleteId(null);
  }

  function stopEditing() {
    setEditingId(null);
    setEditValue('');
    setEditError(null);
  }

  async function handleSaveSchedule(id: string) {
    const validation = validateScheduledAt(editValue);
    if (!validation.valid) {
      setEditError(validation.error);
      return;
    }

    setSavingId(id);
    setEditError(null);
    try {
      await onUpdateSchedule(id, validation.isoString);
      stopEditing();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Zeitpunkt konnte nicht aktualisiert werden.',
      );
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setDeletingId(id);
    try {
      await onCancelSchedule(id);
      setConfirmDeleteId(null);
      if (editingId === id) {
        stopEditing();
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section aria-label={offlineEnabled ? 'Postausgang und geplante Beiträge' : 'Geplante Beiträge'}>
      <header className="sticky-header">
        <div className="header-bar">
          <div className="header-left">
            {headerLeftSlot}
            <h1 className="header-title">
              {offlineEnabled ? 'Geplant & Postausgang' : 'Geplante Beiträge'}
            </h1>
            {statuses.length + outboxItems.length > 0 && (
              <span className="header-subtitle">{statuses.length + outboxItems.length}</span>
            )}
          </div>
          {!offlineEnabled && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn-outline"
                style={{ height: 32, padding: '0 12px', fontSize: 13 }}
                onClick={onOpenCompose}
              >
                Neu planen
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Geplante Beiträge aktualisieren"
                title="Aktualisieren"
              >
                <RefreshCw size={18} />
              </button>
            </div>
          )}
        </div>
      </header>

      {offlineEnabled && onSync && (
        <OfflineSyncBar
          cachedCount={cachedStatusCount}
          outboxCount={outboxItems.length}
          lastSyncedAt={lastSyncedAt}
          syncing={syncing}
          onSync={onSync}
        />
      )}

      {error && (
        <div style={{ padding: 16 }}>
          <div className="alert-box alert-error" role="alert">
            {error}
          </div>
        </div>
      )}

      {loading && statuses.length === 0 && !offlineEnabled ? (
        <div className="loading-center">
          <span className="spinner" />
        </div>
      ) : statuses.length === 0 && !offlineEnabled ? (
        <div className="empty-state">
          <CalendarClock size={36} style={{ marginBottom: 12, opacity: 0.6 }} />
          <h2>Noch keine geplanten Beiträge</h2>
          <p>
            Klicke beim Verfassen eines Beitrags auf <strong>Planen</strong>, um Datum und
            Uhrzeit für die automatische Veröffentlichung festzulegen.
          </p>
        </div>
      ) : (
        <>
          {offlineEnabled && onDeleteOutbox && (
            <OutboxPanel
              items={outboxItems}
              syncing={syncing}
              onDelete={onDeleteOutbox}
            />
          )}

          {offlineEnabled && statuses.length > 0 && (
            <div className="scheduled-list-heading">
              <h2>Geplante Beiträge</h2>
              <span>{statuses.length}</span>
            </div>
          )}

          {offlineEnabled && statuses.length === 0 && (
            <div className="scheduled-offline-empty">Keine geplanten Beiträge gespeichert.</div>
          )}

          {statuses.map((item) => {
            const isEditing = editingId === item.id;
            const isSaving = savingId === item.id;
            const isDeleting = deletingId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;
            const visibility = item.params.visibility || 'public';
            const liveValidation = isEditing ? validateScheduledAt(editValue) : null;

            return (
              <article key={item.id} className="scheduled-card">
                <div className="scheduled-card-header">
                  <div className="scheduled-time-group">
                    <span className="scheduled-time-badge">
                      <CalendarClock size={14} />
                      <span>{formatScheduledDateTime(item.scheduled_at)}</span>
                    </span>
                    <span className="scheduled-countdown">
                      {formatScheduledCountdown(item.scheduled_at)}
                    </span>
                  </div>

                  <div className="scheduled-meta-tags">
                    {item.params.in_reply_to_id && (
                      <span className="scheduled-meta-pill">Antwort</span>
                    )}
                    <span className="scheduled-meta-pill">
                      {VISIBILITY_LABELS[visibility] || visibility}
                    </span>
                  </div>
                </div>

                {item.params.spoiler_text && (
                  <div className="scheduled-cw-badge">
                    <AlertTriangle size={13} />
                    <span>CW: {item.params.spoiler_text}</span>
                  </div>
                )}

                {item.params.text && (
                  <div className="scheduled-card-text">{item.params.text}</div>
                )}

                {item.media_attachments.length > 0 && (
                  <div className="scheduled-media-grid" aria-label="Angehängte Medien">
                    {item.media_attachments.map((media) => (
                      <div key={media.id} className="scheduled-media-thumb">
                        {media.type === 'image' ? (
                          <img
                            src={media.preview_url || media.url}
                            alt={media.description || 'Angehängtes Bild'}
                            className="composer-attachment-media"
                            loading="lazy"
                          />
                        ) : media.type === 'video' || media.type === 'gifv' ? (
                          <div className="composer-attachment-audio-icon" aria-label="Video">
                            <Film size={20} />
                          </div>
                        ) : (
                          <div className="composer-attachment-audio-icon" aria-label="Audio">
                            <Music size={20} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {isEditing && (
                  <div className="scheduled-edit-box">
                    <div className="composer-schedule-controls">
                      <input
                        type="datetime-local"
                        className="composer-schedule-input"
                        value={editValue}
                        min={toLocalDateTimeInputValue(getMinScheduledDate())}
                        onChange={(e) => {
                          setEditValue(e.target.value);
                          setEditError(null);
                        }}
                        disabled={isSaving}
                        aria-label="Neuer Veröffentlichungszeitpunkt"
                      />
                      <div className="composer-schedule-presets">
                        <button
                          type="button"
                          className="composer-schedule-preset-btn"
                          onClick={() => {
                            setEditValue(
                              toLocalDateTimeInputValue(new Date(Date.now() + 15 * 60_000)),
                            );
                            setEditError(null);
                          }}
                          disabled={isSaving}
                        >
                          +15 Min.
                        </button>
                        <button
                          type="button"
                          className="composer-schedule-preset-btn"
                          onClick={() => {
                            setEditValue(
                              toLocalDateTimeInputValue(new Date(Date.now() + 60 * 60_000)),
                            );
                            setEditError(null);
                          }}
                          disabled={isSaving}
                        >
                          +1 Std.
                        </button>
                        <button
                          type="button"
                          className="composer-schedule-preset-btn"
                          onClick={() => {
                            setEditValue(toLocalDateTimeInputValue(getTomorrowMorningDate()));
                            setEditError(null);
                          }}
                          disabled={isSaving}
                        >
                          Morgen 09:00
                        </button>
                      </div>
                    </div>

                    {(editError || (liveValidation && !liveValidation.valid)) && (
                      <div className="composer-schedule-hint is-error" role="alert">
                        {editError || (liveValidation && !liveValidation.valid ? liveValidation.error : '')}
                      </div>
                    )}

                    <div className="scheduled-edit-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ height: 32, padding: '0 14px', fontSize: 13 }}
                        onClick={() => void handleSaveSchedule(item.id)}
                        disabled={
                          isSaving || Boolean(liveValidation && !liveValidation.valid)
                        }
                      >
                        <Check size={14} />
                        <span>{isSaving ? 'Speichert…' : 'Speichern'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-outline"
                        style={{ height: 32, padding: '0 12px', fontSize: 13 }}
                        onClick={stopEditing}
                        disabled={isSaving}
                      >
                        <X size={14} />
                        <span>Abbrechen</span>
                      </button>
                    </div>
                  </div>
                )}

                {!offlineEnabled && (
                <div className="scheduled-card-actions">
                  {!isEditing && (
                    <>
                      <button
                        type="button"
                        className="composer-tool-btn"
                        onClick={() => onEdit(item)}
                        disabled={isDeleting || isSaving}
                      >
                        <Pencil size={14} />
                        <span>Bearbeiten</span>
                      </button>

                      <button
                        type="button"
                        className="composer-tool-btn"
                        onClick={() => startEditing(item)}
                        disabled={isDeleting}
                      >
                        <Clock size={14} />
                        <span>Zeit ändern</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className={`scheduled-delete-btn ${isConfirmingDelete ? 'armed' : ''}`}
                    onClick={() => void handleDelete(item.id)}
                    onBlur={() => {
                      if (confirmDeleteId === item.id) {
                        setConfirmDeleteId(null);
                      }
                    }}
                    disabled={isDeleting || isSaving}
                  >
                    <Trash2 size={14} />
                    <span>
                      {isDeleting
                        ? 'Wird gelöscht…'
                        : isConfirmingDelete
                          ? 'Wirklich löschen?'
                          : 'Löschen'}
                    </span>
                  </button>
                </div>
                )}
              </article>
            );
          })}

          {hasMore && !offlineEnabled && (
            <button
              type="button"
              className="load-more-btn"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore
                ? 'Lade weitere geplante Beiträge…'
                : 'Weitere geplante Beiträge laden'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
