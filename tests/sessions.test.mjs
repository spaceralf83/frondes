import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveSession,
  getQualifiedHandle,
  getSessionKey,
  LEGACY_SESSION_STORAGE_KEY,
  loadSessionStore,
  removeSessionFromStore,
  saveSessionStore,
  SESSIONS_STORAGE_KEY,
  switchSessionInStore,
  updateSessionAccountInStore,
  upsertSessionInStore,
} from '../src/utils/sessions.ts';

function replaceGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
  t.after(() => {
    if (original) {
      Object.defineProperty(globalThis, name, original);
    } else {
      delete globalThis[name];
    }
  });
}

function mockLocalStorage(t) {
  const values = new Map();
  replaceGlobal(t, 'localStorage', {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  });
  return values;
}

function createSession({
  instanceUrl = 'https://mastodon.social',
  id = '1',
  acct = 'alice',
  displayName = 'Alice',
  accessToken = 'token-1',
} = {}) {
  return {
    instanceUrl,
    accessToken,
    clientId: 'client-id',
    clientSecret: 'client-secret',
    isDemo: false,
    account: {
      id,
      username: acct.split('@')[0],
      acct,
      display_name: displayName,
      note: '',
      url: `${instanceUrl}/@${acct}`,
      avatar: 'https://example.org/avatar.png',
      avatar_static: 'https://example.org/avatar.png',
      header: '',
      header_static: '',
      followers_count: 10,
      following_count: 5,
      statuses_count: 20,
      locked: false,
      created_at: '2026-01-01T00:00:00Z',
    },
  };
}

test('migrates legacy single-session storage into multi-account store', (t) => {
  const storage = mockLocalStorage(t);
  const legacy = createSession({ id: '42', acct: 'ralf', instanceUrl: 'https://gts.example.org' });
  storage.set(LEGACY_SESSION_STORAGE_KEY, JSON.stringify(legacy));

  const store = loadSessionStore();
  assert.equal(store.sessions.length, 1);
  assert.equal(store.activeKey, getSessionKey(legacy));
  assert.equal(getActiveSession(store)?.account.id, '42');
  assert.equal(storage.has(LEGACY_SESSION_STORAGE_KEY), false);
  assert.equal(storage.has(SESSIONS_STORAGE_KEY), true);
});

test('upserts, deduplicates, and switches across multiple accounts and instances', () => {
  const a = createSession({ id: '1', acct: 'alice', instanceUrl: 'https://mastodon.social', accessToken: 'tok-a' });
  const b = createSession({ id: '1', acct: 'alice', instanceUrl: 'https://chaos.social', accessToken: 'tok-b' });
  const c = createSession({ id: '2', acct: 'bob', instanceUrl: 'https://mastodon.social', accessToken: 'tok-c' });

  let store = { sessions: [], activeKey: null };
  store = upsertSessionInStore(store, a);
  store = upsertSessionInStore(store, b);
  store = upsertSessionInStore(store, c);

  assert.equal(store.sessions.length, 3);
  assert.equal(store.activeKey, getSessionKey(c));

  // Re-authenticating account A updates token in place without creating a duplicate
  const aRefreshed = createSession({
    id: '1',
    acct: 'alice',
    instanceUrl: 'https://mastodon.social',
    accessToken: 'tok-a-new',
  });
  store = upsertSessionInStore(store, aRefreshed);
  assert.equal(store.sessions.length, 3);
  assert.equal(store.sessions[0].accessToken, 'tok-a-new');
  assert.equal(store.activeKey, getSessionKey(aRefreshed));

  // Switching to B updates activeKey
  store = switchSessionInStore(store, getSessionKey(b));
  assert.equal(getActiveSession(store)?.accessToken, 'tok-b');
});

test('removing active account falls back to next remaining account and clears when empty', (t) => {
  const storage = mockLocalStorage(t);
  const a = createSession({ id: '1', acct: 'alice' });
  const b = createSession({ id: '2', acct: 'bob' });

  let store = upsertSessionInStore(upsertSessionInStore({ sessions: [], activeKey: null }, a), b);
  assert.equal(store.activeKey, getSessionKey(b));

  store = removeSessionFromStore(store, getSessionKey(b));
  assert.equal(store.sessions.length, 1);
  assert.equal(store.activeKey, getSessionKey(a));

  store = removeSessionFromStore(store, getSessionKey(a));
  assert.equal(store.sessions.length, 0);
  assert.equal(store.activeKey, null);

  saveSessionStore(store);
  assert.equal(storage.has(SESSIONS_STORAGE_KEY), false);
});

test('updates account metadata only for matching session key and formats qualified handles', () => {
  const a = createSession({ id: '1', acct: 'alice', instanceUrl: 'https://mastodon.social' });
  const b = createSession({ id: '2', acct: 'bob@chaos.social', instanceUrl: 'https://chaos.social' });
  const store = upsertSessionInStore(upsertSessionInStore({ sessions: [], activeKey: null }, a), b);

  const updated = updateSessionAccountInStore(store, getSessionKey(a), {
    ...a.account,
    display_name: 'Alice Updated',
  });

  assert.equal(updated.sessions[0].account.display_name, 'Alice Updated');
  assert.equal(updated.sessions[1].account.display_name, 'Alice');
  assert.equal(getQualifiedHandle(a), '@alice@mastodon.social');
  assert.equal(getQualifiedHandle(b), '@bob@chaos.social');
});
