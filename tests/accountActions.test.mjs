import test from 'node:test';
import assert from 'node:assert/strict';
import {
  removeAccountStatuses,
  resolveBlockTap,
  resolveFollowTap,
} from '../src/utils/accountActions.ts';

test('resolveFollowTap follows immediately when not following and clears armed state', () => {
  assert.deepEqual(resolveFollowTap(false, null), {
    nextArmed: null,
    execute: 'follow',
  });
  assert.deepEqual(resolveFollowTap(false, 'block'), {
    nextArmed: null,
    execute: 'follow',
  });
});

test('resolveFollowTap requires two taps to unfollow', () => {
  const firstTap = resolveFollowTap(true, null);
  assert.deepEqual(firstTap, {
    nextArmed: 'unfollow',
    execute: null,
  });

  const secondTap = resolveFollowTap(true, firstTap.nextArmed);
  assert.deepEqual(secondTap, {
    nextArmed: null,
    execute: 'unfollow',
  });
});

test('resolveFollowTap switches from armed block to armed unfollow without executing', () => {
  assert.deepEqual(resolveFollowTap(true, 'block'), {
    nextArmed: 'unfollow',
    execute: null,
  });
});

test('resolveBlockTap requires two taps to block an account', () => {
  const firstTap = resolveBlockTap(false, null);
  assert.deepEqual(firstTap, {
    nextArmed: 'block',
    execute: null,
  });

  const secondTap = resolveBlockTap(false, firstTap.nextArmed);
  assert.deepEqual(secondTap, {
    nextArmed: null,
    execute: 'block',
  });
});

test('resolveBlockTap requires two taps to unblock a blocked account', () => {
  const firstTap = resolveBlockTap(true, null);
  assert.deepEqual(firstTap, {
    nextArmed: 'unblock',
    execute: null,
  });

  const secondTap = resolveBlockTap(true, firstTap.nextArmed);
  assert.deepEqual(secondTap, {
    nextArmed: null,
    execute: 'unblock',
  });
});

test('resolveBlockTap switches from armed unfollow to armed block without executing', () => {
  assert.deepEqual(resolveBlockTap(false, 'unfollow'), {
    nextArmed: 'block',
    execute: null,
  });
});

test('removeAccountStatuses filters direct posts and boosts involving the blocked account', () => {
  const statuses = [
    { id: '1', account: { id: 'acc-2' }, reblog: null },
    { id: '2', account: { id: 'acc-3' }, reblog: null },
    { id: '3', account: { id: 'acc-4' }, reblog: { id: '3-orig', account: { id: 'acc-2' } } },
    { id: '4', account: { id: 'acc-2' }, reblog: { id: '4-orig', account: { id: 'acc-3' } } },
  ];

  assert.deepEqual(
    removeAccountStatuses(statuses, 'acc-2').map((status) => status.id),
    ['2'],
  );
});
