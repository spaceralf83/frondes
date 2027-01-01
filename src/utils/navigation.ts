import type { AggregatedTrend } from '../api/trends';
import type { FollowListTab } from '../components/FollowListView';
import type { Account, Status } from '../types/mastodon';
import type { HashtagTimelineContext } from './hashtagTimeline';

export type Route =
  | { view: 'home' }
  | { view: 'notifications' }
  | { view: 'trending' }
  | { view: 'settings' }
  | { view: 'bookmarks' }
  | { view: 'scheduled' }
  | {
      view: 'search';
      query: string;
      trend?: AggregatedTrend;
      hashtagContext?: HashtagTimelineContext;
    }
  | { view: 'profile'; account: Account }
  | { view: 'follows'; account: Account; tab: FollowListTab }
  | { view: 'thread'; status: Status };

export interface NavigationHistoryState {
  frondesNavigation: true;
  historyIndex: number;
  routeIndex: number;
  route: Route;
  sentinel: boolean;
}

export function createNavigationHistoryState(
  route: Route,
  routeIndex: number,
  historyIndex: number,
  sentinel: boolean,
): NavigationHistoryState {
  return {
    frondesNavigation: true,
    historyIndex,
    routeIndex,
    route,
    sentinel,
  };
}

export function readNavigationHistoryState(
  value: unknown,
): NavigationHistoryState | null {
  if (!value || typeof value !== 'object') return null;
  const state = value as Partial<NavigationHistoryState>;
  if (
    state.frondesNavigation !== true ||
    !Number.isInteger(state.historyIndex) ||
    !Number.isInteger(state.routeIndex) ||
    (state.historyIndex ?? -1) < 0 ||
    (state.routeIndex ?? -1) < 0 ||
    typeof state.sentinel !== 'boolean' ||
    !state.route ||
    typeof state.route.view !== 'string'
  ) {
    return null;
  }
  return state as NavigationHistoryState;
}

export function isSameRoute(a: Route, b: Route): boolean {
  if (a.view !== b.view) return false;
  switch (a.view) {
    case 'search':
      return (
        b.view === 'search' &&
        a.query === b.query &&
        a.trend?.name === b.trend?.name &&
        a.hashtagContext?.name === b.hashtagContext?.name &&
        a.hashtagContext?.posterInstanceUrl === b.hashtagContext?.posterInstanceUrl
      );
    case 'profile':
      return b.view === 'profile' && a.account.id === b.account.id;
    case 'follows':
      return (
        b.view === 'follows' &&
        a.account.id === b.account.id &&
        a.tab === b.tab
      );
    case 'thread':
      return b.view === 'thread' && a.status.id === b.status.id;
    default:
      return true;
  }
}

export function isSentinelPop(
  current: NavigationHistoryState | null,
  target: NavigationHistoryState,
): boolean {
  return Boolean(
    current?.sentinel &&
      !target.sentinel &&
      target.historyIndex === current.historyIndex - 1 &&
      target.routeIndex === current.routeIndex &&
      isSameRoute(current.route, target.route),
  );
}

export function restoreRouteStack(
  currentStack: Route[],
  targetRoute: Route,
  targetIndex: number,
): Route[] {
  const safeIndex = Math.max(0, targetIndex);
  if (safeIndex >= currentStack.length) {
    return [...currentStack, targetRoute];
  }

  const existingRoute = currentStack[safeIndex];
  const restoredRoute =
    existingRoute && isSameRoute(existingRoute, targetRoute)
      ? existingRoute
      : targetRoute;
  return [...currentStack.slice(0, safeIndex), restoredRoute];
}
