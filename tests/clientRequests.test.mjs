import test from 'node:test';
import assert from 'node:assert/strict';
import { MastodonClient } from '../src/api/client.ts';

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

function createClient() {
  return new MastodonClient({
    instanceUrl: 'https://social.example',
    accessToken: 'secret',
  });
}

test('API methods forward abort signals to fetch', async (t) => {
  const calls = [];
  replaceGlobal(t, 'fetch', async (input, init) => {
    const url = String(input);
    calls.push({ url, signal: init?.signal });
    if (url.includes('/api/v2/search')) {
      return new Response(JSON.stringify({ accounts: [], statuses: [], hashtags: [] }), {
        status: 200,
      });
    }
    return new Response('[]', { status: 200 });
  });

  const client = createClient();
  const controller = new AbortController();
  const { signal } = controller;
  await client.getHomeTimeline(undefined, 20, undefined, signal);
  await client.getNotifications(undefined, undefined, 25, undefined, signal);
  await client.search('alice', 'accounts', true, 20, signal);
  await client.getRelationships(['1'], signal);
  await client.searchHashtags('tag', 10, signal);
  await client.searchAccounts('alice', 10, signal);
  await client.getScheduledStatuses(undefined, 20, signal);
  await client.getBookmarks(undefined, 20, signal);

  assert.equal(calls.length, 8);
  for (const call of calls) {
    assert.equal(call.signal, signal, call.url);
  }
});

test('aborted instance lookup does not fall back to a second request', async (t) => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  replaceGlobal(t, 'fetch', async () => {
    calls += 1;
    throw controller.signal.reason;
  });

  const client = createClient();
  await assert.rejects(
    client.getInstanceInfo(controller.signal),
    (error) => error === controller.signal.reason,
  );
  assert.equal(calls, 1);
});

test('createStatus sends the outbox idempotency key as a header only', async (t) => {
  let request;
  replaceGlobal(t, 'fetch', async (input, init) => {
    request = { url: String(input), init };
    return new Response(JSON.stringify({ id: 'status-1' }), { status: 200 });
  });

  const client = createClient();
  await client.createStatus({ status: 'Offline post', idempotencyKey: 'outbox-1' });

  assert.equal(request.url, 'https://social.example/api/v1/statuses');
  assert.equal(new Headers(request.init.headers).get('Idempotency-Key'), 'outbox-1');
  assert.equal(JSON.parse(request.init.body).idempotencyKey, undefined);
});
