import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  CalendarClock,
  Feather,
  Home,
  Search,
  Settings,
  TrendingUp,
  User,
} from 'lucide-react';
import { usePwaInstall } from './hooks/usePwaInstall';
import { usePwaUpdate } from './hooks/usePwaUpdate';
import { useTrending } from './hooks/useTrending';
import { MastodonApiError, MastodonClient, type FediverseClient } from './api/client';
import { createDemoSession, DemoClient } from './api/mockClient';
import {
  clearPendingOAuthState,
  exchangeCodeForSession,
  getPendingOAuthState,
  isValidOAuthCallbackState,
  revokeSession,
  saveSession,
} from './api/oauth';
import {
  AccountSwitcherModal,
  DesktopAccountSwitcher,
  MobileAccountButton,
} from './components/AccountSwitcher';
import { AddAccountModal } from './components/AddAccountModal';
import { BookmarksView } from './components/BookmarksView';
import { BrandLogo } from './components/BrandLogo';
import { ComposeModal } from './components/ComposeModal';
import type { ComposerSubmitMeta } from './components/Composer';
import { ExitAppDialog } from './components/ExitAppDialog';
import { FollowListView } from './components/FollowListView';
import { HomeView } from './components/HomeView';
import { LoginView } from './components/LoginView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { PwaUpdateModal } from './components/PwaUpdateModal';
import { RightSidebar } from './components/RightSidebar';
import { ScheduledStatusesView } from './components/ScheduledStatusesView';
import { SearchView } from './components/SearchView';
import { isThemeMode, SettingsView, type ThemeMode } from './components/SettingsView';
import { ThreadView } from './components/ThreadView';
import { TrendingView } from './components/TrendingView';
import type {
  Account,
  AuthSession,
  CreateStatusPayload,
  CreateStatusResult,
  InstanceInfo,
  Notification,
  Relationship,
  ScheduledStatus,
  Status,
  UpdateProfilePayload,
} from './types/mastodon';
import { fetchMediaAsFile, hasScheduledContentChanges } from './utils/editStatus';
import {
  createAccountRequestGuard,
  getOrCreateSingleFlight,
  isAbortError,
  type SingleFlight,
} from './utils/asyncGuards';
import { removeAccountStatuses } from './utils/accountActions';
import {
  collectCachedMediaUrls,
  createOutboxItem,
  loadOfflineSettings,
  mergeAndTrimStatuses,
  normalizeMaxCachedStatuses,
  removeOfflineSettings,
  saveOfflineSettings,
  sortOutboxItems,
  type CachedTimeline,
  type OfflineSettings,
  type OutboxItem,
  type OutboxMedia,
} from './utils/offline';
import {
  addOutboxItem,
  cacheMedia,
  deleteOfflineAccountData,
  deleteOutboxItem,
  getCachedTimeline,
  getLocalizedCachedTimeline,
  getOutboxItems,
  pruneMedia,
  revokeLocalizedTimeline,
  saveCachedTimeline,
} from './utils/offlineDb';
import {
  checkInternetConnection,
  fetchLatestStatuses,
  publishOutboxItem,
} from './utils/offlineSync';
import { extractHashtagsFromStatuses } from './utils/hashtags';
import { extractKnownAccounts } from './utils/mentions';
import {
  createNavigationHistoryState,
  isSameRoute,
  isSentinelPop,
  readNavigationHistoryState,
  restoreRouteStack,
  type NavigationHistoryState,
  type Route,
} from './utils/navigation';
import {
  formatScheduledDateTime,
  isScheduledStatus,
  sortScheduledStatuses,
} from './utils/scheduledStatuses';
import {
  getActiveSession,
  getQualifiedHandle,
  getSessionHost,
  getSessionKey,
  loadSessionStore,
  removeSessionFromStore,
  saveSessionStore,
  switchSessionInStore,
  type SessionStore,
  updateSessionAccountInStore,
} from './utils/sessions';
import {
  loadTrendInstances,
  saveTrendInstances,
} from './utils/trendInstances';
import {
  countUnreadNotifications,
  getNotificationReadKey,
  loadLastReadNotificationId,
  saveLastReadNotificationId,
} from './utils/notifications';

interface ScrollPosition {
  windowY: number;
  centerTop: number;
}

function getInitialRoute(): Route {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  return view === 'notifications' ||
    view === 'trending' ||
    view === 'settings' ||
    view === 'scheduled'
    ? { view }
    : { view: 'home' };
}

function getInitialRouteStack(): Route[] {
  const params = new URLSearchParams(window.location.search);
  const queryRoute = getInitialRoute();
  const existing = params.has('view')
    ? null
    : readNavigationHistoryState(window.history.state);
  const initialRoute = existing?.route ?? queryRoute;
  if (existing) {
    return Array.from({ length: existing.routeIndex + 1 }, (_, index) =>
      index === existing.routeIndex ? initialRoute : { view: 'home' },
    );
  }
  return initialRoute.view === 'home'
    ? [initialRoute]
    : [{ view: 'home' }, initialRoute];
}

function getViewLessUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('view');
  return `${url.pathname}${url.search}${url.hash}`;
}

const THEME_STORAGE_KEY = 'frondes_theme_v1';

function patchStatusInList(
  list: Status[],
  targetId: string,
  updater: (s: Status) => Status,
): Status[] {
  return list.map((item) => {
    if (item.id === targetId) {
      return updater(item);
    }
    if (item.reblog && item.reblog.id === targetId) {
      return { ...item, reblog: updater(item.reblog) };
    }
    return item;
  });
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(saved) ? saved : 'solarpunk';
  });

  const [sessionStore, setSessionStore] = useState<SessionStore>(() => loadSessionStore());
  const session = useMemo(() => getActiveSession(sessionStore), [sessionStore]);
  const activeSessionKey = session ? getSessionKey(session) : null;
  const [offlineSettingsState, setOfflineSettingsState] = useState<{
    sessionKey: string | null;
    settings: OfflineSettings;
  }>(() => ({
    sessionKey: activeSessionKey,
    settings: loadOfflineSettings(activeSessionKey),
  }));
  const offlineSettings =
    offlineSettingsState.sessionKey === activeSessionKey
      ? offlineSettingsState.settings
      : loadOfflineSettings(activeSessionKey);
  const offlineSettingsRef = useRef(offlineSettings);
  useEffect(() => {
    offlineSettingsRef.current = offlineSettings;
  }, [offlineSettings]);
  const activeSessionKeyRef = useRef<string | null>(activeSessionKey);
  activeSessionKeyRef.current = activeSessionKey;
  const accountEpochRef = useRef(0);
  const accountAbortRef = useRef<AbortController | null>(null);
  const homeRequestIdRef = useRef(0);
  const notificationsRequestIdRef = useRef(0);
  const scheduledRequestIdRef = useRef(0);
  const bookmarksRequestIdRef = useRef(0);
  const offlineLoadIdRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const offlineObjectUrlsRef = useRef<Set<string>>(new Set());
  const oauthExchangeRef = useRef<SingleFlight<AuthSession> | null>(null);
  const getAccountRequestGuard = useCallback((key: string) => {
    const epoch = accountEpochRef.current;
    return createAccountRequestGuard(
      key,
      epoch,
      () => activeSessionKeyRef.current,
      () => accountEpochRef.current,
    );
  }, []);
  const notificationReadKey = getNotificationReadKey(session);
  const [isExchangingCallback, setIsExchangingCallback] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [addAccountModal, setAddAccountModal] = useState<{
    initialInstance?: string;
    title?: string;
    subtitle?: string;
  } | null>(null);
  const [mobileAccountSwitcherOpen, setMobileAccountSwitcherOpen] = useState(false);

  const [routeStack, setRouteStack] = useState<Route[]>(getInitialRouteStack);
  const currentRoute = routeStack[routeStack.length - 1];
  const routeStackRef = useRef(routeStack);
  const historyStateRef = useRef<NavigationHistoryState | null>(null);
  const historyIndexRef = useRef(0);
  const historyInitializedRef = useRef(false);
  const allowExitRef = useRef(false);
  const [showExitConfirmation, setShowExitConfirmation] = useState(false);
  const centerColumnRef = useRef<HTMLElement | null>(null);
  const scrollPositionsRef = useRef(new WeakMap<Route, ScrollPosition>());
  const pendingScrollRef = useRef<ScrollPosition | 'top' | null>(null);

  const [instanceInfo, setInstanceInfo] = useState<InstanceInfo | null>(null);
  const [trendInstances, setTrendInstances] = useState<string[]>(loadTrendInstances);
  const handleTrendInstancesChange = useCallback((instances: string[]) => {
    setTrendInstances(instances);
    saveTrendInstances(instances);
  }, []);

  // Home timeline state
  const [homeStatuses, setHomeStatuses] = useState<Status[]>([]);
  const [pendingHomeStatuses, setPendingHomeStatuses] = useState<Status[]>([]);
  const [homeNextMaxId, setHomeNextMaxId] = useState<string | null>(null);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeLoadingMore, setHomeLoadingMore] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const unreadNotifCount = useMemo(() => {
    if (currentRoute.view === 'notifications') return 0;
    return countUnreadNotifications(
      notifications,
      loadLastReadNotificationId(notificationReadKey),
    );
  }, [currentRoute.view, notifications, notificationReadKey]);
  const [notifNextMaxId, setNotifNextMaxId] = useState<string | null>(null);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifLoadingMore, setNotifLoadingMore] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  // Bookmarks state
  const [bookmarks, setBookmarks] = useState<Status[]>([]);
  const [bookmarksNextMaxId, setBookmarksNextMaxId] = useState<string | null>(null);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);
  const [bookmarksLoadingMore, setBookmarksLoadingMore] = useState(false);
  const [bookmarksError, setBookmarksError] = useState<string | null>(null);

  // Scheduled statuses state
  const [scheduledStatuses, setScheduledStatuses] = useState<ScheduledStatus[]>([]);
  const [scheduledNextMaxId, setScheduledNextMaxId] = useState<string | null>(null);
  const [scheduledLoading, setScheduledLoading] = useState(false);
  const [scheduledLoadingMore, setScheduledLoadingMore] = useState(false);
  const [scheduledError, setScheduledError] = useState<string | null>(null);

  // Relationship cache by account ID
  const [relationships, setRelationships] = useState<Record<string, Relationship>>({});

  // Compose / Reply / Edit modal
  const [composeModalOpen, setComposeModalOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState<Status | null>(null);
  const [editTarget, setEditTarget] = useState<Status | null>(null);
  const [editScheduledTarget, setEditScheduledTarget] = useState<ScheduledStatus | null>(null);
  const [lastEditedStatus, setLastEditedStatus] = useState<Status | null>(null);

  // Keep refs in sync for gentle background polling without recreating intervals
  const latestHomeIdRef = useRef<string | undefined>(undefined);
  const latestNotifIdRef = useRef<string | undefined>(undefined);
  const lastPollAtRef = useRef<number>(0);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2800);
  }, []);

  const updateRouteStack = useCallback(
    (update: Route[] | ((current: Route[]) => Route[])) => {
      const next = typeof update === 'function' ? update(routeStackRef.current) : update;
      routeStackRef.current = next;
      setRouteStack(next);
      const currentState = historyStateRef.current;
      const currentRoute = next[next.length - 1];
      if (currentState && currentRoute) {
        const nextState = { ...currentState, route: currentRoute };
        window.history.replaceState(nextState, document.title, window.location.href);
        historyStateRef.current = nextState;
      }
    },
    [],
  );

  const scrollToPosition = useCallback((position: ScrollPosition) => {
    window.scrollTo({ top: position.windowY });
    centerColumnRef.current?.scrollTo({ top: position.centerTop });
  }, []);

  useLayoutEffect(() => {
    const pendingScroll = pendingScrollRef.current;
    if (!pendingScroll) return;
    pendingScrollRef.current = null;
    scrollToPosition(
      pendingScroll === 'top' ? { windowY: 0, centerTop: 0 } : pendingScroll,
    );
  }, [currentRoute, scrollToPosition]);

  const pushSentinel = useCallback(
    (route: Route, routeIndex: number, historyIndex: number) => {
      const state = createNavigationHistoryState(route, routeIndex, historyIndex, true);
      window.history.pushState(state, document.title, window.location.href);
      historyStateRef.current = state;
      historyIndexRef.current = historyIndex;
    },
    [],
  );

  const resetNavigationToHome = useCallback(() => {
    const home: Route = { view: 'home' };
    const baseIndex = historyIndexRef.current + 1;
    const baseState = createNavigationHistoryState(home, 0, baseIndex, false);
    window.history.pushState(baseState, document.title, window.location.href);
    historyStateRef.current = baseState;
    historyIndexRef.current = baseIndex;
    pendingScrollRef.current = 'top';
    setShowExitConfirmation(false);
    updateRouteStack([home]);
    pushSentinel(home, 0, baseIndex + 1);
  }, [pushSentinel, updateRouteStack]);

  const pushRoute = useCallback(
    (next: Route) => {
      const currentStack = routeStackRef.current;
      const current = currentStack[currentStack.length - 1];
      if (isSameRoute(current, next)) {
        scrollToPosition({ windowY: 0, centerTop: 0 });
        return;
      }

      scrollPositionsRef.current.set(current, {
        windowY: window.scrollY,
        centerTop: centerColumnRef.current?.scrollTop ?? 0,
      });
      const currentState = historyStateRef.current;
      const routeIndex = (currentState?.routeIndex ?? currentStack.length - 1) + 1;
      const baseIndex = historyIndexRef.current + 1;
      const baseState = createNavigationHistoryState(next, routeIndex, baseIndex, false);
      window.history.pushState(baseState, document.title, window.location.href);
      historyStateRef.current = baseState;
      historyIndexRef.current = baseIndex;
      pendingScrollRef.current =
        current.view === 'thread' && next.view === 'thread' ? null : 'top';
      setShowExitConfirmation(false);
      updateRouteStack([...currentStack, next]);
      if (next.view === 'home') {
        pushSentinel(next, routeIndex, baseIndex + 1);
      }
    },
    [pushSentinel, scrollToPosition, updateRouteStack],
  );

  const navigateRoot = pushRoute;

  const goBack = useCallback(() => {
    if (historyStateRef.current) {
      window.history.back();
      return;
    }

    const currentStack = routeStackRef.current;
    const current = currentStack[currentStack.length - 1];
    const previous = currentStack.length > 1 ? currentStack[currentStack.length - 2] : null;
    if (!previous) {
      if (current.view === 'home') {
        setShowExitConfirmation(true);
      } else {
        resetNavigationToHome();
      }
      return;
    }
    pendingScrollRef.current =
      current.view === 'thread' && previous.view === 'thread'
        ? null
        : scrollPositionsRef.current.get(previous) ?? 'top';
    updateRouteStack(currentStack.slice(0, -1));
  }, [resetNavigationToHome, updateRouteStack]);

  const cancelExitConfirmation = useCallback(() => {
    setShowExitConfirmation(false);
  }, []);

  const confirmExitConfirmation = useCallback(() => {
    setShowExitConfirmation(false);
    allowExitRef.current = true;
    window.history.go(-(historyIndexRef.current + 1));
    window.close();
    window.setTimeout(() => {
      if (!allowExitRef.current) return;
      allowExitRef.current = false;
      setShowExitConfirmation(true);
    }, 500);
  }, []);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const target = readNavigationHistoryState(event.state);
      if (allowExitRef.current) {
        allowExitRef.current = false;
        if (target) {
          const home: Route = { view: 'home' };
          const baseState = createNavigationHistoryState(
            home,
            0,
            target.historyIndex,
            false,
          );
          window.history.replaceState(baseState, document.title, getViewLessUrl());
          historyStateRef.current = baseState;
          historyIndexRef.current = target.historyIndex;
          pendingScrollRef.current = 'top';
          updateRouteStack([home]);
          pushSentinel(home, 0, target.historyIndex + 1);
          window.close();
        }
        return;
      }
      if (!target) return;

      const currentState = historyStateRef.current;
      const currentStack = routeStackRef.current;
      const current = currentStack[currentStack.length - 1];
      if (currentState && isSentinelPop(currentState, target)) {
        if (current.view === 'home') {
          setShowExitConfirmation(true);
          pushSentinel(current, currentState.routeIndex, target.historyIndex + 1);
        } else {
          const home: Route = { view: 'home' };
          const baseState = createNavigationHistoryState(
            home,
            0,
            target.historyIndex,
            false,
          );
          window.history.replaceState(baseState, document.title, getViewLessUrl());
          historyStateRef.current = baseState;
          historyIndexRef.current = target.historyIndex;
          pendingScrollRef.current = 'top';
          setShowExitConfirmation(false);
          updateRouteStack([home]);
          pushSentinel(home, 0, target.historyIndex + 1);
        }
        return;
      }

      scrollPositionsRef.current.set(current, {
        windowY: window.scrollY,
        centerTop: centerColumnRef.current?.scrollTop ?? 0,
      });
      const nextStack = restoreRouteStack(currentStack, target.route, target.routeIndex);
      const nextRoute = nextStack[nextStack.length - 1];
      pendingScrollRef.current =
        current.view === 'thread' && nextRoute.view === 'thread'
          ? null
          : scrollPositionsRef.current.get(nextRoute) ?? 'top';
      historyStateRef.current = target;
      historyIndexRef.current = target.historyIndex;
      setShowExitConfirmation(false);
      updateRouteStack(nextStack);
      if (!target.sentinel && (nextRoute.view === 'home' || target.routeIndex === 0)) {
        pushSentinel(nextRoute, target.routeIndex, target.historyIndex + 1);
      }
    }

    window.addEventListener('popstate', handlePopState);
    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      const existing = readNavigationHistoryState(window.history.state);
      const currentStack = routeStackRef.current;
      const current = currentStack[currentStack.length - 1];
      const routeIndex = existing?.routeIndex ?? currentStack.length - 1;
      const baseState = createNavigationHistoryState(
        current,
        routeIndex,
        existing?.historyIndex ?? 0,
        existing?.sentinel ?? false,
      );
      window.history.replaceState(baseState, document.title, getViewLessUrl());
      historyStateRef.current = baseState;
      historyIndexRef.current = baseState.historyIndex;
      if (
        !existing ||
        (!baseState.sentinel && (current.view === 'home' || routeIndex === 0))
      ) {
        pushSentinel(current, routeIndex, baseState.historyIndex + 1);
      }
    }

    return () => window.removeEventListener('popstate', handlePopState);
  }, [pushSentinel, updateRouteStack]);

  const replaceOfflineObjectUrls = useCallback((urls: string[]) => {
    for (const url of offlineObjectUrlsRef.current) URL.revokeObjectURL(url);
    offlineObjectUrlsRef.current = new Set(urls);
  }, []);

  useEffect(() => {
    return () => replaceOfflineObjectUrls([]);
  }, [replaceOfflineObjectUrls]);

  const resetAccountViewState = useCallback(() => {
    accountEpochRef.current += 1;
    accountAbortRef.current?.abort();
    accountAbortRef.current = null;
    setHomeStatuses([]);
    setPendingHomeStatuses([]);
    setHomeNextMaxId(null);
    setHomeLoading(false);
    setHomeLoadingMore(false);
    setHomeError(null);
    setOutboxItems([]);
    setLastSyncedAt(null);
    setSyncing(false);
    offlineLoadIdRef.current += 1;
    replaceOfflineObjectUrls([]);
    setNotifications([]);
    setNotifNextMaxId(null);
    setNotifLoading(false);
    setNotifLoadingMore(false);
    setNotifError(null);
    setBookmarks([]);
    setBookmarksNextMaxId(null);
    setBookmarksLoading(false);
    setBookmarksLoadingMore(false);
    setBookmarksError(null);
    setScheduledStatuses([]);
    setScheduledNextMaxId(null);
    setScheduledLoading(false);
    setScheduledLoadingMore(false);
    setScheduledError(null);
    setRelationships({});
    setInstanceInfo(null);
    setComposeModalOpen(false);
    setReplyTarget(null);
    setEditTarget(null);
    setEditScheduledTarget(null);
    setLastEditedStatus(null);
    latestHomeIdRef.current = undefined;
    latestNotifIdRef.current = undefined;
    lastPollAtRef.current = 0;
    resetNavigationToHome();
  }, [replaceOfflineObjectUrls, resetNavigationToHome]);

  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const { updateReady, isUpdating, applyUpdate } = usePwaUpdate();
  const {
    trends: trendingTopics,
    errors: trendingErrors,
    loading: trendingLoading,
    fetchedAt: trendingFetchedAt,
    refresh: refreshTrending,
  } = useTrending(trendInstances, Boolean(session) && !offlineSettings.enabled);

  // Apply theme to <html> and sync PWA theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const color = theme === 'solarpunk' ? '#f3f0e6' : '#0e1713';
      metaTheme.setAttribute('content', color);
    }
  }, [theme]);

  // Handle OAuth2 redirect callback (?code=...&state=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const returnedState = params.get('state');
    const errorParam = params.get('error');
    const errorDesc = params.get('error_description');

    if (errorParam) {
      const pending = getPendingOAuthState();
      // Only trust error redirects that belong to our own pending login. A crafted
      // ?error=… link must neither abort a running login nor show attacker-chosen text.
      if (pending && isValidOAuthCallbackState(pending, { state: returnedState })) {
        clearPendingOAuthState();
        const message = errorDesc || `OAuth2 Fehler: ${errorParam}`;
        setAuthError(message);
        if (activeSessionKeyRef.current) {
          showToast(message);
        }
      }
      window.history.replaceState(window.history.state, document.title, '/');
      return;
    }

    if (!code) return;

    let cancelled = false;
    setIsExchangingCallback(true);
    setAuthError(null);
    const hadExistingSession = Boolean(activeSessionKeyRef.current);
    const exchange = getOrCreateSingleFlight(
      oauthExchangeRef.current,
      `${code}|${returnedState ?? ''}`,
      () => exchangeCodeForSession(code, { state: returnedState }),
    );
    oauthExchangeRef.current = exchange;
    void exchange.promise.then(
      () => {
        if (oauthExchangeRef.current === exchange) oauthExchangeRef.current = null;
      },
      () => {
        if (oauthExchangeRef.current === exchange) oauthExchangeRef.current = null;
      },
    );

    exchange.promise
      .then((newSession) => {
        if (cancelled) return;
        const nextStore = loadSessionStore();
        setSessionStore(nextStore);
        resetAccountViewState();
        if (hadExistingSession) {
          showToast(`Angemeldet als ${getQualifiedHandle(newSession)}`);
        }
        window.history.replaceState(window.history.state, document.title, '/');
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'OAuth2 Anmeldung fehlgeschlagen.';
        setAuthError(message);
        if (hadExistingSession) {
          showToast(message);
        }
        window.history.replaceState(window.history.state, document.title, '/');
      })
      .finally(() => {
        if (!cancelled) setIsExchangingCallback(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resetAccountViewState, showToast]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('view')) return;
    url.searchParams.delete('view');
    window.history.replaceState(
      window.history.state,
      document.title,
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  const sessionInstanceUrl = session?.instanceUrl;
  const sessionAccessToken = session?.accessToken;
  const sessionIsDemo = session?.isDemo;

  const client: FediverseClient | null = useMemo(() => {
    if (!activeSessionKey || !sessionInstanceUrl || !sessionAccessToken) return null;
    return sessionIsDemo
      ? new DemoClient()
      : new MastodonClient({
          instanceUrl: sessionInstanceUrl,
          accessToken: sessionAccessToken,
        });
  }, [activeSessionKey, sessionInstanceUrl, sessionAccessToken, sessionIsDemo]);

  const handleSelectHashtag = useCallback(
    (hashtag: string, posterInstanceUrl?: string) => {
      const cleaned = hashtag.trim().replace(/^#+/, '');
      if (!cleaned) return;
      pushRoute({
        view: 'search',
        query: `#${cleaned}`,
        hashtagContext: {
          name: cleaned,
          posterInstanceUrl,
        },
      });
    },
    [pushRoute],
  );

  // Data loaders
  const loadHomeTimeline = useCallback(
    async (signal?: AbortSignal) => {
      if (!client || !activeSessionKey || offlineSettingsRef.current.enabled) return;
      const requestId = ++homeRequestIdRef.current;
      const isCurrentAccount = getAccountRequestGuard(activeSessionKey);
      const requestSignal = signal ?? accountAbortRef.current?.signal;
      const isCurrent = () => requestId === homeRequestIdRef.current && isCurrentAccount();
      if (!isCurrent() || requestSignal?.aborted) return;
      setHomeLoading(true);
      setHomeError(null);
      try {
        const page = await client.getHomeTimeline(
          undefined,
          undefined,
          undefined,
          requestSignal,
        );
        if (!isCurrent()) return;
        replaceOfflineObjectUrls([]);
        setHomeStatuses(page.items);
        setPendingHomeStatuses([]);
        setHomeNextMaxId(page.nextMaxId);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        setHomeError(
          err instanceof Error ? err.message : 'Home-Timeline konnte nicht geladen werden.',
        );
      } finally {
        if (isCurrent()) setHomeLoading(false);
      }
    },
    [client, activeSessionKey, getAccountRequestGuard, replaceOfflineObjectUrls],
  );

  const handleShowNewPosts = useCallback(() => {
    setPendingHomeStatuses((pending) => {
      if (pending.length === 0) return pending;
      setHomeStatuses((prev) => {
        const existing = new Set(prev.map((s) => s.id));
        const unique = pending.filter((s) => !existing.has(s.id));
        return [...unique, ...prev];
      });
      return [];
    });
  }, []);

  const loadMoreHome = useCallback(async () => {
    if (
      !client ||
      !activeSessionKey ||
      !homeNextMaxId ||
      homeLoadingMore ||
      offlineSettingsRef.current.enabled
    ) {
      return;
    }
    const isCurrent = getAccountRequestGuard(activeSessionKey);
    const requestSignal = accountAbortRef.current?.signal;
    if (!isCurrent() || requestSignal?.aborted) return;
    setHomeLoadingMore(true);
    try {
      const page = await client.getHomeTimeline(
        homeNextMaxId,
        undefined,
        undefined,
        requestSignal,
      );
      if (!isCurrent()) return;
      setHomeStatuses((prev) => {
        const existing = new Set(prev.map((s) => s.id));
        const unique = page.items.filter((s) => !existing.has(s.id));
        return [...prev, ...unique];
      });
      setHomeNextMaxId(page.nextMaxId);
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      setHomeError(err instanceof Error ? err.message : 'Weitere Beiträge konnten nicht geladen werden.');
    } finally {
      if (isCurrent()) setHomeLoadingMore(false);
    }
  }, [client, activeSessionKey, homeNextMaxId, homeLoadingMore, getAccountRequestGuard]);

  const loadNotifications = useCallback(
    async (signal?: AbortSignal) => {
      if (!client || !activeSessionKey || offlineSettingsRef.current.enabled) return;
      const requestId = ++notificationsRequestIdRef.current;
      const isCurrentAccount = getAccountRequestGuard(activeSessionKey);
      const requestSignal = signal ?? accountAbortRef.current?.signal;
      const isCurrent = () =>
        requestId === notificationsRequestIdRef.current && isCurrentAccount();
      if (!isCurrent() || requestSignal?.aborted) return;
      setNotifLoading(true);
      setNotifError(null);
      try {
        const page = await client.getNotifications(
          undefined,
          undefined,
          undefined,
          undefined,
          requestSignal,
        );
        if (!isCurrent()) return;
        setNotifications(page.items);
        setNotifNextMaxId(page.nextMaxId);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        setNotifError(
          err instanceof Error ? err.message : 'Mitteilungen konnten nicht geladen werden.',
        );
      } finally {
        if (isCurrent()) setNotifLoading(false);
      }
    },
    [client, activeSessionKey, getAccountRequestGuard],
  );

  const loadMoreNotifications = useCallback(async () => {
    if (!client || !activeSessionKey || !notifNextMaxId || notifLoadingMore) return;
    const isCurrent = getAccountRequestGuard(activeSessionKey);
    const requestSignal = accountAbortRef.current?.signal;
    if (!isCurrent() || requestSignal?.aborted) return;
    setNotifLoadingMore(true);
    try {
      const page = await client.getNotifications(
        notifNextMaxId,
        undefined,
        undefined,
        undefined,
        requestSignal,
      );
      if (!isCurrent()) return;
      setNotifications((prev) => {
        const existing = new Set(prev.map((n) => n.id));
        const unique = page.items.filter((n) => !existing.has(n.id));
        return [...prev, ...unique];
      });
      setNotifNextMaxId(page.nextMaxId);
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      setNotifError(
        err instanceof Error ? err.message : 'Weitere Mitteilungen konnten nicht geladen werden.',
      );
    } finally {
      if (isCurrent()) setNotifLoadingMore(false);
    }
  }, [client, activeSessionKey, notifNextMaxId, notifLoadingMore, getAccountRequestGuard]);

  const loadScheduledStatuses = useCallback(
    async (options?: { silentUnsupported?: boolean }, signal?: AbortSignal) => {
      if (!client || !activeSessionKey || offlineSettingsRef.current.enabled) return;
      const requestId = ++scheduledRequestIdRef.current;
      const isCurrentAccount = getAccountRequestGuard(activeSessionKey);
      const requestSignal = signal ?? accountAbortRef.current?.signal;
      const isCurrent = () => requestId === scheduledRequestIdRef.current && isCurrentAccount();
      if (!isCurrent() || requestSignal?.aborted) return;
      setScheduledLoading(true);
      setScheduledError(null);
      try {
        const page = await client.getScheduledStatuses(undefined, 20, requestSignal);
        if (!isCurrent()) return;
        setScheduledStatuses(sortScheduledStatuses(page.items));
        setScheduledNextMaxId(page.nextMaxId);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        if (err instanceof MastodonApiError && (err.status === 404 || err.status === 501)) {
          setScheduledStatuses([]);
          setScheduledNextMaxId(null);
          if (!options?.silentUnsupported) {
            setScheduledError(
              'Deine Instanz unterstützt keine zeitgesteuerten Beiträge.',
            );
          }
        } else if (!options?.silentUnsupported) {
          setScheduledError(
            err instanceof Error
              ? err.message
              : 'Geplante Beiträge konnten nicht geladen werden.',
          );
        }
      } finally {
        if (isCurrent()) setScheduledLoading(false);
      }
    },
    [client, activeSessionKey, getAccountRequestGuard],
  );

  const loadMoreScheduledStatuses = useCallback(async () => {
    if (!client || !activeSessionKey || !scheduledNextMaxId || scheduledLoadingMore) return;
    const isCurrent = getAccountRequestGuard(activeSessionKey);
    const requestSignal = accountAbortRef.current?.signal;
    if (!isCurrent() || requestSignal?.aborted) return;
    setScheduledLoadingMore(true);
    try {
      const page = await client.getScheduledStatuses(scheduledNextMaxId, 20, requestSignal);
      if (!isCurrent()) return;
      setScheduledStatuses((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const fresh = page.items.filter((s) => !seen.has(s.id));
        return sortScheduledStatuses([...prev, ...fresh]);
      });
      setScheduledNextMaxId(page.nextMaxId);
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      showToast(err instanceof Error ? err.message : 'Fehler beim Nachladen');
    } finally {
      if (isCurrent()) setScheduledLoadingMore(false);
    }
  }, [client, activeSessionKey, scheduledNextMaxId, scheduledLoadingMore, showToast, getAccountRequestGuard]);

  const loadOfflineData = useCallback(
    async (signal?: AbortSignal) => {
      if (!activeSessionKey) return;
      const targetKey = activeSessionKey;
      const requestId = ++offlineLoadIdRef.current;
      const isCurrentAccount = getAccountRequestGuard(targetKey);
      const isCurrent = () =>
        requestId === offlineLoadIdRef.current && isCurrentAccount() && !signal?.aborted;
      try {
        const cached = await getCachedTimeline(targetKey);
        if (!isCurrent()) return;
        setHomeLoading(true);
        setHomeError(null);
        setScheduledError(null);
        const statuses = mergeAndTrimStatuses(
          [cached?.statuses || []],
          offlineSettings.maxCachedStatuses,
        );
        if (cached && statuses.length !== cached.statuses.length) {
          const trimmed: CachedTimeline = { ...cached, statuses };
          await saveCachedTimeline(trimmed);
          await pruneMedia(targetKey, collectCachedMediaUrls(trimmed));
        }
        const [localized, outbox] = await Promise.all([
          getLocalizedCachedTimeline(targetKey),
          getOutboxItems(targetKey),
        ]);
        if (!isCurrent()) {
          revokeLocalizedTimeline(localized);
          return;
        }
        replaceOfflineObjectUrls(localized?.objectUrls || []);
        setHomeStatuses(localized?.statuses || []);
        setPendingHomeStatuses([]);
        setHomeNextMaxId(null);
        setScheduledStatuses(sortScheduledStatuses(localized?.scheduledStatuses || []));
        setScheduledNextMaxId(null);
        setScheduledLoading(false);
        setScheduledLoadingMore(false);
        setOutboxItems(outbox);
        setLastSyncedAt(localized?.updatedAt || null);
      } catch (err) {
        if (!isCurrent()) return;
        setHomeError(
          err instanceof Error
            ? err.message
            : 'Offline-Daten konnten nicht geladen werden.',
        );
      } finally {
        if (isCurrent()) setHomeLoading(false);
      }
    },
    [
      activeSessionKey,
      getAccountRequestGuard,
      offlineSettings.maxCachedStatuses,
      replaceOfflineObjectUrls,
    ],
  );

  const handleOfflineSettingsChange = useCallback(
    (next: OfflineSettings) => {
      if (!activeSessionKey) return;
      if (offlineSettingsRef.current.enabled && !next.enabled && outboxItems.length > 0) {
        showToast('Synchronisiere oder lösche zuerst die Beiträge im Postausgang.');
        return;
      }
      const settings: OfflineSettings = {
        enabled: next.enabled,
        maxCachedStatuses: normalizeMaxCachedStatuses(next.maxCachedStatuses),
      };
      try {
        saveOfflineSettings(activeSessionKey, settings);
        offlineSettingsRef.current = settings;
        accountAbortRef.current?.abort();
        setOfflineSettingsState({ sessionKey: activeSessionKey, settings });
        setComposeModalOpen(false);
        setReplyTarget(null);
        setEditTarget(null);
        setEditScheduledTarget(null);
      } catch {
        showToast('Offline-Einstellung konnte nicht gespeichert werden.');
      }
    },
    [activeSessionKey, outboxItems.length, showToast],
  );

  const handleSync = useCallback(async () => {
    if (
      !client ||
      !activeSessionKey ||
      !offlineSettingsRef.current.enabled ||
      syncInFlightRef.current
    ) {
      return;
    }
    const targetKey = activeSessionKey;
    const maxCachedStatuses = offlineSettingsRef.current.maxCachedStatuses;
    const isCurrentAccount = getAccountRequestGuard(targetKey);
    const requestSignal = accountAbortRef.current?.signal;
    const isCurrent = () => isCurrentAccount() && !requestSignal?.aborted;
    let sentCount = 0;
    let syncError: string | null = null;
    const appendSyncError = (message: string) => {
      syncError = syncError ? `${syncError} ${message}` : message;
    };
    syncInFlightRef.current = true;
    setSyncing(true);
    setHomeError(null);
    setScheduledError(null);

    try {
      await checkInternetConnection(client);
      if (!isCurrent()) return;

      const pending = sortOutboxItems(await getOutboxItems(targetKey), true);
      const published: Status[] = [];
      for (const item of pending) {
        if (!isCurrent()) return;
        try {
          const created = await publishOutboxItem(client, item);
          published.push(created);
          sentCount += 1;
          await deleteOutboxItem(item.id);
          if (!isCurrent()) return;
          setOutboxItems((prev) => prev.filter((entry) => entry.id !== item.id));
        } catch (err) {
          appendSyncError(
            err instanceof Error
              ? `Postausgang: ${err.message}`
              : 'Ein Beitrag aus dem Postausgang konnte nicht gesendet werden.',
          );
          break;
        }
      }

      const cached = await getCachedTimeline(targetKey);
      if (!isCurrent()) return;
      let latest: Status[] = [];
      try {
        latest = await fetchLatestStatuses(client, maxCachedStatuses, requestSignal);
      } catch (err) {
        if (!isCurrent()) return;
        appendSyncError(
          err instanceof Error
            ? `Timeline: ${err.message}`
            : 'Die neuesten Beiträge konnten nicht geladen werden.',
        );
      }

      let scheduledStatuses = cached?.scheduledStatuses || [];
      try {
        const scheduledPage = await client.getScheduledStatuses(
          undefined,
          100,
          requestSignal,
        );
        scheduledStatuses = sortScheduledStatuses(scheduledPage.items);
      } catch (err) {
        if (!isCurrent()) return;
        if (err instanceof MastodonApiError && (err.status === 404 || err.status === 501)) {
          scheduledStatuses = [];
        } else {
          appendSyncError('Geplante Beiträge konnten nicht aktualisiert werden.');
        }
      }

      const timeline: CachedTimeline = {
        sessionKey: targetKey,
        statuses: mergeAndTrimStatuses(
          [published, latest, cached?.statuses || []],
          maxCachedStatuses,
        ),
        scheduledStatuses,
        updatedAt: new Date().toISOString(),
      };
      await saveCachedTimeline(timeline);
      const mediaResult = await cacheMedia(
        targetKey,
        collectCachedMediaUrls(timeline),
        requestSignal,
      );
      await pruneMedia(targetKey, collectCachedMediaUrls(timeline));
      if (!isCurrent()) return;
      if (mediaResult.failed.length > 0) {
        appendSyncError(`${mediaResult.failed.length} Medien konnten nicht gecacht werden.`);
      }

      await loadOfflineData(requestSignal);
      if (!isCurrent()) return;
      if (syncError) {
        setHomeError(syncError);
        setScheduledError(syncError);
        showToast(syncError);
      } else {
        showToast(
          `Sync abgeschlossen · ${sentCount} gesendet · ${timeline.statuses.length} Beiträge gecacht`,
        );
      }
    } catch (err) {
      if (!isCurrent()) return;
      const message = err instanceof Error ? err.message : 'Sync fehlgeschlagen.';
      setHomeError(message);
      setScheduledError(message);
      showToast(message);
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [client, activeSessionKey, getAccountRequestGuard, loadOfflineData, showToast]);

  // Initial load on login / account switch
  useEffect(() => {
    if (!client || !activeSessionKey) return;
    let cancelled = false;
    const targetSessionKey = activeSessionKey;
    const isCurrentAccount = getAccountRequestGuard(targetSessionKey);
    const controller = new AbortController();
    accountAbortRef.current?.abort();
    accountAbortRef.current = controller;
    if (offlineSettings.enabled) {
      void loadOfflineData(controller.signal);
      return () => {
        cancelled = true;
        controller.abort();
        if (accountAbortRef.current === controller) accountAbortRef.current = null;
      };
    }
    void loadHomeTimeline(controller.signal);
    void loadNotifications(controller.signal);
    void loadScheduledStatuses({ silentUnsupported: true }, controller.signal);
    void client
      .getInstanceInfo(controller.signal)
      .then((info) => {
        if (!cancelled && isCurrentAccount()) setInstanceInfo(info);
      })
      .catch(() => {});
    if (!client.isDemo) {
      void client
        .verifyCredentials(controller.signal)
        .then((freshAccount) => {
          if (cancelled || !isCurrentAccount()) return;
          setSessionStore((prev) => {
            const next = updateSessionAccountInStore(prev, targetSessionKey, freshAccount);
            if (next !== prev) saveSessionStore(next);
            return next;
          });
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      controller.abort();
      if (accountAbortRef.current === controller) accountAbortRef.current = null;
    };
  }, [
    client,
    activeSessionKey,
    loadHomeTimeline,
    loadNotifications,
    loadScheduledStatuses,
    loadOfflineData,
    offlineSettings.enabled,
    getAccountRequestGuard,
  ]);

  useEffect(() => {
    if (currentRoute.view !== 'notifications' || !notificationReadKey) return;
    const latestNotificationId = notifications[0]?.id;
    if (!latestNotificationId) return;
    if (latestNotificationId === loadLastReadNotificationId(notificationReadKey)) return;
    saveLastReadNotificationId(notificationReadKey, latestNotificationId);
  }, [currentRoute.view, notifications, notificationReadKey]);

  useEffect(() => {
    latestHomeIdRef.current = pendingHomeStatuses[0]?.id || homeStatuses[0]?.id;
  }, [pendingHomeStatuses, homeStatuses]);

  useEffect(() => {
    latestNotifIdRef.current = notifications[0]?.id;
  }, [notifications]);

  // Tab-aware background polling (every 60s, paused when tab is hidden)
  useEffect(() => {
    if (!client || client.isDemo || offlineSettings.enabled) return;

    const POLL_INTERVAL_MS = 60_000;
    const MIN_VISIBILITY_GAP_MS = 30_000;
    let cancelled = false;
    let inFlight = false;

    async function pollUpdates() {
      if (cancelled || inFlight || document.visibilityState !== 'visible') return;
      if (!client) return;

      const sinceHomeId = latestHomeIdRef.current;
      const sinceNotifId = latestNotifIdRef.current;

      inFlight = true;
      lastPollAtRef.current = Date.now();
      try {
        const [homeRes, notifRes] = await Promise.allSettled([
          sinceHomeId
            ? client.getHomeTimeline(undefined, 20, sinceHomeId)
            : Promise.resolve(null),
          client.getNotifications(undefined, undefined, 25, sinceNotifId),
        ]);

        if (cancelled) return;

        if (homeRes.status === 'fulfilled' && homeRes.value && homeRes.value.items.length > 0) {
          const freshItems = homeRes.value.items;
          setPendingHomeStatuses((prevPending) => {
            const existingIds = new Set(prevPending.map((s) => s.id));
            const uniqueFresh = freshItems.filter((s) => !existingIds.has(s.id));
            return uniqueFresh.length > 0 ? [...uniqueFresh, ...prevPending] : prevPending;
          });
        }

        if (
          notifRes.status === 'fulfilled' &&
          notifRes.value &&
          notifRes.value.items.length > 0
        ) {
          const freshNotifs = notifRes.value.items;
          setNotifications((prevNotifs) => {
            const existingIds = new Set(prevNotifs.map((n) => n.id));
            const uniqueFresh = freshNotifs.filter((n) => !existingIds.has(n.id));
            return uniqueFresh.length > 0 ? [...uniqueFresh, ...prevNotifs] : prevNotifs;
          });
        }
      } finally {
        inFlight = false;
      }
    }

    const intervalId = window.setInterval(() => {
      void pollUpdates();
    }, POLL_INTERVAL_MS);

    function handleVisibilityChange() {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastPollAtRef.current >= MIN_VISIBILITY_GAP_MS
      ) {
        void pollUpdates();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [client, offlineSettings.enabled]);

  // Relationships
  const ensureRelationships = useCallback(
    async (ids: string[], signal?: AbortSignal) => {
      if (!client || !activeSessionKey || ids.length === 0) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      const requestSignal = signal ?? accountAbortRef.current?.signal;
      if (!isCurrent() || requestSignal?.aborted) return;
      const uniqueIds = Array.from(new Set(ids));
      try {
        const rels = await client.getRelationships(uniqueIds, requestSignal);
        if (!isCurrent()) return;
        setRelationships((prev) => {
          const next = { ...prev };
          for (const rel of rels) {
            next[rel.id] = rel;
          }
          return next;
        });
      } catch {
        // Non-fatal
      }
    },
    [client, activeSessionKey, getAccountRequestGuard],
  );

  const handleToggleFollow = useCallback(
    async (accountId: string, currentlyFollowing: boolean) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        const updated = currentlyFollowing
          ? await client.unfollowAccount(accountId)
          : await client.followAccount(accountId);
        if (!isCurrent()) return;
        setRelationships((prev) => ({ ...prev, [accountId]: updated }));
        showToast(currentlyFollowing ? 'Entfolgt' : 'Du folgst diesem Account jetzt');
      } catch (err) {
        if (!isCurrent()) return;
        showToast(err instanceof Error ? err.message : 'Aktion fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleToggleBlock = useCallback(
    async (accountId: string, currentlyBlocking: boolean) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        const updated = currentlyBlocking
          ? await client.unblockAccount(accountId)
          : await client.blockAccount(accountId);
        if (!isCurrent()) return;
        setRelationships((prev) => ({ ...prev, [accountId]: updated }));
        if (!currentlyBlocking) {
          setHomeStatuses((prev) => removeAccountStatuses(prev, accountId));
          setPendingHomeStatuses((prev) => removeAccountStatuses(prev, accountId));
        }
        showToast(currentlyBlocking ? 'Blockierung aufgehoben' : 'Account blockiert');
      } catch (err) {
        if (!isCurrent()) return;
        showToast(err instanceof Error ? err.message : 'Aktion fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleToggleNotify = useCallback(
    async (accountId: string, currentlyNotifying: boolean) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        const updated = await client.setAccountNotify(accountId, !currentlyNotifying);
        if (!isCurrent()) return;
        setRelationships((prev) => ({ ...prev, [accountId]: updated }));
        showToast(
          !currentlyNotifying
            ? 'Mitteilungen für neue Beiträge aktiviert'
            : 'Mitteilungen für neue Beiträge deaktiviert',
        );
      } catch (err) {
        if (!isCurrent()) return;
        showToast(err instanceof Error ? err.message : 'Einstellung fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleUpdateProfile = useCallback(
    async (payload: UpdateProfilePayload): Promise<Account> => {
      if (!client || !activeSessionKey) throw new Error('Nicht angemeldet');
      const targetKey = activeSessionKey;
      const isCurrent = getAccountRequestGuard(targetKey);
      const updated = await client.updateCredentials(payload);
      if (!isCurrent()) return updated;
      setSessionStore((prev) => {
        const next = updateSessionAccountInStore(prev, targetKey, updated);
        if (next !== prev) saveSessionStore(next);
        return next;
      });
      setHomeStatuses((prev) =>
        prev.map((st) => ({
          ...st,
          account: st.account.id === updated.id ? updated : st.account,
          reblog:
            st.reblog && st.reblog.account.id === updated.id
              ? { ...st.reblog, account: updated }
              : st.reblog,
        })),
      );
      updateRouteStack((prev) =>
        prev.map((r) =>
          (r.view === 'profile' || r.view === 'follows') && r.account.id === updated.id
            ? { ...r, account: updated }
            : r,
        ),
      );
      showToast('Profil aktualisiert');
      return updated;
    },
    [client, activeSessionKey, showToast, updateRouteStack, getAccountRequestGuard],
  );

  // Status actions (Create, Reply, Schedule, Like, Boost, Delete)
  const handleCreateStatus = useCallback(
    async (
      payload: CreateStatusPayload,
      meta: ComposerSubmitMeta,
    ): Promise<CreateStatusResult | null> => {
      if (!client || !activeSessionKey) throw new Error('Nicht angemeldet');
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      if (offlineSettingsRef.current.enabled) {
        const media: OutboxMedia[] = meta.attachments.map((entry, index) => {
          if (entry.source === 'offline') {
            return {
              kind: 'new',
              id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
              name: entry.file.name,
              mimeType: entry.file.type,
              blob: entry.file,
              description: entry.description,
            };
          }
          return {
            kind: 'existing',
            mediaId: entry.source === 'existing' ? entry.media.id : entry.mediaId,
          };
        });
        const item = createOutboxItem(activeSessionKey, payload, media);
        await addOutboxItem(item);
        if (!isCurrent()) return null;
        setOutboxItems((prev) =>
          sortOutboxItems([item, ...prev.filter((entry) => entry.id !== item.id)]),
        );
        showToast('Beitrag im Postausgang gespeichert');
        return null;
      }

      const created = await client.createStatus(payload);
      if (!isCurrent()) return created;
      if (isScheduledStatus(created)) {
        setScheduledStatuses((prev) =>
          sortScheduledStatuses([created, ...prev.filter((item) => item.id !== created.id)]),
        );
        showToast(`Geplant für ${formatScheduledDateTime(created.scheduled_at)}`);
        return created;
      }
      if (!payload.in_reply_to_id) {
        setHomeStatuses((prev) => [created, ...prev]);
        showToast('Beitrag veröffentlicht');
      } else {
        setHomeStatuses((prev) =>
          patchStatusInList(prev, payload.in_reply_to_id!, (s) => ({
            ...s,
            replies_count: s.replies_count + 1,
          })),
        );
        showToast('Antwort gesendet');
      }
      return created;
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleDeleteOutbox = useCallback(
    async (id: string) => {
      if (!activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        await deleteOutboxItem(id);
        if (!isCurrent()) return;
        setOutboxItems((prev) => prev.filter((item) => item.id !== id));
        showToast('Beitrag aus dem Postausgang gelöscht');
      } catch {
        showToast('Postausgang-Eintrag konnte nicht gelöscht werden.');
      }
    },
    [activeSessionKey, getAccountRequestGuard, showToast],
  );

  const openNewCompose = useCallback(() => {
    setReplyTarget(null);
    setEditTarget(null);
    setEditScheduledTarget(null);
    setComposeModalOpen(true);
  }, []);

  const openReplyModal = useCallback((st: Status) => {
    setReplyTarget(st);
    setEditTarget(null);
    setEditScheduledTarget(null);
    setComposeModalOpen(true);
  }, []);

  const openEditStatusModal = useCallback((st: Status) => {
    setReplyTarget(null);
    setEditScheduledTarget(null);
    setEditTarget(st);
    setComposeModalOpen(true);
  }, []);

  const openEditScheduledModal = useCallback((st: ScheduledStatus) => {
    setReplyTarget(null);
    setEditTarget(null);
    setEditScheduledTarget(st);
    setComposeModalOpen(true);
  }, []);

  const handleEditStatus = useCallback(
    async (
      target: Status,
      payload: CreateStatusPayload,
      meta: ComposerSubmitMeta,
    ) => {
      if (!client || !activeSessionKey) throw new Error('Nicht angemeldet');
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      let updated: Status;
      try {
        updated = await client.editStatus(target.id, {
          status: payload.status,
          spoiler_text: payload.spoiler_text ?? '',
          sensitive: Boolean(payload.sensitive),
          media_ids: payload.media_ids ?? [],
          media_attributes: meta.mediaAttributes,
          language: target.language || undefined,
        });
      } catch (err) {
        if (!isCurrent()) return;
        if (
          err instanceof MastodonApiError &&
          (err.status === 404 || err.status === 405 || err.status === 501)
        ) {
          throw new Error(
            'Deine Instanz unterstützt das Bearbeiten veröffentlichter Beiträge nicht.',
          );
        }
        throw err;
      }

      if (!isCurrent()) return;
      setHomeStatuses((prev) => patchStatusInList(prev, target.id, () => updated));
      setPendingHomeStatuses((prev) => patchStatusInList(prev, target.id, () => updated));
      setBookmarks((prev) => patchStatusInList(prev, target.id, () => updated));
      setNotifications((prev) =>
        prev.map((n) =>
          n.status && n.status.id === target.id ? { ...n, status: updated } : n,
        ),
      );
      updateRouteStack((prev) =>
        prev.map((r) =>
          r.view === 'thread' && r.status.id === target.id ? { ...r, status: updated } : r,
        ),
      );
      setLastEditedStatus(updated);
      showToast('Beitrag aktualisiert');
    },
    [client, activeSessionKey, showToast, updateRouteStack, getAccountRequestGuard],
  );

  const handleEditScheduledStatus = useCallback(
    async (
      original: ScheduledStatus,
      payload: CreateStatusPayload,
      meta: ComposerSubmitMeta,
    ) => {
      if (!client || !activeSessionKey) throw new Error('Nicht angemeldet');
      const isCurrent = getAccountRequestGuard(activeSessionKey);

      const contentChanged = hasScheduledContentChanges(original, {
        status: payload.status,
        spoiler_text: payload.spoiler_text,
        sensitive: payload.sensitive,
        visibility: payload.visibility,
        mediaChanged: meta.mediaChanged,
      });

      // Fast path: only scheduled_at changed -> use native PUT /api/v1/scheduled_statuses/:id
      if (!contentChanged && payload.scheduled_at) {
        if (payload.scheduled_at === original.scheduled_at) {
          showToast('Keine Änderungen');
          return;
        }
        const updated = await client.updateScheduledStatus(original.id, payload.scheduled_at);
        if (!isCurrent()) return;
        setScheduledStatuses((prev) =>
          sortScheduledStatuses(prev.map((item) => (item.id === original.id ? updated : item))),
        );
        showToast(`Neu geplant für ${formatScheduledDateTime(updated.scheduled_at)}`);
        return;
      }

      // Full edit or immediate publish: Mastodon cannot mutate scheduled content in-place,
      // so we create the replacement first and only cancel the original after success.
      const finalMediaIds: string[] = [];
      for (const entry of meta.attachments) {
        if (entry.source === 'new') {
          finalMediaIds.push(entry.mediaId);
        } else if (entry.source === 'existing') {
          const file = await fetchMediaAsFile(entry.media);
          const uploaded = await client.uploadMedia(
            file,
            entry.description.trim() || undefined,
          );
          finalMediaIds.push(uploaded.id);
        } else {
          throw new Error('Offline-Entwürfe können nur über den Postausgang gesendet werden.');
        }
      }

      const created = await client.createStatus({
        status: payload.status,
        in_reply_to_id: original.params.in_reply_to_id || undefined,
        visibility: payload.visibility,
        spoiler_text: payload.spoiler_text,
        sensitive: payload.sensitive,
        media_ids: finalMediaIds.length > 0 ? finalMediaIds : undefined,
        scheduled_at: payload.scheduled_at,
        language: original.params.language || undefined,
      });

      try {
        await client.cancelScheduledStatus(original.id);
      } catch {
        // Replacement succeeded; refresh scheduled list to stay in sync with server
        void loadScheduledStatuses({ silentUnsupported: true });
      }

      if (!isCurrent()) return;
      if (isScheduledStatus(created)) {
        setScheduledStatuses((prev) =>
          sortScheduledStatuses([
            created,
            ...prev.filter((item) => item.id !== original.id && item.id !== created.id),
          ]),
        );
        showToast('Geplanter Beitrag aktualisiert');
      } else {
        setScheduledStatuses((prev) => prev.filter((item) => item.id !== original.id));
        if (!original.params.in_reply_to_id) {
          setHomeStatuses((prev) => [created, ...prev]);
        }
        showToast('Beitrag veröffentlicht');
      }
    },
    [client, activeSessionKey, loadScheduledStatuses, showToast, getAccountRequestGuard],
  );

  const handleUpdateScheduledStatus = useCallback(
    async (id: string, scheduledAt: string) => {
      if (!client || !activeSessionKey) throw new Error('Nicht angemeldet');
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      const updated = await client.updateScheduledStatus(id, scheduledAt);
      if (!isCurrent()) return;
      setScheduledStatuses((prev) =>
        sortScheduledStatuses(prev.map((item) => (item.id === id ? updated : item))),
      );
      showToast(`Neu geplant für ${formatScheduledDateTime(updated.scheduled_at)}`);
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleCancelScheduledStatus = useCallback(
    async (id: string) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        await client.cancelScheduledStatus(id);
        if (!isCurrent()) return;
        setScheduledStatuses((prev) => prev.filter((item) => item.id !== id));
        showToast('Geplanter Beitrag gelöscht');
      } catch (err) {
        if (!isCurrent()) return;
        showToast(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const loadBookmarks = useCallback(
    async (signal?: AbortSignal) => {
      if (!client || !activeSessionKey || offlineSettingsRef.current.enabled) return;
      const requestId = ++bookmarksRequestIdRef.current;
      const isCurrentAccount = getAccountRequestGuard(activeSessionKey);
      const requestSignal = signal ?? accountAbortRef.current?.signal;
      const isCurrent = () => requestId === bookmarksRequestIdRef.current && isCurrentAccount();
      if (!isCurrent() || requestSignal?.aborted) return;
      setBookmarksLoading(true);
      setBookmarksError(null);
      try {
        const page = await client.getBookmarks(undefined, 20, requestSignal);
        if (!isCurrent()) return;
        setBookmarks(page.items);
        setBookmarksNextMaxId(page.nextMaxId);
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        setBookmarksError(
          err instanceof Error ? err.message : 'Lesezeichen konnten nicht geladen werden.',
        );
      } finally {
        if (isCurrent()) setBookmarksLoading(false);
      }
    },
    [client, activeSessionKey, getAccountRequestGuard],
  );

  const loadMoreBookmarks = useCallback(async () => {
    if (!client || !activeSessionKey || !bookmarksNextMaxId || bookmarksLoadingMore) return;
    const isCurrent = getAccountRequestGuard(activeSessionKey);
    const requestSignal = accountAbortRef.current?.signal;
    if (!isCurrent() || requestSignal?.aborted) return;
    setBookmarksLoadingMore(true);
    try {
      const page = await client.getBookmarks(bookmarksNextMaxId, 20, requestSignal);
      if (!isCurrent()) return;
      setBookmarks((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const fresh = page.items.filter((s) => !seen.has(s.id));
        return [...prev, ...fresh];
      });
      setBookmarksNextMaxId(page.nextMaxId);
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      showToast(err instanceof Error ? err.message : 'Fehler beim Nachladen');
    } finally {
      if (isCurrent()) setBookmarksLoadingMore(false);
    }
  }, [client, activeSessionKey, bookmarksNextMaxId, bookmarksLoadingMore, showToast, getAccountRequestGuard]);

  const handleToggleLike = useCallback(
    async (target: Status) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      const wasLiked = Boolean(target.favourited);
      const applyPatch = (s: Status, liked: boolean, delta: number): Status => ({
        ...s,
        favourited: liked,
        favourites_count: Math.max(0, s.favourites_count + delta),
      });

      setHomeStatuses((prev) =>
        patchStatusInList(prev, target.id, (s) => applyPatch(s, !wasLiked, wasLiked ? -1 : 1)),
      );
      setBookmarks((prev) =>
        patchStatusInList(prev, target.id, (s) => applyPatch(s, !wasLiked, wasLiked ? -1 : 1)),
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.status && n.status.id === target.id
            ? { ...n, status: applyPatch(n.status, !wasLiked, wasLiked ? -1 : 1) }
            : n,
        ),
      );

      try {
        const updated = wasLiked
          ? await client.unfavouriteStatus(target.id)
          : await client.favouriteStatus(target.id);
        if (!isCurrent()) return;
        setHomeStatuses((prev) => patchStatusInList(prev, target.id, () => updated));
        setBookmarks((prev) => patchStatusInList(prev, target.id, () => updated));
      } catch (err) {
        if (!isCurrent()) return;
        // Revert on error
        setHomeStatuses((prev) =>
          patchStatusInList(prev, target.id, (s) => applyPatch(s, wasLiked, wasLiked ? 1 : -1)),
        );
        setBookmarks((prev) =>
          patchStatusInList(prev, target.id, (s) => applyPatch(s, wasLiked, wasLiked ? 1 : -1)),
        );
        showToast(err instanceof Error ? err.message : 'Like fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleToggleBoost = useCallback(
    async (target: Status) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      const wasBoosted = Boolean(target.reblogged);
      const applyPatch = (s: Status, boosted: boolean, delta: number): Status => ({
        ...s,
        reblogged: boosted,
        reblogs_count: Math.max(0, s.reblogs_count + delta),
      });

      setHomeStatuses((prev) =>
        patchStatusInList(prev, target.id, (s) =>
          applyPatch(s, !wasBoosted, wasBoosted ? -1 : 1),
        ),
      );
      setBookmarks((prev) =>
        patchStatusInList(prev, target.id, (s) =>
          applyPatch(s, !wasBoosted, wasBoosted ? -1 : 1),
        ),
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.status && n.status.id === target.id
            ? { ...n, status: applyPatch(n.status, !wasBoosted, wasBoosted ? -1 : 1) }
            : n,
        ),
      );

      try {
        const updated = wasBoosted
          ? await client.unreblogStatus(target.id)
          : await client.reblogStatus(target.id);
        const canonical = updated.reblog || updated;
        if (!isCurrent()) return;
        setHomeStatuses((prev) => patchStatusInList(prev, target.id, () => canonical));
        setBookmarks((prev) => patchStatusInList(prev, target.id, () => canonical));
      } catch (err) {
        if (!isCurrent()) return;
        setHomeStatuses((prev) =>
          patchStatusInList(prev, target.id, (s) =>
            applyPatch(s, wasBoosted, wasBoosted ? 1 : -1),
          ),
        );
        setBookmarks((prev) =>
          patchStatusInList(prev, target.id, (s) =>
            applyPatch(s, wasBoosted, wasBoosted ? 1 : -1),
          ),
        );
        showToast(err instanceof Error ? err.message : 'Boost fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleToggleBookmark = useCallback(
    async (target: Status) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      const wasBookmarked = Boolean(target.bookmarked);
      const applyPatch = (s: Status, bookmarked: boolean): Status => ({
        ...s,
        bookmarked,
      });

      setHomeStatuses((prev) =>
        patchStatusInList(prev, target.id, (s) => applyPatch(s, !wasBookmarked)),
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.status && n.status.id === target.id
            ? { ...n, status: applyPatch(n.status, !wasBookmarked) }
            : n,
        ),
      );
      if (wasBookmarked) {
        setBookmarks((prev) => prev.filter((s) => s.id !== target.id));
      } else {
        setBookmarks((prev) => {
          const nextItem = applyPatch(target, true);
          return [nextItem, ...prev.filter((s) => s.id !== target.id)];
        });
      }

      try {
        const updated = wasBookmarked
          ? await client.unbookmarkStatus(target.id)
          : await client.bookmarkStatus(target.id);
        if (!isCurrent()) return;
        setHomeStatuses((prev) => patchStatusInList(prev, target.id, () => updated));
        setNotifications((prev) =>
          prev.map((n) =>
            n.status && n.status.id === target.id ? { ...n, status: updated } : n,
          ),
        );
        if (!wasBookmarked) {
          setBookmarks((prev) => [updated, ...prev.filter((s) => s.id !== target.id)]);
          showToast('Als Lesezeichen gespeichert');
        } else {
          showToast('Lesezeichen entfernt');
        }
      } catch (err) {
        if (!isCurrent()) return;
        setHomeStatuses((prev) =>
          patchStatusInList(prev, target.id, (s) => applyPatch(s, wasBookmarked)),
        );
        setNotifications((prev) =>
          prev.map((n) =>
            n.status && n.status.id === target.id
              ? { ...n, status: applyPatch(n.status, wasBookmarked) }
              : n,
          ),
        );
        if (wasBookmarked) {
          setBookmarks((prev) => [target, ...prev.filter((s) => s.id !== target.id)]);
        } else {
          setBookmarks((prev) => prev.filter((s) => s.id !== target.id));
        }
        showToast(err instanceof Error ? err.message : 'Lesezeichen fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleDeleteStatus = useCallback(
    async (target: Status) => {
      if (!client || !activeSessionKey) return;
      const isCurrent = getAccountRequestGuard(activeSessionKey);
      try {
        await client.deleteStatus(target.id);
        if (!isCurrent()) return;
        setHomeStatuses((prev) => prev.filter((s) => s.id !== target.id));
        setBookmarks((prev) => prev.filter((s) => s.id !== target.id));
        showToast('Beitrag gelöscht');
      } catch (err) {
        if (!isCurrent()) return;
        showToast(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
      }
    },
    [client, activeSessionKey, showToast, getAccountRequestGuard],
  );

  const handleAuthenticated = useCallback(
    (newSession: AuthSession) => {
      const hadSessions = sessionStore.sessions.length > 0;
      const nextStore = saveSession(newSession);
      setSessionStore(nextStore);
      resetAccountViewState();
      if (hadSessions) {
        showToast(`Angemeldet als ${getQualifiedHandle(newSession)}`);
      }
    },
    [resetAccountViewState, sessionStore.sessions.length, showToast],
  );

  const handleStartDemo = useCallback(() => {
    const demo = createDemoSession();
    const hadSessions = sessionStore.sessions.length > 0;
    const nextStore = saveSession(demo);
    setSessionStore(nextStore);
    resetAccountViewState();
    if (hadSessions) {
      showToast('Demo-Account aktiviert');
    }
  }, [resetAccountViewState, sessionStore.sessions.length, showToast]);

  const handleSwitchAccount = useCallback(
    (key: string) => {
      if (key === activeSessionKey) return;
      const nextStore = switchSessionInStore(sessionStore, key);
      if (nextStore === sessionStore) return;
      saveSessionStore(nextStore);
      setSessionStore(nextStore);
      resetAccountViewState();
      const target = getActiveSession(nextStore);
      if (target) {
        showToast(`Gewechselt zu ${getQualifiedHandle(target)}`);
      }
    },
    [activeSessionKey, resetAccountViewState, sessionStore, showToast],
  );

  const handleLogoutAccount = useCallback(
    (key: string) => {
      const target = sessionStore.sessions.find((s) => getSessionKey(s) === key);
      if (!target) return;
      const wasActive = key === activeSessionKey;
      const nextStore = removeSessionFromStore(sessionStore, key);
      saveSessionStore(nextStore);
      setSessionStore(nextStore);
      if (wasActive) {
        resetAccountViewState();
      }
      removeOfflineSettings(key);
      void deleteOfflineAccountData(key).catch(() => {});
      void revokeSession(target);
      if (nextStore.sessions.length > 0) {
        const nextActive = getActiveSession(nextStore);
        showToast(
          wasActive && nextActive
            ? `${getQualifiedHandle(target)} abgemeldet · Aktiv: ${getQualifiedHandle(nextActive)}`
            : `${getQualifiedHandle(target)} abgemeldet`,
        );
      }
    },
    [activeSessionKey, resetAccountViewState, sessionStore, showToast],
  );

  const openAddAccountModal = useCallback(() => {
    setAddAccountModal({});
  }, []);

  const handleReauthenticateCurrent = useCallback(() => {
    if (!session) return;
    if (session.isDemo) {
      void handleLogoutAccount(getSessionKey(session));
      return;
    }
    setAddAccountModal({
      initialInstance: getSessionHost(session.instanceUrl),
      title: 'Account erneut anmelden',
      subtitle: `Melde ${getQualifiedHandle(session)} erneut an, um aktualisierte OAuth2-Berechtigungen (z. B. Push-Benachrichtigungen) zu erhalten.`,
    });
  }, [handleLogoutAccount, session]);

  const knownHashtags = useMemo(
    () => extractHashtagsFromStatuses(homeStatuses),
    [homeStatuses],
  );

  const knownAccounts = useMemo(
    () =>
      extractKnownAccounts({
        statuses: [...homeStatuses, ...bookmarks],
        notifications,
        extraAccounts: session ? [session.account] : [],
      }),
    [homeStatuses, bookmarks, notifications, session],
  );

  const exitConfirmationDialog = showExitConfirmation ? (
    <ExitAppDialog
      onCancel={cancelExitConfirmation}
      onConfirm={confirmExitConfirmation}
    />
  ) : null;

  if (!session || !client) {
    return (
      <>
        <LoginView
          onAuthenticated={handleAuthenticated}
          onStartDemo={handleStartDemo}
          initialError={authError}
          isExchangingCallback={isExchangingCallback}
        />
        {isUpdating && <PwaUpdateModal />}
        {exitConfirmationDialog}
      </>
    );
  }

  const currentUser = session.account;
  const maxCharacters = instanceInfo?.maxCharacters || 500;
  const scheduledBadgeCount =
    scheduledStatuses.length + (offlineSettings.enabled ? outboxItems.length : 0);
  const hasDemoSession = sessionStore.sessions.some((item) => item.isDemo);
  const mobileAccountTrigger = (
    <MobileAccountButton
      activeSession={session}
      accountCount={sessionStore.sessions.length}
      onClick={() => setMobileAccountSwitcherOpen(true)}
    />
  );

  const showMobileFab = currentRoute.view !== 'thread';

  return (
    <div className={`app-shell ${!showMobileFab ? 'is-thread-view' : ''}`}>
      {/* Left Sidebar (Desktop & Tablet) */}
      <aside className="left-sidebar" aria-label="Hauptnavigation">
        <div className="left-sidebar-top">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigateRoot({ view: 'home' })}
            aria-label="Frondes-Startseite"
          >
            <BrandLogo size={30} />
            <span className="brand-wordmark">Frondes</span>
            {session.isDemo && <span className="brand-badge">DEMO</span>}
          </button>

          <nav className="nav-list">
            <button
              id="nav-home"
              type="button"
              className={`nav-item ${currentRoute.view === 'home' ? 'active' : ''}`}
              onClick={() => navigateRoot({ view: 'home' })}
            >
              <span className="nav-icon-wrap">
                <Home size={24} strokeWidth={currentRoute.view === 'home' ? 2.5 : 1.9} />
              </span>
              <span className="nav-label">Startseite</span>
            </button>

            <button
              id="nav-search"
              type="button"
              className={`nav-item ${currentRoute.view === 'search' ? 'active' : ''}`}
              onClick={() => navigateRoot({ view: 'search', query: '' })}
            >
              <span className="nav-icon-wrap">
                <Search size={24} strokeWidth={currentRoute.view === 'search' ? 2.5 : 1.9} />
              </span>
              <span className="nav-label">Entdecken</span>
            </button>

            <button
              id="nav-trending"
              type="button"
              className={`nav-item ${currentRoute.view === 'trending' ? 'active' : ''}`}
              onClick={() => navigateRoot({ view: 'trending' })}
            >
              <span className="nav-icon-wrap">
                <TrendingUp
                  size={24}
                  strokeWidth={currentRoute.view === 'trending' ? 2.5 : 1.9}
                />
              </span>
              <span className="nav-label">Trending</span>
            </button>

            <button
              id="nav-notifications"
              type="button"
              className={`nav-item ${currentRoute.view === 'notifications' ? 'active' : ''}`}
              onClick={() => {
                navigateRoot({ view: 'notifications' });
                void loadNotifications();
              }}
              aria-label={`Mitteilungen${unreadNotifCount > 0 ? `, ${unreadNotifCount} neu` : ''}`}
            >
              <span className="nav-icon-wrap">
                <Bell
                  size={24}
                  strokeWidth={currentRoute.view === 'notifications' ? 2.5 : 1.9}
                />
                {unreadNotifCount > 0 && currentRoute.view !== 'notifications' && (
                  <span className="nav-unread-badge" aria-hidden="true">
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </span>
              <span className="nav-label">Mitteilungen</span>
            </button>

            <button
              id="nav-bookmarks"
              type="button"
              className={`nav-item ${currentRoute.view === 'bookmarks' ? 'active' : ''}`}
              onClick={() => {
                navigateRoot({ view: 'bookmarks' });
                void loadBookmarks();
              }}
            >
              <span className="nav-icon-wrap">
                <Bookmark
                  size={24}
                  strokeWidth={currentRoute.view === 'bookmarks' ? 2.5 : 1.9}
                />
              </span>
              <span className="nav-label">Lesezeichen</span>
            </button>

            <button
              id="nav-scheduled"
              type="button"
              className={`nav-item ${currentRoute.view === 'scheduled' ? 'active' : ''}`}
              onClick={() => {
                navigateRoot({ view: 'scheduled' });
                if (!offlineSettings.enabled) void loadScheduledStatuses();
              }}
              aria-label={
                offlineSettings.enabled
                  ? `Postausgang und geplante Beiträge${scheduledBadgeCount > 0 ? `, ${scheduledBadgeCount} Einträge` : ''}`
                  : `Geplante Beiträge${scheduledBadgeCount > 0 ? `, ${scheduledBadgeCount} geplant` : ''}`
              }
            >
              <span className="nav-icon-wrap">
                <CalendarClock
                  size={24}
                  strokeWidth={currentRoute.view === 'scheduled' ? 2.5 : 1.9}
                />
                {scheduledBadgeCount > 0 && (
                  <span className="nav-unread-badge" aria-hidden="true">
                    {scheduledBadgeCount > 99 ? '99+' : scheduledBadgeCount}
                  </span>
                )}
              </span>
              <span className="nav-label">
                {offlineSettings.enabled ? 'Postausgang' : 'Geplant'}
              </span>
            </button>

            <button
              id="nav-profile"
              type="button"
              className={`nav-item ${
                currentRoute.view === 'profile' &&
                currentRoute.account.id === currentUser.id
                  ? 'active'
                  : ''
              }`}
              onClick={() => navigateRoot({ view: 'profile', account: currentUser })}
            >
              <span className="nav-icon-wrap">
                <User
                  size={24}
                  strokeWidth={
                    currentRoute.view === 'profile' &&
                    currentRoute.account.id === currentUser.id
                      ? 2.5
                      : 1.9
                  }
                />
              </span>
              <span className="nav-label">Profil</span>
            </button>

            <button
              id="nav-settings"
              type="button"
              className={`nav-item ${currentRoute.view === 'settings' ? 'active' : ''}`}
              onClick={() => navigateRoot({ view: 'settings' })}
            >
              <span className="nav-icon-wrap">
                <Settings
                  size={24}
                  strokeWidth={currentRoute.view === 'settings' ? 2.5 : 1.9}
                />
              </span>
              <span className="nav-label">Einstellungen</span>
            </button>
          </nav>

          <button
            id="sidebar-compose-btn"
            type="button"
            className="sidebar-post-btn"
            onClick={openNewCompose}
          >
            <span className="post-text-label">Posten</span>
            <span className="post-icon-only">
              <Feather size={22} />
            </span>
          </button>
        </div>

        <div className="sidebar-footer">
          <DesktopAccountSwitcher
            sessions={sessionStore.sessions}
            activeSession={session}
            onSwitchAccount={handleSwitchAccount}
            onAddAccount={openAddAccountModal}
            onLogoutAccount={(key) => void handleLogoutAccount(key)}
          />
        </div>
      </aside>

      {/* Center Column */}
      <main ref={centerColumnRef} className="center-column">
        {currentRoute.view === 'home' && (
          <HomeView
            client={client}
            currentUser={currentUser}
            maxCharacters={maxCharacters}
            knownHashtags={knownHashtags}
            knownAccounts={knownAccounts}
            offlineEnabled={offlineSettings.enabled}
            outboxCount={outboxItems.length}
            lastSyncedAt={lastSyncedAt}
            syncing={syncing}
            onSync={() => void handleSync()}
            statuses={homeStatuses}
            pendingNewCount={pendingHomeStatuses.length}
            loading={homeLoading}
            loadingMore={homeLoadingMore}
            hasMore={!offlineSettings.enabled && Boolean(homeNextMaxId)}
            error={homeError}
            onShowNewPosts={handleShowNewPosts}
            onLoadMore={() => void loadMoreHome()}
            onCreatePost={async (payload, meta) => {
              await handleCreateStatus(payload, meta);
            }}
            onReply={openReplyModal}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onEdit={offlineSettings.enabled ? undefined : openEditStatusModal}
            onDelete={handleDeleteStatus}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
          />
        )}

        {currentRoute.view === 'trending' && (
          <TrendingView
            instances={trendInstances}
            trends={trendingTopics}
            errors={trendingErrors}
            loading={trendingLoading}
            fetchedAt={trendingFetchedAt}
            headerLeftSlot={mobileAccountTrigger}
            onRefresh={() => void refreshTrending()}
            onSelectTrend={(trend) =>
              navigateRoot({
                view: 'search',
                query: `#${trend.name}`,
                trend,
              })
            }
            onOpenSettings={() => navigateRoot({ view: 'settings' })}
          />
        )}

        {currentRoute.view === 'settings' && (
          <SettingsView
            client={client}
            sessions={sessionStore.sessions}
            activeSessionKey={activeSessionKey}
            onSwitchAccount={handleSwitchAccount}
            onAddAccount={openAddAccountModal}
            onLogoutAccount={(key) => void handleLogoutAccount(key)}
            headerLeftSlot={mobileAccountTrigger}
            vapidPublicKey={instanceInfo?.vapidPublicKey || session.vapidPublicKey}
            scopes={session.scopes}
            onReauthenticate={handleReauthenticateCurrent}
            theme={theme}
            onThemeChange={setTheme}
            offlineSettings={offlineSettings}
            onOfflineSettingsChange={handleOfflineSettingsChange}
            cachedStatusCount={homeStatuses.length}
            outboxCount={outboxItems.length}
            trendInstances={trendInstances}
            onTrendInstancesChange={handleTrendInstancesChange}
            canInstall={canInstall}
            isInstalled={isInstalled}
            onPromptInstall={promptInstall}
            onShowToast={showToast}
          />
        )}

        {currentRoute.view === 'notifications' && (
          <NotificationsView
            currentUser={currentUser}
            notifications={notifications}
            loading={notifLoading}
            loadingMore={notifLoadingMore}
            hasMore={Boolean(notifNextMaxId)}
            error={notifError}
            headerLeftSlot={mobileAccountTrigger}
            onRefresh={() => void loadNotifications()}
            onLoadMore={() => void loadMoreNotifications()}
            onReply={openReplyModal}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
          />
        )}

        {currentRoute.view === 'bookmarks' && (
          <BookmarksView
            currentUserId={currentUser.id}
            statuses={bookmarks}
            loading={bookmarksLoading}
            loadingMore={bookmarksLoadingMore}
            hasMore={Boolean(bookmarksNextMaxId)}
            error={bookmarksError}
            headerLeftSlot={mobileAccountTrigger}
            onRefresh={() => void loadBookmarks()}
            onLoadMore={() => void loadMoreBookmarks()}
            onReply={openReplyModal}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onEdit={offlineSettings.enabled ? undefined : openEditStatusModal}
            onDelete={handleDeleteStatus}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
          />
        )}

        {currentRoute.view === 'scheduled' && (
          <ScheduledStatusesView
            statuses={scheduledStatuses}
            loading={scheduledLoading}
            loadingMore={scheduledLoadingMore}
            hasMore={Boolean(scheduledNextMaxId)}
            error={scheduledError}
            headerLeftSlot={mobileAccountTrigger}
            offlineEnabled={offlineSettings.enabled}
            outboxItems={outboxItems}
            cachedStatusCount={homeStatuses.length}
            lastSyncedAt={lastSyncedAt}
            syncing={syncing}
            onSync={() => void handleSync()}
            onDeleteOutbox={handleDeleteOutbox}
            onRefresh={() => void loadScheduledStatuses()}
            onLoadMore={() => void loadMoreScheduledStatuses()}
            onEdit={openEditScheduledModal}
            onUpdateSchedule={handleUpdateScheduledStatus}
            onCancelSchedule={handleCancelScheduledStatus}
            onOpenCompose={openNewCompose}
          />
        )}

        {currentRoute.view === 'search' && (
          <SearchView
            client={client}
            currentUser={currentUser}
            initialQuery={currentRoute.query}
            trend={currentRoute.trend}
            hashtagContext={currentRoute.hashtagContext}
            configuredInstances={trendInstances}
            relationships={relationships}
            onBack={routeStack.length > 1 ? goBack : undefined}
            onEnsureRelationships={ensureRelationships}
            onToggleFollow={handleToggleFollow}
            onToggleBlock={handleToggleBlock}
            onReply={openReplyModal}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
            onShowToast={showToast}
          />
        )}

        {currentRoute.view === 'profile' && (
          <ProfileView
            client={client}
            account={currentRoute.account}
            currentUser={currentUser}
            relationship={relationships[currentRoute.account.id]}
            onBack={goBack}
            onEnsureRelationships={ensureRelationships}
            onToggleFollow={handleToggleFollow}
            onToggleBlock={handleToggleBlock}
            onToggleNotify={handleToggleNotify}
            onOpenFollowList={(acc, tab) =>
              pushRoute({ view: 'follows', account: acc, tab })
            }
            onUpdateProfile={handleUpdateProfile}
            onReply={openReplyModal}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onEdit={offlineSettings.enabled ? undefined : openEditStatusModal}
            lastEditedStatus={lastEditedStatus}
            onDelete={handleDeleteStatus}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
          />
        )}

        {currentRoute.view === 'follows' && (
          <FollowListView
            key={`${currentRoute.account.id}-${currentRoute.tab}`}
            client={client}
            account={currentRoute.account}
            initialTab={currentRoute.tab}
            currentUser={currentUser}
            relationships={relationships}
            onBack={goBack}
            onEnsureRelationships={ensureRelationships}
            onToggleFollow={handleToggleFollow}
            onToggleBlock={handleToggleBlock}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
          />
        )}

        {currentRoute.view === 'thread' && (
          <ThreadView
            client={client}
            status={currentRoute.status}
            currentUser={currentUser}
            maxCharacters={maxCharacters}
            knownHashtags={knownHashtags}
            knownAccounts={knownAccounts}
            offlineMode={offlineSettings.enabled}
            onBack={goBack}
            onReplySubmit={handleCreateStatus}
            onToggleLike={handleToggleLike}
            onToggleBoost={handleToggleBoost}
            onToggleBookmark={handleToggleBookmark}
            onEdit={offlineSettings.enabled ? undefined : openEditStatusModal}
            lastEditedStatus={lastEditedStatus}
            onDelete={handleDeleteStatus}
            onOpenThread={(st) => pushRoute({ view: 'thread', status: st })}
            onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
            onSelectHashtag={handleSelectHashtag}
          />
        )}
      </main>

      {/* Right Sidebar (Desktop) */}
      <RightSidebar
        client={client}
        currentUser={currentUser}
        relationships={relationships}
        onEnsureRelationships={ensureRelationships}
        onToggleFollow={handleToggleFollow}
        onToggleBlock={handleToggleBlock}
        onSelectAccount={(acc) => pushRoute({ view: 'profile', account: acc })}
        onOpenFullSearch={(query) => navigateRoot({ view: 'search', query })}
        trends={trendingTopics}
        trendsLoading={trendingLoading}
        hasTrendInstances={trendInstances.length > 0}
        onSelectTrend={(trend) =>
          navigateRoot({ view: 'search', query: `#${trend.name}`, trend })
        }
        onOpenTrending={() => navigateRoot({ view: 'trending' })}
        onOpenSettings={() => navigateRoot({ view: 'settings' })}
      />

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'home' ? 'active' : ''}`}
          onClick={() => navigateRoot({ view: 'home' })}
          aria-label="Startseite"
        >
          <Home size={24} />
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'search' ? 'active' : ''}`}
          onClick={() => navigateRoot({ view: 'search', query: '' })}
          aria-label="Suchen"
        >
          <Search size={24} />
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'trending' ? 'active' : ''}`}
          onClick={() => navigateRoot({ view: 'trending' })}
          aria-label="Trending"
        >
          <TrendingUp size={24} />
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'notifications' ? 'active' : ''}`}
          onClick={() => {
            navigateRoot({ view: 'notifications' });
            void loadNotifications();
          }}
          aria-label={`Mitteilungen${unreadNotifCount > 0 ? `, ${unreadNotifCount} neu` : ''}`}
        >
          <span className="nav-icon-wrap">
            <Bell size={24} />
            {unreadNotifCount > 0 && currentRoute.view !== 'notifications' && (
              <span className="nav-unread-badge" aria-hidden="true">
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'bookmarks' ? 'active' : ''}`}
          onClick={() => {
            navigateRoot({ view: 'bookmarks' });
            void loadBookmarks();
          }}
          aria-label="Lesezeichen"
        >
          <Bookmark size={24} />
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'scheduled' ? 'active' : ''}`}
          onClick={() => {
            navigateRoot({ view: 'scheduled' });
            if (!offlineSettings.enabled) void loadScheduledStatuses();
          }}
          aria-label={
            offlineSettings.enabled
              ? `Postausgang und geplante Beiträge${scheduledBadgeCount > 0 ? `, ${scheduledBadgeCount} Einträge` : ''}`
              : `Geplante Beiträge${scheduledBadgeCount > 0 ? `, ${scheduledBadgeCount} geplant` : ''}`
          }
        >
          <span className="nav-icon-wrap">
            <CalendarClock size={24} />
            {scheduledBadgeCount > 0 && (
              <span className="nav-unread-badge" aria-hidden="true">
                {scheduledBadgeCount > 99 ? '99+' : scheduledBadgeCount}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${
            currentRoute.view === 'profile' && currentRoute.account.id === currentUser.id
              ? 'active'
              : ''
          }`}
          onClick={() => navigateRoot({ view: 'profile', account: currentUser })}
          aria-label="Profil"
        >
          <img src={currentUser.avatar} alt="" className="mobile-nav-avatar" />
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${currentRoute.view === 'settings' ? 'active' : ''}`}
          onClick={() => navigateRoot({ view: 'settings' })}
          aria-label="Einstellungen"
        >
          <Settings size={24} />
        </button>
      </nav>

      {/* Mobile Floating Compose Button */}
      {showMobileFab && (
        <button
          type="button"
          className="mobile-fab"
          onClick={openNewCompose}
          aria-label="Neuen Beitrag verfassen"
        >
          <Feather size={22} />
        </button>
      )}

      {/* Compose / Reply / Edit Modal */}
      {composeModalOpen && (
        <ComposeModal
          client={client}
          currentUser={currentUser}
          maxCharacters={maxCharacters}
          knownHashtags={knownHashtags}
          knownAccounts={knownAccounts}
          offlineMode={offlineSettings.enabled}
          replyTo={replyTarget}
          editStatus={editTarget}
          editScheduledStatus={editScheduledTarget}
          onClose={() => {
            setComposeModalOpen(false);
            setReplyTarget(null);
            setEditTarget(null);
            setEditScheduledTarget(null);
          }}
          onSubmit={async (payload, meta) => {
            await handleCreateStatus(payload, meta);
          }}
          onSubmitEditStatus={handleEditStatus}
          onSubmitEditScheduled={handleEditScheduledStatus}
        />
      )}

      {mobileAccountSwitcherOpen && (
        <AccountSwitcherModal
          sessions={sessionStore.sessions}
          activeKey={activeSessionKey}
          onSwitchAccount={handleSwitchAccount}
          onAddAccount={openAddAccountModal}
          onLogoutAccount={(key) => void handleLogoutAccount(key)}
          onClose={() => setMobileAccountSwitcherOpen(false)}
        />
      )}

      {addAccountModal && (
        <AddAccountModal
          initialInstance={addAccountModal.initialInstance}
          title={addAccountModal.title}
          subtitle={addAccountModal.subtitle}
          showDemoOption={!hasDemoSession && !addAccountModal.initialInstance}
          onAuthenticated={handleAuthenticated}
          onStartDemo={handleStartDemo}
          onClose={() => setAddAccountModal(null)}
        />
      )}

      {updateReady && !isUpdating && (
        <div className="update-banner" role="status" aria-live="polite">
          <span>Neue Version von Frondes verfügbar</span>
          <button
            type="button"
            className="btn-solid"
            style={{ height: 30, padding: '0 12px', fontSize: 13 }}
            onClick={applyUpdate}
          >
            Jetzt aktualisieren
          </button>
        </div>
      )}

      {isUpdating && <PwaUpdateModal />}

      {exitConfirmationDialog}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
