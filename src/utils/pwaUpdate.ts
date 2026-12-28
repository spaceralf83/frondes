export const AUTO_UPDATE_RELOAD_DELAY_MS = 1400;
export const MANUAL_UPDATE_RELOAD_DELAY_MS = 600;

export interface PwaUpdateControllerOptions {
  hasInitialController: boolean;
  isUserTypingDraft: () => boolean;
  onUpdateReady: () => void;
  onUpdating: () => void;
  reload: () => void;
  scheduleTimer?: (callback: () => void, delayMs: number) => number;
  clearTimer?: (id: number) => void;
  autoReloadDelayMs?: number;
  manualReloadDelayMs?: number;
}

export interface PwaUpdateController {
  handleControllerChange: () => void;
  applyUpdate: () => void;
  dispose: () => void;
}

export function createPwaUpdateController(
  options: PwaUpdateControllerOptions,
): PwaUpdateController {
  const {
    isUserTypingDraft,
    onUpdateReady,
    onUpdating,
    reload,
    scheduleTimer = (cb, ms) => window.setTimeout(cb, ms),
    clearTimer = (id) => window.clearTimeout(id),
    autoReloadDelayMs = AUTO_UPDATE_RELOAD_DELAY_MS,
    manualReloadDelayMs = MANUAL_UPDATE_RELOAD_DELAY_MS,
  } = options;

  let hadController = options.hasInitialController;
  let reloading = false;
  let reloadTimerId: number | null = null;

  function scheduleReload(delayMs: number) {
    if (reloading) return;
    reloading = true;
    onUpdating();
    reloadTimerId = scheduleTimer(() => {
      reloadTimerId = null;
      reload();
    }, delayMs);
  }

  return {
    handleControllerChange() {
      // Skip the very first Service Worker install; only reload on actual updates
      if (!hadController) {
        hadController = true;
        return;
      }
      if (reloading) return;

      // Avoid interrupting the user mid-sentence when composing a post/reply
      if (isUserTypingDraft()) {
        onUpdateReady();
        return;
      }

      scheduleReload(autoReloadDelayMs);
    },

    applyUpdate() {
      scheduleReload(manualReloadDelayMs);
    },

    dispose() {
      if (reloadTimerId !== null) {
        clearTimer(reloadTimerId);
        reloadTimerId = null;
      }
    },
  };
}
