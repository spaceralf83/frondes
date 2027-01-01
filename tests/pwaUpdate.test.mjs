import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_UPDATE_RELOAD_DELAY_MS,
  buildCacheBustedUrl,
  clearAppShellCaches,
  clearReloadAttempt,
  createPwaUpdateController,
  fetchRemoteBuildId,
  hasRecentReloadAttempt,
  MANUAL_UPDATE_RELOAD_DELAY_MS,
  recordReloadAttempt,
  RELOAD_GUARD_WINDOW_MS,
  stripCacheBusterFromUrl,
} from '../src/utils/pwaUpdate.ts';

function createFakeTimers() {
  let nextId = 1;
  const scheduled = new Map();

  return {
    scheduled,
    scheduleTimer(callback, delayMs) {
      const id = nextId++;
      scheduled.set(id, { callback, delayMs });
      return id;
    },
    clearTimer(id) {
      scheduled.delete(id);
    },
    flushAll() {
      for (const [id, entry] of [...scheduled.entries()]) {
        scheduled.delete(id);
        entry.callback();
      }
    },
  };
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('ignores the initial service worker installation without showing modal or reloading', () => {
  const timers = createFakeTimers();
  let readyCount = 0;
  let updatingCount = 0;
  let reloadCount = 0;

  const controller = createPwaUpdateController({
    hasInitialController: false,
    isUserTypingDraft: () => false,
    onUpdateReady: () => {
      readyCount += 1;
    },
    onUpdating: () => {
      updatingCount += 1;
    },
    reload: () => {
      reloadCount += 1;
    },
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  controller.handleControllerChange();
  assert.equal(readyCount, 0);
  assert.equal(updatingCount, 0);
  assert.equal(reloadCount, 0);
  assert.equal(timers.scheduled.size, 0);

  // Subsequent controllerchange represents an actual update
  controller.handleControllerChange();
  assert.equal(updatingCount, 1);
  assert.equal(reloadCount, 0);
  assert.equal(timers.scheduled.size, 1);
  const [timer] = [...timers.scheduled.values()];
  assert.equal(timer.delayMs, AUTO_UPDATE_RELOAD_DELAY_MS);

  timers.flushAll();
  assert.equal(reloadCount, 1);
});

test('shows updating notice before automatically reloading when not typing a draft', () => {
  const timers = createFakeTimers();
  const events = [];

  const controller = createPwaUpdateController({
    hasInitialController: true,
    isUserTypingDraft: () => false,
    onUpdateReady: () => events.push('ready'),
    onUpdating: () => events.push('updating'),
    reload: () => events.push('reload'),
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  controller.handleControllerChange();
  // Duplicate controllerchange events must not schedule another reload
  controller.handleControllerChange();

  assert.deepEqual(events, ['updating']);
  assert.equal(timers.scheduled.size, 1);
  assert.equal([...timers.scheduled.values()][0].delayMs, AUTO_UPDATE_RELOAD_DELAY_MS);

  timers.flushAll();
  assert.deepEqual(events, ['updating', 'reload']);
});

test('defers reload while typing a draft and shows updating modal on manual apply', () => {
  const timers = createFakeTimers();
  const events = [];

  const controller = createPwaUpdateController({
    hasInitialController: true,
    isUserTypingDraft: () => true,
    onUpdateReady: () => events.push('ready'),
    onUpdating: () => events.push('updating'),
    reload: () => events.push('reload'),
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  controller.handleControllerChange();
  assert.deepEqual(events, ['ready']);
  assert.equal(timers.scheduled.size, 0);

  controller.applyUpdate();
  // Repeated clicks must be ignored
  controller.applyUpdate();
  assert.deepEqual(events, ['ready', 'updating']);
  assert.equal(timers.scheduled.size, 1);
  assert.equal([...timers.scheduled.values()][0].delayMs, MANUAL_UPDATE_RELOAD_DELAY_MS);

  timers.flushAll();
  assert.deepEqual(events, ['ready', 'updating', 'reload']);
});

test('cancels a pending reload timer on dispose', () => {
  const timers = createFakeTimers();
  let reloadCount = 0;

  const controller = createPwaUpdateController({
    hasInitialController: true,
    isUserTypingDraft: () => false,
    onUpdateReady: () => {},
    onUpdating: () => {},
    reload: () => {
      reloadCount += 1;
    },
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  controller.handleControllerChange();
  assert.equal(timers.scheduled.size, 1);

  controller.dispose();
  assert.equal(timers.scheduled.size, 0);
  timers.flushAll();
  assert.equal(reloadCount, 0);
});

test('buildCacheBustedUrl and stripCacheBusterFromUrl preserve path, params, and hash', () => {
  const busted = buildCacheBustedUrl(
    'https://frondes.example/profile?view=notifications#top',
    'abc123-42',
  );
  assert.equal(
    busted,
    'https://frondes.example/profile?view=notifications&_v=abc123-42#top',
  );

  assert.equal(
    stripCacheBusterFromUrl(busted),
    '/profile?view=notifications#top',
  );
  assert.equal(
    stripCacheBusterFromUrl('https://frondes.example/?_v=abc123-42'),
    '/',
  );
  assert.equal(
    stripCacheBusterFromUrl('https://frondes.example/profile?view=notifications'),
    null,
  );
});

test('reload guard prevents rapid repeat auto-reloads for the same buildId', () => {
  const storage = createMemoryStorage();
  const baseTime = 1_700_000_000_000;

  assert.equal(hasRecentReloadAttempt(storage, 'build-2', baseTime), false);
  recordReloadAttempt(storage, 'build-2', baseTime);

  assert.equal(hasRecentReloadAttempt(storage, 'build-2', baseTime + 5_000), true);
  assert.equal(hasRecentReloadAttempt(storage, 'build-3', baseTime + 5_000), false);
  assert.equal(
    hasRecentReloadAttempt(storage, 'build-2', baseTime + RELOAD_GUARD_WINDOW_MS),
    false,
  );

  // Clearing with a mismatched buildId keeps the guard intact
  clearReloadAttempt(storage, 'build-1');
  assert.equal(hasRecentReloadAttempt(storage, 'build-2', baseTime + 5_000), true);

  // Clearing once running the target build removes the guard
  clearReloadAttempt(storage, 'build-2');
  assert.equal(hasRecentReloadAttempt(storage, 'build-2', baseTime + 5_000), false);
});

test('fetchRemoteBuildId requests version.json with cache-busting query and no-store', async () => {
  let seenUrl = '';
  let seenInit;

  const buildId = await fetchRemoteBuildId({
    now: () => 123456789,
    fetchFn: async (url, init) => {
      seenUrl = String(url);
      seenInit = init;
      return new Response(JSON.stringify({ buildId: '  sha123-99  ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(seenUrl, '/version.json?_cb=123456789');
  assert.equal(seenInit?.cache, 'no-store');
  assert.equal(buildId, 'sha123-99');

  const failed = await fetchRemoteBuildId({
    fetchFn: async () => new Response('Not Found', { status: 404 }),
  });
  assert.equal(failed, null);
});

test('clearAppShellCaches removes workbox precaches while preserving unrelated caches', async () => {
  const deleted = [];
  const fakeCaches = {
    async keys() {
      return [
        'workbox-precache-v2-https://frondes.example/',
        'frondes-other-engine-v1',
        'frondes-other-models-v1',
      ];
    },
    async delete(name) {
      deleted.push(name);
      return true;
    },
  };

  await clearAppShellCaches(fakeCaches);
  assert.deepEqual(deleted, ['workbox-precache-v2-https://frondes.example/']);
});

test('handleVersionMismatch reloads automatically with remote buildId and ignores dev/same build', () => {
  const timers = createFakeTimers();
  const reloads = [];
  let readyCount = 0;

  const controller = createPwaUpdateController({
    hasInitialController: false,
    currentBuildId: 'build-1',
    isUserTypingDraft: () => false,
    onUpdateReady: () => {
      readyCount += 1;
    },
    onUpdating: () => {},
    reload: (targetBuildId) => {
      reloads.push(targetBuildId);
    },
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  // Same build or empty buildId must be ignored
  controller.handleVersionMismatch('build-1');
  controller.handleVersionMismatch('   ');
  assert.equal(timers.scheduled.size, 0);
  assert.equal(readyCount, 0);

  // Newer remote build triggers scheduled reload with targetBuildId
  controller.handleVersionMismatch('build-2');
  assert.equal(timers.scheduled.size, 1);
  timers.flushAll();
  assert.deepEqual(reloads, ['build-2']);
});

test('handleVersionMismatch falls back to manual banner when recent reload guard is active', () => {
  const timers = createFakeTimers();
  const events = [];
  const reloads = [];

  const controller = createPwaUpdateController({
    hasInitialController: true,
    currentBuildId: 'build-1',
    hasRecentReloadAttempt: (target) => target === 'build-2',
    isUserTypingDraft: () => false,
    onUpdateReady: () => events.push('ready'),
    onUpdating: () => events.push('updating'),
    reload: (targetBuildId) => reloads.push(targetBuildId),
    scheduleTimer: timers.scheduleTimer,
    clearTimer: timers.clearTimer,
  });

  controller.handleVersionMismatch('build-2');
  assert.deepEqual(events, ['ready']);
  assert.equal(timers.scheduled.size, 0);

  // User can still manually trigger reload with the pending buildId
  controller.applyUpdate();
  timers.flushAll();
  assert.deepEqual(events, ['ready', 'updating']);
  assert.deepEqual(reloads, ['build-2']);
});
