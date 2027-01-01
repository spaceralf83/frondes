import { RefreshCw, WifiOff } from 'lucide-react';

interface OfflineSyncBarProps {
  cachedCount: number;
  outboxCount: number;
  lastSyncedAt: string | null;
  syncing: boolean;
  onSync: () => void;
}

function formatLastSync(value: string | null): string {
  if (!value) return 'Noch nicht synchronisiert';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Noch nicht synchronisiert';
  return `Zuletzt synchronisiert: ${date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function OfflineSyncBar({
  cachedCount,
  outboxCount,
  lastSyncedAt,
  syncing,
  onSync,
}: OfflineSyncBarProps) {
  return (
    <div className="offline-sync-bar">
      <span className="offline-sync-icon" aria-hidden="true">
        <WifiOff size={21} />
      </span>
      <div className="offline-sync-copy" role="status" aria-live="polite">
        <strong>Offline-Modus aktiv</strong>
        <span>
          {syncing
            ? 'Verbindung wird geprüft und Daten werden synchronisiert …'
            : outboxCount > 0
              ? `${outboxCount} ${outboxCount === 1 ? 'Beitrag' : 'Beiträge'} im Postausgang · ${cachedCount} lokal gespeichert`
              : `${cachedCount} Beiträge lokal gespeichert`}
        </span>
        <small>{formatLastSync(lastSyncedAt)}</small>
      </div>
      <button
        type="button"
        className={`btn-solid offline-sync-button ${syncing ? 'is-syncing' : ''}`}
        onClick={onSync}
        disabled={syncing}
        aria-label="Jetzt synchronisieren"
      >
        <RefreshCw size={17} aria-hidden="true" />
        <span>{syncing ? 'Sync läuft …' : 'Sync'}</span>
      </button>
    </div>
  );
}
