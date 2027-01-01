export const AUTO_UPDATE_RELOAD_DELAY_MS = 1400;
export const MANUAL_UPDATE_RELOAD_DELAY_MS = 600;
export const CACHE_BUSTER_PARAM = '_v';
export const VERSION_MANIFEST_PATH = '/version.json';
export const RELOAD_GUARD_STORAGE_KEY = 'frondes:update-reload-guard';
export const RELOAD_GUARD_WINDOW_MS = 60 * 1000;

export interface ReloadGuardStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CacheStorageLike {
  keys(): Promise<string[]>;
  delete(cacheName: string): Promise<boolean>;
}

export interface FetchRemoteBuildIdOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  manifestPath?: string;
}

export function buildCacheBustedUrl(currentHref: string, cacheBuster: string): string {
  const url = new URL(currentHref);
  url.searchParams.set(CACHE_BUSTER_PARAM, cacheBuster);
  return url.toString();
}

export function stripCacheBusterFromUrl(currentHref: string): string | null {
  const url = new URL(currentHref);
  if (!url.searchParams.has(CACHE_BUSTER_PARAM)) return null;
  url.searchParams.delete(CACHE_BUSTER_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function hasRecentReloadAttempt(
  storage: Pick<ReloadGuardStorage, 'getItem'> | null | undefined,
  targetBuildId: string,
  now: number = Date.now(),
): boolean {
  if (!storage || !targetBuildId) return false;
  try {
    const raw = storage.getItem(RELOAD_GUARD_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { buildId?: unknown; at?: unknown };
    return (
      parsed.buildId === targetBuildId &&
      typeof parsed.at === 'number' &&
      now - parsed.at >= 0 &&
      now - parsed.at < RELOAD_GUARD_WINDOW_MS
    );
  } catch {
    return false;
  }
}

export function recordReloadAttempt(
  storage: Pick<ReloadGuardStorage, 'setItem'> | null | undefined,
  targetBuildId: string,
  now: number = Date.now(),
): void {
  if (!storage || !targetBuildId) return;
  try {
    storage.setItem(
      RELOAD_GUARD_STORAGE_KEY,
      JSON.stringify({ buildId: targetBuildId, at: now }),
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function clearReloadAttempt(
  storage: Pick<ReloadGuardStorage, 'getItem' | 'removeItem'> | null | undefined,
  currentBuildId?: string,
): void {
  if (!storage) return;
  try {
    if (currentBuildId) {
      const raw = storage.getItem(RELOAD_GUARD_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { buildId?: unknown };
      if (parsed.buildId !== currentBuildId) return;
    }
    storage.removeItem(RELOAD_GUARD_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export async function fetchRemoteBuildId(
  options: FetchRemoteBuildIdOptions = {},
): Promise<string | null> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') return null;

  const now = options.now ?? Date.now;
  const manifestPath = options.manifestPath ?? VERSION_MANIFEST_PATH;
  const separator = manifestPath.includes('?') ? '&' : '?';
  const url = `${manifestPath}${separator}_cb=${now()}`;

  try {
    const response = await fetchFn(url, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { buildId?: unknown };
    if (typeof payload?.buildId !== 'string') return null;
    const trimmed = payload.buildId.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export async function clearAppShellCaches(
  cacheStorage: CacheStorageLike | null | undefined = globalThis.caches,
): Promise<void> {
  if (!cacheStorage) return;
  try {
    const cacheNames = await cacheStorage.keys();
    const appShellCaches = cacheNames.filter((name) =>
      name.startsWith('workbox-precache'),
    );
    await Promise.all(
      appShellCaches.map((name) => cacheStorage.delete(name).catch(() => false)),
    );
  } catch {
    // Ignore CacheStorage errors (e.g. restricted browsing contexts)
  }
}

export interface PwaUpdateControllerOptions {
  hasInitialController: boolean;
  isUserTypingDraft: () => boolean;
  onUpdateReady: () => void;
  onUpdating: () => void;
  reload: (targetBuildId?: string) => void;
  currentBuildId?: string;
  hasRecentReloadAttempt?: (targetBuildId: string) => boolean;
  scheduleTimer?: (callback: () => void, delayMs: number) => number;
  clearTimer?: (id: number) => void;
  autoReloadDelayMs?: number;
  manualReloadDelayMs?: number;
}

export interface PwaUpdateController {
  handleControllerChange: () => void;
  handleVersionMismatch: (remoteBuildId: string) => void;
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
    currentBuildId = '',
    hasRecentReloadAttempt: checkRecentReload,
    scheduleTimer = (cb, ms) => window.setTimeout(cb, ms),
    clearTimer = (id) => window.clearTimeout(id),
    autoReloadDelayMs = AUTO_UPDATE_RELOAD_DELAY_MS,
    manualReloadDelayMs = MANUAL_UPDATE_RELOAD_DELAY_MS,
  } = options;

  let hadController = options.hasInitialController;
  let reloading = false;
  let reloadTimerId: number | null = null;
  let pendingBuildId: string | undefined;

  function scheduleReload(delayMs: number, targetBuildId?: string) {
    if (reloading) return;
    reloading = true;
    onUpdating();
    reloadTimerId = scheduleTimer(() => {
      reloadTimerId = null;
      reload(targetBuildId);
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

      scheduleReload(autoReloadDelayMs, pendingBuildId);
    },

    handleVersionMismatch(remoteBuildId: string) {
      const normalizedRemote = remoteBuildId.trim();
      if (
        !normalizedRemote ||
        !currentBuildId ||
        currentBuildId === 'dev' ||
        normalizedRemote === currentBuildId
      ) {
        return;
      }
      if (reloading) return;

      pendingBuildId = normalizedRemote;

      // Prevent an infinite auto-reload loop if an upstream proxy still serves stale HTML
      if (checkRecentReload?.(normalizedRemote)) {
        onUpdateReady();
        return;
      }

      if (isUserTypingDraft()) {
        onUpdateReady();
        return;
      }

      scheduleReload(autoReloadDelayMs, normalizedRemote);
    },

    applyUpdate() {
      scheduleReload(manualReloadDelayMs, pendingBuildId);
    },

    dispose() {
      if (reloadTimerId !== null) {
        clearTimer(reloadTimerId);
        reloadTimerId = null;
      }
    },
  };
}
