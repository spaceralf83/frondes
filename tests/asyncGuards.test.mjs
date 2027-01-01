import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAccountRequestGuard,
  getOrCreateSingleFlight,
  isAbortError,
} from '../src/utils/asyncGuards.ts';

test('account request guard rejects key and epoch changes', () => {
  let currentKey = 'account-a';
  let currentEpoch = 1;
  const isCurrent = createAccountRequestGuard(
    'account-a',
    1,
    () => currentKey,
    () => currentEpoch,
  );

  assert.equal(isCurrent(), true);
  currentKey = 'account-b';
  assert.equal(isCurrent(), false);
  currentKey = 'account-a';
  currentEpoch = 2;
  assert.equal(isCurrent(), false);
});

test('single flight reuses the promise only for the same key', async () => {
  let creations = 0;
  const create = () => {
    creations += 1;
    return Promise.resolve(creations);
  };

  const first = getOrCreateSingleFlight(null, 'callback', create);
  const duplicate = getOrCreateSingleFlight(first, 'callback', create);
  assert.equal(duplicate, first);
  assert.equal(await duplicate.promise, 1);
  assert.equal(creations, 1);

  const next = getOrCreateSingleFlight(first, 'next-callback', create);
  assert.notEqual(next, first);
  assert.equal(await next.promise, 2);
  assert.equal(creations, 2);
});

test('abort errors are distinguished from other failures', () => {
  assert.equal(isAbortError(new DOMException('aborted', 'AbortError')), true);
  assert.equal(isAbortError(new Error('network')), false);
  assert.equal(isAbortError(null), false);
});
