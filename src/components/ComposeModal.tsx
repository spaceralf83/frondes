import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FediverseClient } from '../api/client';
import type {
  Account,
  CreateStatusPayload,
  ScheduledStatus,
  Status,
  StatusTag,
} from '../types/mastodon';
import { htmlToPlainText } from '../utils/editStatus';
import { formatRelativeTime, getDisplayName, stripHtml } from '../utils/format';
import { Composer, type ComposerSubmitMeta } from './Composer';

interface ComposeModalProps {
  client: FediverseClient;
  currentUser: Account;
  maxCharacters: number;
  knownHashtags: StatusTag[];
  knownAccounts: Account[];
  offlineMode?: boolean;
  replyTo?: Status | null;
  editStatus?: Status | null;
  editScheduledStatus?: ScheduledStatus | null;
  onClose: () => void;
  onSubmit: (payload: CreateStatusPayload, meta: ComposerSubmitMeta) => Promise<void>;
  onSubmitEditStatus?: (
    target: Status,
    payload: CreateStatusPayload,
    meta: ComposerSubmitMeta,
  ) => Promise<void>;
  onSubmitEditScheduled?: (
    target: ScheduledStatus,
    payload: CreateStatusPayload,
    meta: ComposerSubmitMeta,
  ) => Promise<void>;
}

export function ComposeModal({
  client,
  currentUser,
  maxCharacters,
  knownHashtags,
  knownAccounts,
  offlineMode = false,
  replyTo,
  editStatus,
  editScheduledStatus,
  onClose,
  onSubmit,
  onSubmitEditStatus,
  onSubmitEditScheduled,
}: ComposeModalProps) {
  const [loadedSource, setLoadedSource] = useState<{
    statusId: string;
    text: string;
    spoilerText: string;
  } | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    if (!editStatus) return;
    let cancelled = false;
    const statusId = editStatus.id;
    const fallbackText = htmlToPlainText(editStatus.content);
    const fallbackSpoiler = editStatus.spoiler_text || '';

    client
      .getStatusSource(statusId)
      .then((source) => {
        if (cancelled) return;
        setLoadedSource({
          statusId,
          text: source.text,
          spoilerText: source.spoiler_text || '',
        });
      })
      .catch(() => {
        if (cancelled) return;
        setLoadedSource({
          statusId,
          text: fallbackText,
          spoilerText: fallbackSpoiler,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [client, editStatus]);

  const isLoadingSource = Boolean(editStatus && loadedSource?.statusId !== editStatus.id);

  const modalTitle = editStatus
    ? 'Beitrag bearbeiten'
    : editScheduledStatus
      ? 'Geplanten Beitrag bearbeiten'
      : replyTo
        ? 'Antwort verfassen'
        : 'Neuer Beitrag';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-card-visible">
        <div className="modal-header">
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Schließen"
          >
            <X size={20} />
          </button>
          <span className="modal-title">{modalTitle}</span>
          <span style={{ width: 36 }} />
        </div>

        {replyTo && !editStatus && !editScheduledStatus && (
          <div className="modal-reply-preview">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <img
                src={replyTo.account.avatar}
                alt={getDisplayName(replyTo.account)}
                className="avatar"
              />
              <div className="modal-reply-line" />
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: 8 }}>
              <div className="status-header">
                <span className="status-author-name">{getDisplayName(replyTo.account)}</span>
                <span className="status-author-handle">@{replyTo.account.acct}</span>
                <span className="status-dot">·</span>
                <span className="status-time">{formatRelativeTime(replyTo.created_at)}</span>
              </div>
              <div className="notification-snippet" style={{ marginTop: 4 }}>
                {stripHtml(replyTo.content)}
              </div>
            </div>
          </div>
        )}

        {isLoadingSource ? (
          <div className="loading-center" style={{ padding: '48px 16px' }}>
            <span className="spinner" />
          </div>
        ) : editStatus ? (
          <Composer
            key={`edit-status-${editStatus.id}`}
            client={client}
            currentUser={currentUser}
            maxCharacters={maxCharacters}
            knownHashtags={knownHashtags}
            knownAccounts={knownAccounts}
            initialText={loadedSource?.text ?? ''}
            initialSpoilerText={loadedSource?.spoilerText ?? ''}
            initialVisibility={editStatus.visibility}
            initialMedia={editStatus.media_attachments}
            allowSchedule={false}
            allowVisibilityChange={false}
            resetOnSubmit={false}
            placeholder="Beitrag bearbeiten…"
            submitLabel="Speichern"
            autoFocus
            constrainHeight
            onSubmit={async (payload, meta) => {
              if (!onSubmitEditStatus) return;
              await onSubmitEditStatus(editStatus, payload, meta);
              onClose();
            }}
          />
        ) : editScheduledStatus ? (
          <Composer
            key={`edit-scheduled-${editScheduledStatus.id}`}
            client={client}
            currentUser={currentUser}
            maxCharacters={maxCharacters}
            knownHashtags={knownHashtags}
            knownAccounts={knownAccounts}
            initialText={editScheduledStatus.params.text || ''}
            initialSpoilerText={editScheduledStatus.params.spoiler_text || ''}
            initialVisibility={editScheduledStatus.params.visibility || 'public'}
            initialScheduledAt={editScheduledStatus.scheduled_at}
            initialMedia={editScheduledStatus.media_attachments}
            allowSchedule
            allowVisibilityChange
            resetOnSubmit={false}
            placeholder="Geplanten Beitrag bearbeiten…"
            submitLabel="Jetzt posten"
            scheduleSubmitLabel="Speichern"
            autoFocus
            constrainHeight
            onSubmit={async (payload, meta) => {
              if (!onSubmitEditScheduled) return;
              await onSubmitEditScheduled(editScheduledStatus, payload, meta);
              onClose();
            }}
          />
        ) : (
          <Composer
            client={client}
            currentUser={currentUser}
            maxCharacters={maxCharacters}
            knownHashtags={knownHashtags}
            knownAccounts={knownAccounts}
            replyTo={replyTo}
            offlineMode={offlineMode}
            allowSchedule={!offlineMode}
            placeholder={replyTo ? 'Deine Antwort posten…' : 'Was passiert gerade?'}
            submitLabel={replyTo ? 'Antworten' : 'Posten'}
            autoFocus
            constrainHeight
            onSubmit={async (payload, meta) => {
              await onSubmit(payload, meta);
              onClose();
            }}
          />
        )}
      </div>
    </div>
  );
}
