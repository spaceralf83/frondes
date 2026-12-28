import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  buildCacheBustedUrl,
  clearAppShellCaches,
  clearReloadAttempt,
  createPwaUpdateController,
  fetchRemoteBuildId,
  hasRecentReloadAttempt,
  MANUAL_UPDATE_RELOAD_DELAY_MS,
  recordReloadAttempt,
  stripCacheBusterFromUrl,
  type PwaUpdateController,
} from '../utils/pwaUpdate';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const MIN_CHECK_GAP_MS = 30 * 1000; // 30 seconds throttle on focus/visibility
const CACHE_CLEAR_TIMEOUT_MS = 2000;

const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

function getSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isUserTypingDraft(): boolean {
  if (window.location.pathname === '/oauth/callback') return true;
  const active = document.activeElement;
  if (!active) return false;
  if (active instanceof HTMLTextAreaElement) {
    return active.value.trim().length > 0;
  }
  if (active instanceof HTMLInputElement) {
    return (
      active.type === 'text' &&
      active.value.trim().length > 0 &&
      !active.classList.contains('search-input')
    );
  }
  return false;
}

async function performCacheBustingReload(
  swRegistration: ServiceWorkerRegistration | undefined,
  targetBuildId?: string,
): Promise<void> {
  const storage = getSessionStorage();
  if (targetBuildId) {
    recordReloadAttempt(storage, targetBuildId);
  }

  const cleanupWork = Promise.all([
    swRegistration?.update().catch(() => {}),
    clearAppShellCaches(),
  ]);

  await Promise.race([
    cleanupWork,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, CACHE_CLEAR_TIMEOUT_MS);
    }),
  ]);

  const token = targetBuildId || String(Date.now());
  const bustedUrl = buildCacheBustedUrl(window.location.href, token);
  window.location.replace(bustedUrl);
}

export function usePwaUpdate() {
  const [updateReady, setUpdateReady] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const controllerRef = useRef<PwaUpdateController | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | undefined>(
    undefined,
  );
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const cleanUrl = stripCacheBusterFromUrl(window.location.href);
    if (cleanUrl) {
      window.history.replaceState(window.history.state, '', cleanUrl);
    }

    const storage = getSessionStorage();
    if (CURRENT_BUILD_ID) {
      clearReloadAttempt(storage, CURRENT_BUILD_ID);
    }

    let disposed = false;
    let lastCheckAt = 0;
    const hasServiceWorker = 'serviceWorker' in navigator;

    const controller = createPwaUpdateController({
      hasInitialController: hasServiceWorker
        ? Boolean(navigator.serviceWorker.controller)
        : false,
      currentBuildId: CURRENT_BUILD_ID,
      hasRecentReloadAttempt: (targetBuildId) =>
        hasRecentReloadAttempt(getSessionStorage(), targetBuildId),
      isUserTypingDraft,
      onUpdateReady: () => setUpdateReady(true),
      onUpdating: () => {
        setUpdateReady(false);
        setIsUpdating(true);
      },
      reload: (targetBuildId) => {
        void performCacheBustingReload(swRegistrationRef.current, targetBuildId);
      },
    });
    controllerRef.current = controller;

    async function checkForUpdate(force = false) {
      if (disposed) return;
      if (!force && (document.visibilityState !== 'visible' || !navigator.onLine)) {
        return;
      }
      const now = Date.now();
      if (!force && now - lastCheckAt < MIN_CHECK_GAP_MS) return;
      lastCheckAt = now;

      if (swRegistrationRef.current) {
        void swRegistrationRef.current.update().catch(() => {});
      }

      if (CURRENT_BUILD_ID && CURRENT_BUILD_ID !== 'dev') {
        const remoteBuildId = await fetchRemoteBuildId();
        if (!disposed && remoteBuildId && remoteBuildId !== CURRENT_BUILD_ID) {
          controller.handleVersionMismatch(remoteBuildId);
        }
      }
    }

    const handleVisibilityOrFocus = () => {
      void checkForUpdate(false);
    };

    const handleOnline = () => {
      void checkForUpdate(true);
    };

    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      controller.applyUpdate();
    };

    if (hasServiceWorker) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        controller.handleControllerChange,
      );

      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          swRegistrationRef.current = registration;
          void registration?.update().catch(() => {});
        },
      });
    }

    // Immediate startup check so stale caches are caught right away
    void checkForUpdate(true);

    const intervalId = window.setInterval(() => {
      void checkForUpdate(false);
    }, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('vite:preloadError', handlePreloadError);
      if (hasServiceWorker) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          controller.handleControllerChange,
        );
      }
      controller.dispose();
      controllerRef.current = null;
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.applyUpdate();
      return;
    }
    if (fallbackTimerRef.current !== null) return;
    setUpdateReady(false);
    setIsUpdating(true);
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      void performCacheBustingReload(swRegistrationRef.current);
    }, MANUAL_UPDATE_RELOAD_DELAY_MS);
  }, []);

  return { updateReady, isUpdating, applyUpdate };
}
