import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound, Play, Server, X } from 'lucide-react';
import { beginOAuthFlow, exchangeCodeForSession } from '../api/oauth';
import type { AuthSession } from '../types/mastodon';

interface AddAccountModalProps {
  initialInstance?: string;
  title?: string;
  subtitle?: string;
  showDemoOption?: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onStartDemo?: () => void;
  onClose: () => void;
}

const EXAMPLE_INSTANCES = ['mastodon.social', 'chaos.social', 'hessen.social'];

export function AddAccountModal({
  initialInstance = '',
  title = 'Weiteren Account hinzufügen',
  subtitle = 'Melde dich per OAuth2 (PKCE) an einer weiteren Mastodon- oder GoToSocial-Instanz an. Deine bestehenden Accounts bleiben angemeldet.',
  showDemoOption = false,
  onAuthenticated,
  onStartDemo,
  onClose,
}: AddAccountModalProps) {
  const [instanceInput, setInstanceInput] = useState(initialInstance);
  const [useOob, setUseOob] = useState(false);
  const [oobCode, setOobCode] = useState('');
  const [awaitingOobCode, setAwaitingOobCode] = useState(false);
  const [oobAuthorizeUrl, setOobAuthorizeUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleStartOAuth(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { authorizeUrl } = await beginOAuthFlow(instanceInput, { useOob });
      if (useOob) {
        setOobAuthorizeUrl(authorizeUrl);
        setAwaitingOobCode(true);
        window.open(authorizeUrl, '_blank', 'noopener,noreferrer');
      } else {
        window.location.assign(authorizeUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung konnte nicht gestartet werden.');
    } finally {
      setLoading(false);
    }
  }

  async function handleOobSubmit(event: FormEvent) {
    event.preventDefault();
    if (!oobCode.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const session = await exchangeCodeForSession(oobCode.trim());
      onAuthenticated(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code konnte nicht eingelöst werden.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-account-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card add-account-modal">
        <div className="modal-header">
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Schließen"
          >
            <X size={20} />
          </button>
          <span id="add-account-modal-title" className="modal-title">
            {title}
          </span>
          <span style={{ width: 34 }} aria-hidden="true" />
        </div>

        <div className="add-account-modal-body">
          <p className="add-account-modal-subtitle">{subtitle}</p>

          {error && (
            <div className="alert-box alert-error" role="alert" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}

          {!awaitingOobCode ? (
            <form className="login-form" onSubmit={handleStartOAuth}>
              <div>
                <label className="field-label" htmlFor="add-account-instance-input">
                  Server-Domain (GoToSocial / Mastodon)
                </label>
                <input
                  id="add-account-instance-input"
                  type="text"
                  className="text-input"
                  placeholder="z. B. gts.example.org oder mastodon.social"
                  value={instanceInput}
                  onChange={(event) => setInstanceInput(event.target.value)}
                  autoFocus
                  required
                />
              </div>

              <div className="instance-chips" aria-label="Beispiel-Instanzen">
                {EXAMPLE_INSTANCES.map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    className="instance-chip"
                    onClick={() => setInstanceInput(domain)}
                  >
                    {domain}
                  </button>
                ))}
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={useOob}
                  onChange={(event) => setUseOob(event.target.checked)}
                />
                <span>Manueller OAuth2-Code (OOB) statt Redirect-Callback</span>
              </label>

              <button
                type="submit"
                className="login-submit-btn"
                disabled={loading || !instanceInput.trim()}
              >
                {loading ? (
                  <span className="spinner" />
                ) : (
                  <>
                    <Server size={18} />
                    <span>Mit OAuth2 anmelden</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={handleOobSubmit}>
              <div className="alert-box alert-info">
                Bestätige den Zugriff im geöffneten Tab und füge den angezeigten
                Autorisierungscode hier ein.{' '}
                {oobAuthorizeUrl && (
                  <a href={oobAuthorizeUrl} target="_blank" rel="noopener noreferrer">
                    Link erneut öffnen
                  </a>
                )}
              </div>

              <div>
                <label className="field-label" htmlFor="add-account-oob-input">
                  OAuth2 Autorisierungscode
                </label>
                <input
                  id="add-account-oob-input"
                  type="text"
                  className="text-input"
                  placeholder="Code hier einfügen…"
                  value={oobCode}
                  onChange={(event) => setOobCode(event.target.value)}
                  autoFocus
                  required
                />
              </div>

              <button
                type="submit"
                className="login-submit-btn"
                disabled={loading || !oobCode.trim()}
              >
                {loading ? (
                  <span className="spinner" />
                ) : (
                  <>
                    <KeyRound size={18} />
                    <span>Code bestätigen &amp; hinzufügen</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="login-demo-btn"
                onClick={() => {
                  setAwaitingOobCode(false);
                  setOobCode('');
                  setError(null);
                }}
              >
                Zurück zur Server-Auswahl
              </button>
            </form>
          )}

          {showDemoOption && onStartDemo && !awaitingOobCode && (
            <>
              <div className="login-divider">oder</div>
              <button
                type="button"
                className="login-demo-btn"
                onClick={() => {
                  onStartDemo();
                  onClose();
                }}
              >
                <Play size={16} />
                <span>Demo-Account hinzufügen</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
