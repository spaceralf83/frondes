import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_UPDATE_RELOAD_DELAY_MS,
  createPwaUpdateController,
  MANUAL_UPDATE_RELOAD_DELAY_MS,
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
