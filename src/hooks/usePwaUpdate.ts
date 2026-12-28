import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  createPwaUpdateController,
  MANUAL_UPDATE_RELOAD_DELAY_MS,
  type PwaUpdateController,
} from '../utils/pwaUpdate';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const MIN_CHECK_GAP_MS = 60 * 1000; // 60 seconds throttle on focus/visibility

function isUserTypingDraft(): boolean {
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

export function usePwaUpdate() {
  const [updateReady, setUpdateReady] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const controllerRef = useRef<PwaUpdateController | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let lastCheckAt = Date.now();
    let swRegistration: ServiceWorkerRegistration | undefined;

    const controller = createPwaUpdateController({
      hasInitialController: Boolean(navigator.serviceWorker.controller),
      isUserTypingDraft,
      onUpdateReady: () => setUpdateReady(true),
      onUpdating: () => {
        setUpdateReady(false);
        setIsUpdating(true);
      },
      reload: () => window.location.reload(),
    });
    controllerRef.current = controller;

    function triggerUpdateCheck() {
      if (!swRegistration) return;
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastCheckAt < MIN_CHECK_GAP_MS) return;
      lastCheckAt = now;
      void swRegistration.update().catch(() => {});
    }

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      controller.handleControllerChange,
    );

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
      },
    });

    const intervalId = window.setInterval(triggerUpdateCheck, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', triggerUpdateCheck);
    window.addEventListener('online', triggerUpdateCheck);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', triggerUpdateCheck);
      window.removeEventListener('online', triggerUpdateCheck);
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        controller.handleControllerChange,
      );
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
      window.location.reload();
    }, MANUAL_UPDATE_RELOAD_DELAY_MS);
  }, []);

  return { updateReady, isUpdating, applyUpdate };
}
