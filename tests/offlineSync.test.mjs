import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkInternetConnection,
  fetchLatestStatuses,
  publishOutboxItem,
} from '../src/utils/offlineSync.ts';

test('checkInternetConnection blocks sync before any request when browser is offline', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{}');
  };
  const client = { instanceUrl: 'https://example.org', isDemo: false };

  await assert.rejects(
    checkInternetConnection(client, { online: false }),
    /Keine Internetverbindung/,
  );
  assert.equal(calls, 0);
});

test('checkInternetConnection performs an uncached unauthenticated instance request', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls += 1;
    assert.equal(String(input), 'https://example.org/api/v1/instance');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.credentials, 'omit');
    assert.ok(init?.signal instanceof AbortSignal);
    return new Response('{}', { status: 200 });
  };
  const client = { instanceUrl: 'https://example.org/', isDemo: false };

  await checkInternetConnection(client, { online: true });
  assert.equal(calls, 1);

  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  await assert.rejects(
    checkInternetConnection(client, { online: true }),
    /Keine Internetverbindung/,
  );

  globalThis.fetch = async () => new Response('unavailable', { status: 503 });
  await assert.rejects(
    checkInternetConnection(client, { online: true }),
    /Keine Internetverbindung/,
  );
});

test('checkInternetConnection does not require a server request in demo mode', async () => {
  await checkInternetConnection(
    { instanceUrl: 'https://demo.invalid', isDemo: true },
    { online: true },
  );
});

test('fetchLatestStatuses paginates until the configured cache limit', async () => {
  const calls = [];
  const client = {
    async getHomeTimeline(maxId, limit) {
      calls.push({ maxId, limit });
      if (!maxId) {
        return {
          items: [{ id: 'new' }, { id: 'middle' }],
          nextMaxId: 'middle',
        };
      }
      return { items: [{ id: 'old' }], nextMaxId: null };
    },
  };

  const result = await fetchLatestStatuses(client, 3);
  assert.deepEqual(result.map((status) => status.id), ['new', 'middle', 'old']);
  assert.deepEqual(calls, [
    { maxId: undefined, limit: 3 },
    { maxId: 'middle', limit: 1 },
  ]);
});

test('fetchLatestStatuses stops on a repeated pagination cursor', async () => {
  let calls = 0;
  const client = {
    async getHomeTimeline() {
      calls += 1;
      return { items: [{ id: `status-${calls}` }], nextMaxId: 'same-cursor' };
    },
  };

  const result = await fetchLatestStatuses(client, 10);
  assert.equal(calls, 2);
  assert.equal(result.length, 2);
});

test('publishOutboxItem uploads new media and preserves media order', async () => {
  const uploads = [];
  let createdPayload;
  const client = {
    async uploadMedia(file, description) {
      uploads.push({ name: file.name, type: file.type, description, text: await file.text() });
      return { id: 'uploaded-1', url: 'https://media.example/uploaded.jpg' };
    },
    async createStatus(payload) {
      createdPayload = payload;
      return { id: 'created-1' };
    },
  };
  const item = {
    id: 'outbox-1',
    sessionKey: 'session',
    createdAt: '2026-01-01T00:00:00.000Z',
    payload: { status: 'Offline post', visibility: 'unlisted', media_ids: ['ignored'] },
    media: [
      { kind: 'existing', mediaId: 'existing-1' },
      {
        kind: 'new',
        id: 'new-1',
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        blob: new Blob(['image-data'], { type: 'image/jpeg' }),
        description: '  Alt text  ',
      },
    ],
  };

  const created = await publishOutboxItem(client, item);
  assert.equal(created.id, 'created-1');
  assert.deepEqual(uploads, [
    {
      name: 'photo.jpg',
      type: 'image/jpeg',
      description: 'Alt text',
      text: 'image-data',
    },
  ]);
  assert.deepEqual(createdPayload.media_ids, ['existing-1', 'uploaded-1']);
  assert.equal(createdPayload.status, 'Offline post');
  assert.equal(createdPayload.visibility, 'unlisted');
  assert.equal(createdPayload.scheduled_at, undefined);
  assert.equal(createdPayload.idempotencyKey, 'outbox-1');
});
