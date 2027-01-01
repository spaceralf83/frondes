import { useState, type FormEvent, type ReactNode } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  LogOut,
  Palette,
  Plus,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import type { FediverseClient } from '../api/client';
import type { AuthSession } from '../types/mastodon';
import { getDisplayName } from '../utils/format';
import {
  MAX_CACHED_STATUSES,
  MIN_CACHED_STATUSES,
  type OfflineSettings,
} from '../utils/offline';
import { getQualifiedHandle, getSessionKey } from '../utils/sessions';
import {
  addTrendInstance,
  getTrendInstanceHost,
  MAX_TREND_INSTANCES,
} from '../utils/trendInstances';
import { PushNotificationSettings } from './PushNotificationSettings';

export type ThemeMode = 'solarpunk' | 'solarpunk-dusk';

export const THEME_OPTIONS: ReadonlyArray<{ mode: ThemeMode; label: string }> = [
  { mode: 'solarpunk', label: 'Hellgrün' },
  { mode: 'solarpunk-dusk', label: 'Dunkelgrün' },
];

export function isThemeMode(value: string | null): value is ThemeMode {
  return THEME_OPTIONS.some((option) => option.mode === value);
}

interface SettingsViewProps {
  client: FediverseClient;
  sessions: AuthSession[];
  activeSessionKey: string | null;
  onSwitchAccount: (key: string) => void;
  onAddAccount: () => void;
  onLogoutAccount: (key: string) => void;
  headerLeftSlot?: ReactNode;
  vapidPublicKey?: string;
  scopes?: string;
  onReauthenticate: () => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  offlineSettings: OfflineSettings;
  onOfflineSettingsChange: (settings: OfflineSettings) => void;
  cachedStatusCount: number;
  outboxCount: number;
  trendInstances: string[];
  onTrendInstancesChange: (instances: string[]) => void;
  canInstall: boolean;
  isInstalled: boolean;
  onPromptInstall: () => Promise<boolean>;
  onShowToast: (message: string) => void;
}

export function SettingsView({
  client,
  sessions,
  activeSessionKey,
  onSwitchAccount,
  onAddAccount,
  onLogoutAccount,
  headerLeftSlot,
  vapidPublicKey,
  scopes,
  onReauthenticate,
  theme,
  onThemeChange,
  offlineSettings,
  onOfflineSettingsChange,
  cachedStatusCount,
  outboxCount,
  trendInstances,
  onTrendInstancesChange,
  canInstall,
  isInstalled,
  onPromptInstall,
  onShowToast,
}: SettingsViewProps) {
  const [instanceInput, setInstanceInput] = useState('');
  const [instanceError, setInstanceError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const limitReached = trendInstances.length >= MAX_TREND_INSTANCES;

  function handleAddInstance(event: FormEvent) {
    event.preventDefault();
    try {
      const next = addTrendInstance(trendInstances, instanceInput);
      onTrendInstancesChange(next);
      setInstanceInput('');
      setInstanceError(null);
    } catch (error) {
      setInstanceError(
        error instanceof Error ? error.message : 'Instanz konnte nicht hinzugefügt werden.',
      );
    }
  }

  async function handleInstall() {
    setInstalling(true);
    try {
      const installed = await onPromptInstall();
      if (installed) onShowToast('Frondes wurde installiert');
    } catch (error) {
      onShowToast(
        error instanceof Error ? error.message : 'Die Installation konnte nicht gestartet werden.',
      );
    } finally {
      setInstalling(false);
    }
  }

  return (
    <section aria-label="Einstellungen">
      <header className="sticky-header">
        <div className="header-bar">
          <div className="header-left">
            {headerLeftSlot}
            <h1 className="header-title">Einstellungen</h1>
          </div>
        </div>
      </header>

      <div className="settings-content">
        <section className="settings-section" aria-labelledby="settings-accounts">
          <h2 id="settings-accounts" className="settings-section-title">
            Accounts
          </h2>
          <div className="settings-section-intro">
            <span className="settings-row-icon" aria-hidden="true">
              <Users size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Angemeldete Accounts</strong>
              <span>
                Wechsle schnell zwischen mehreren Mastodon- oder GoToSocial-Accounts oder
                melde weitere Accounts an.
              </span>
            </div>
          </div>

          <div className="settings-accounts-list">
            {sessions.map((item) => {
              const key = getSessionKey(item);
              const isActive = key === activeSessionKey;
              const displayName = getDisplayName(item.account);
              const handle = getQualifiedHandle(item);

              return (
                <div
                  key={key}
                  className={`settings-account-row ${isActive ? 'active' : ''}`}
                >
                  <img
                    src={item.account.avatar}
                    alt={displayName}
                    className="avatar avatar-sm"
                  />
                  <div className="settings-account-info">
                    <div className="settings-account-name">
                      <span>{displayName}</span>
                      {item.isDemo && <span className="brand-badge">DEMO</span>}
                      {isActive && (
                        <span className="settings-account-active-badge">
                          <Check size={12} aria-hidden="true" />
                          Aktiv
                        </span>
                      )}
                    </div>
                    <div className="settings-account-handle">{handle}</div>
                  </div>
                  <div className="settings-account-actions">
                    {!isActive && (
                      <button
                        type="button"
                        className="btn-outline settings-account-switch-btn"
                        onClick={() => onSwitchAccount(key)}
                      >
                        Wechseln
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn settings-account-logout-btn"
                      onClick={() => onLogoutAccount(key)}
                      aria-label={`${handle} abmelden`}
                      title={`${handle} abmelden`}
                    >
                      <LogOut size={17} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="settings-accounts-footer">
            <button
              type="button"
              className="btn-outline"
              onClick={onAddAccount}
            >
              <UserPlus size={16} />
              Account hinzufügen
            </button>
          </div>
        </section>

        <section className="settings-section" aria-labelledby="settings-appearance">
          <h2 id="settings-appearance" className="settings-section-title">
            Darstellung
          </h2>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <Palette size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Farbschema</strong>
              <span>Wähle das Erscheinungsbild von Frondes.</span>
            </div>
            <div className="theme-switcher" role="group" aria-label="Farbschema">
              {THEME_OPTIONS.map(({ mode, label }) => (
                <button
                  key={mode}
                  type="button"
                  className={`theme-chip ${theme === mode ? 'active' : ''}`}
                  aria-pressed={theme === mode}
                  onClick={() => onThemeChange(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="settings-section" aria-labelledby="settings-offline">
          <h2 id="settings-offline" className="settings-section-title">
            Offline
          </h2>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <WifiOff size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Offline-Modus</strong>
              <span>
                Deaktiviert automatische Abrufe. Neue Beiträge und Medien rufst du nur noch
                über die Schaltfläche „Sync“ ab.
              </span>
            </div>
            <label className="offline-toggle">
              <input
                type="checkbox"
                role="switch"
                checked={offlineSettings.enabled}
                onChange={(event) =>
                  onOfflineSettingsChange({
                    ...offlineSettings,
                    enabled: event.target.checked,
                  })
                }
                aria-label="Offline-Modus aktivieren"
              />
              <span className="offline-toggle-track" aria-hidden="true">
                <span />
              </span>
              <span className="offline-toggle-label">
                {offlineSettings.enabled ? 'An' : 'Aus'}
              </span>
            </label>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <label htmlFor="offline-cache-limit">
                <strong>Lokal zwischengespeicherte Beiträge</strong>
              </label>
              <span>
                inklusive Bildern, Videos, Audio, Avataren und Emojis. Beim Sync fallen die
                ältesten Beiträge über diesem Limit aus dem Cache.
              </span>
            </div>
            <div className="offline-limit-control">
              <input
                id="offline-cache-limit"
                type="number"
                min={MIN_CACHED_STATUSES}
                max={MAX_CACHED_STATUSES}
                step={1}
                value={offlineSettings.maxCachedStatuses}
                disabled={!offlineSettings.enabled}
                onChange={(event) =>
                  onOfflineSettingsChange({
                    ...offlineSettings,
                    maxCachedStatuses: event.target.valueAsNumber,
                  })
                }
              />
              <span>Beiträge</span>
            </div>
          </div>
          {offlineSettings.enabled && (
            <div className="offline-settings-status" role="status">
              <strong>
                {cachedStatusCount} Beiträge im Cache · {outboxCount} im Postausgang
              </strong>
              <span>
                Nach der Aktivierung einmal manuell synchronisieren. Der Postausgang wird
                niemals automatisch gesendet und muss vor dem Deaktivieren geleert werden.
              </span>
            </div>
          )}
        </section>

        <section className="settings-section" aria-labelledby="settings-trending">
          <h2 id="settings-trending" className="settings-section-title">
            Trending
          </h2>
          <div className="settings-section-intro">
            <span className="settings-row-icon" aria-hidden="true">
              <TrendingUp size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Trending-Instanzen</strong>
              <span>
                Verwalte bis zu vier öffentliche Mastodon-Instanzen für die gemeinsame
                Trending-Timeline.
              </span>
            </div>
          </div>

          <div className="settings-instance-list">
            {trendInstances.length === 0 ? (
              <p className="settings-muted">Noch keine Instanzen hinzugefügt.</p>
            ) : (
              trendInstances.map((instance) => (
                <div className="settings-instance-row" key={instance}>
                  <span>{getTrendInstanceHost(instance)}</span>
                  <button
                    type="button"
                    className="icon-btn settings-remove-instance"
                    onClick={() =>
                      onTrendInstancesChange(
                        trendInstances.filter((item) => item !== instance),
                      )
                    }
                    aria-label={`${getTrendInstanceHost(instance)} entfernen`}
                    title="Instanz entfernen"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))
            )}
          </div>

          <form className="settings-instance-form" onSubmit={handleAddInstance}>
            <input
              type="text"
              value={instanceInput}
              onChange={(event) => {
                setInstanceInput(event.target.value);
                setInstanceError(null);
              }}
              placeholder="z. B. mastodon.social"
              aria-label="Weitere Mastodon-Instanz"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={limitReached}
            />
            <button
              type="submit"
              className="btn-solid"
              disabled={limitReached || !instanceInput.trim()}
            >
              <Plus size={16} />
              Hinzufügen
            </button>
          </form>
          <div className="settings-instance-help">
            {trendInstances.length}/{MAX_TREND_INSTANCES} Instanzen
            {limitReached ? ' · Limit erreicht' : ''}
          </div>
          {instanceError && (
            <div className="alert-box alert-error settings-instance-error" role="alert">
              {instanceError}
            </div>
          )}
        </section>

        <section className="settings-section" aria-labelledby="settings-app">
          <h2 id="settings-app" className="settings-section-title">
            App & Benachrichtigungen
          </h2>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <Download size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>App installieren</strong>
              <span>
                {isInstalled
                  ? 'Frondes ist als App installiert.'
                  : canInstall
                    ? 'Installiere Frondes für den direkten Zugriff und Offline-Funktionen.'
                    : 'Nutze im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“.'}
              </span>
            </div>
            {isInstalled ? (
              <span className="settings-status">Installiert</span>
            ) : canInstall ? (
              <button
                type="button"
                className="btn-solid"
                disabled={installing}
                onClick={() => void handleInstall()}
              >
                {installing ? <span className="spinner" /> : 'Installieren'}
              </button>
            ) : null}
          </div>

          {offlineSettings.enabled ? (
            <div className="settings-row">
              <span className="settings-row-icon" aria-hidden="true">
                <WifiOff size={20} />
              </span>
              <div className="settings-row-copy">
                <strong>Push-Benachrichtigungen</strong>
                <span>Im Offline-Modus nicht verfügbar.</span>
              </div>
            </div>
          ) : (
            <PushNotificationSettings
              client={client}
              vapidPublicKey={vapidPublicKey}
              scopes={scopes}
              onReauthenticate={onReauthenticate}
            />
          )}
        </section>

        <section className="settings-section" aria-labelledby="settings-licenses">
          <h2 id="settings-licenses" className="settings-section-title">
            Lizenzen &amp; Hinweise
          </h2>
          <a
            className="settings-row settings-link-row"
            href="/THIRD_PARTY_NOTICES.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="settings-row-icon" aria-hidden="true">
              <FileText size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Drittkomponenten &amp; Lizenzen</strong>
              <span>
                Übersicht der Drittkomponenten, Schriftarten und Lizenztexte.
              </span>
            </div>
            <ExternalLink size={16} className="settings-link-icon" aria-hidden="true" />
          </a>
          <a
            className="settings-row settings-link-row"
            href="/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="settings-row-icon" aria-hidden="true">
              <FileText size={20} />
            </span>
            <div className="settings-row-copy">
              <strong>Frondes-Lizenz (MIT)</strong>
              <span>Vollständiger Lizenztext von Frondes.</span>
            </div>
            <ExternalLink size={16} className="settings-link-icon" aria-hidden="true" />
          </a>
        </section>
      </div>
    </section>
  );
}
