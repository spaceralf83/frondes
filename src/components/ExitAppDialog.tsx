import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface ExitAppDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function ExitAppDialog({ onCancel, onConfirm }: ExitAppDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab') return;

      const buttons = dialogRef.current?.querySelectorAll('button');
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [onCancel]);

  return createPortal(
    <div className="exit-app-dialog-backdrop">
      <div
        ref={dialogRef}
        className="exit-app-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="exit-app-dialog-title"
        aria-describedby="exit-app-dialog-description"
      >
        <h2 id="exit-app-dialog-title" className="exit-app-dialog-title">
          Frondes verlassen?
        </h2>
        <p id="exit-app-dialog-description" className="exit-app-dialog-description">
          Möchtest du die App wirklich verlassen?
        </p>
        <div className="exit-app-dialog-actions">
          <button ref={cancelRef} type="button" className="btn-outline" onClick={onCancel}>
            Abbrechen
          </button>
          <button type="button" className="btn-solid" onClick={onConfirm}>
            Verlassen
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
