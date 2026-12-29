import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidOAuthCallbackState } from '../src/api/oauth.ts';

const redirectPending = { state: 'expected-state-123', isOob: false };
const oobPending = { state: 'oob-state-456', isOob: true };

test('redirect callback requires a matching state', () => {
  assert.equal(isValidOAuthCallbackState(redirectPending, { state: 'expected-state-123' }), true);
  assert.equal(isValidOAuthCallbackState(redirectPending, { state: 'attacker-state' }), false);
});

test('redirect callback without state is rejected (login CSRF)', () => {
  assert.equal(isValidOAuthCallbackState(redirectPending, { state: null }), false);
  assert.equal(isValidOAuthCallbackState(redirectPending, { state: '' }), false);
});

test('pending flow without stored state never accepts a callback', () => {
  assert.equal(isValidOAuthCallbackState({ state: '', isOob: false }, { state: '' }), false);
  assert.equal(isValidOAuthCallbackState({ state: undefined, isOob: false }, { state: null }), false);
});

test('manually pasted codes are only accepted for a pending OOB flow', () => {
  assert.equal(isValidOAuthCallbackState(oobPending, undefined), true);
  assert.equal(isValidOAuthCallbackState(redirectPending, undefined), false);
});

test('redirect callbacks are rejected while an OOB flow is pending', () => {
  assert.equal(isValidOAuthCallbackState(oobPending, { state: 'oob-state-456' }), false);
  assert.equal(isValidOAuthCallbackState(oobPending, { state: null }), false);
});
