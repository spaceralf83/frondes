export function PwaUpdateModal() {
  return (
    <div
      className="pwa-update-modal-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-labelledby="pwa-update-modal-title"
      aria-describedby="pwa-update-modal-desc"
    >
      <div className="pwa-update-modal-card">
        <div className="pwa-update-modal-body">
          <span className="spinner pwa-update-modal-spinner" aria-hidden="true" />
          <div className="pwa-update-modal-text">
            <div id="pwa-update-modal-title" className="pwa-update-modal-title">
              Neue Version - aktualisiere
            </div>
            <div id="pwa-update-modal-desc" className="pwa-update-modal-subtitle">
              Frondes wird kurz neu geladen…
            </div>
          </div>
        </div>
        <div className="pwa-update-modal-progress" aria-hidden="true">
          <div className="pwa-update-modal-progress-bar" />
        </div>
      </div>
    </div>
  );
}
