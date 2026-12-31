import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createNavigationHistoryState,
  isSameRoute,
  isSentinelPop,
  readNavigationHistoryState,
  restoreRouteStack,
} from '../src/utils/navigation.ts';

const home = { view: 'home' };
const notifications = { view: 'notifications' };
const trending = { view: 'trending' };

test('navigation history state round-trips and rejects unrelated state', () => {
  const state = createNavigationHistoryState(notifications, 1, 2, false);

  assert.deepEqual(readNavigationHistoryState(state), state);
  assert.equal(readNavigationHistoryState(null), null);
  assert.equal(readNavigationHistoryState({}), null);
  assert.equal(readNavigationHistoryState({ ...state, historyIndex: -1 }), null);
  assert.equal(readNavigationHistoryState({ ...state, route: null }), null);
});

test('isSameRoute compares view-specific navigation data', () => {
  assert.equal(isSameRoute(home, { view: 'home' }), true);
  assert.equal(isSameRoute(home, notifications), false);
  assert.equal(
    isSameRoute(
      { view: 'search', query: '#test' },
      { view: 'search', query: '#test' },
    ),
    true,
  );
  assert.equal(
    isSameRoute(
      { view: 'search', query: '#test' },
      { view: 'search', query: '#other' },
    ),
    false,
  );
  assert.equal(
    isSameRoute(
      { view: 'profile', account: { id: '1' } },
      { view: 'profile', account: { id: '1' } },
    ),
    true,
  );
});

test('isSentinelPop only matches the base entry directly below the active sentinel', () => {
  const base = createNavigationHistoryState(home, 0, 0, false);
  const sentinel = createNavigationHistoryState(home, 0, 1, true);

  assert.equal(isSentinelPop(sentinel, base), true);
  assert.equal(isSentinelPop(base, sentinel), false);
  assert.equal(
    isSentinelPop(sentinel, createNavigationHistoryState(home, 0, 0, true)),
    false,
  );
  assert.equal(
    isSentinelPop(sentinel, createNavigationHistoryState(notifications, 1, 0, false)),
    false,
  );
});

test('restoreRouteStack pops to the previous route and preserves its object identity', () => {
  const stack = [home, notifications, trending];
  const restored = restoreRouteStack(stack, { view: 'notifications' }, 1);

  assert.deepEqual(restored, [home, notifications]);
  assert.equal(restored[0], home);
  assert.equal(restored[1], notifications);
});

test('restoreRouteStack supports forward navigation and restores after a reload', () => {
  assert.deepEqual(restoreRouteStack([home], notifications, 1), [home, notifications]);
  assert.deepEqual(restoreRouteStack([home], trending, 3), [home, trending]);
});
