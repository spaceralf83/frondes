import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateTrends,
  fetchAggregatedTrends,
  fetchTagTimelines,
} from '../src/api/trends.ts';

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

function tag(name, uses, accounts, day = '1') {
  return {
    name,
    url: `https://one.example/tags/${name.toLowerCase()}`,
    history: [{ day, uses: String(uses), accounts: String(accounts) }],
  };
}

test('aggregates hashtags case-insensitively and ranks them by total uses', () => {
  const trends = aggregateTrends([
    {
      instanceUrl: 'https://one.example',
      tags: [
        {
          ...tag('Fediverse', 10, 4),
          history: [
            { day: '1', uses: '10', accounts: '4' },
            { day: '2', uses: '5', accounts: '2' },
          ],
        },
        tag('React', 7, 3),
      ],
    },
    {
      instanceUrl: 'https://two.example',
      tags: [tag('fediverse', 20, 8), tag('Mastodon', 50, 20)],
    },
  ]);

  assert.deepEqual(
    trends.map((trend) => trend.name),
    ['Mastodon', 'Fediverse', 'React'],
  );
  assert.equal(trends[1].uses, 35);
  assert.equal(trends[1].accounts, 14);
  assert.equal(trends[1].sources.length, 2);
  assert.deepEqual(
    trends[1].sources.map((source) => source.instanceUrl),
    ['https://one.example', 'https://two.example'],
  );
});

test('keeps API order when trends have no usage history', () => {
  const trends = aggregateTrends([
    {
      instanceUrl: 'https://one.example',
      tags: [
        { name: 'First', url: 'https://one.example/tags/first' },
        { name: 'Second', url: 'https://one.example/tags/second' },
      ],
    },
  ]);

  assert.deepEqual(
    trends.map((trend) => trend.name),
    ['First', 'Second'],
  );
  assert.equal(trends[0].uses, 0);
});

test('returns successful instance trends alongside per-instance errors', async (t) => {
  const requests = [];
  replaceGlobal(t, 'fetch', async (url) => {
    requests.push(String(url));
    if (String(url).startsWith('https://broken.example/')) {
      return new Response('unavailable', { status: 503 });
    }
    return Response.json([tag('Fediverse', 12, 5)]);
  });

  const result = await fetchAggregatedTrends([
    'https://one.example',
    'https://broken.example',
  ]);

  assert.equal(requests.length, 2);
  assert.equal(result.trends.length, 1);
  assert.equal(result.trends[0].name, 'Fediverse');
  assert.equal(result.trends[0].uses, 12);
  assert.deepEqual(result.errors, [
    { instanceUrl: 'https://broken.example', message: 'HTTP 503' },
  ]);
  assert.equal(typeof result.fetchedAt, 'number');
});

test('merges external tag timelines with source labels, sorting, and deduplication', async (t) => {
  const requests = [];
  const makeStatus = (id, createdAt, uri) => ({
    id,
    created_at: createdAt,
    uri,
    url: uri,
    reblog: null,
    account: { id: `account-${id}` },
  });
  const sharedUri = 'https://remote.example/statuses/shared';

  replaceGlobal(t, 'fetch', async (url) => {
    const requestUrl = String(url);
    requests.push(requestUrl);
    if (requestUrl.startsWith('https://one.example/')) {
      return Response.json([
        makeStatus('shared', '2025-01-01T00:00:00Z', sharedUri),
        makeStatus('one-new', '2025-01-03T00:00:00Z', 'https://remote.example/statuses/one-new'),
      ]);
    }
    if (requestUrl.startsWith('https://two.example/')) {
      return Response.json([
        makeStatus('two-shared', '2025-01-02T00:00:00Z', sharedUri),
        makeStatus('two-new', '2025-01-04T00:00:00Z', 'https://remote.example/statuses/two-new'),
      ]);
    }
    return new Response('unavailable', { status: 503 });
  });

  const result = await fetchTagTimelines(
    ['https://one.example', 'https://two.example', 'https://broken.example'],
    '#Hello World',
  );

  assert.equal(requests.length, 3);
  assert.equal(
    requests.every((url) => url.includes('/api/v1/timelines/tag/Hello%20World?limit=20')),
    true,
  );
  assert.deepEqual(
    result.statuses.map((item) => item.status.id),
    ['two-new', 'one-new', 'shared'],
  );
  assert.equal(result.statuses[2].sourceInstanceUrl, 'https://one.example');
  assert.deepEqual(result.errors, [
    { instanceUrl: 'https://broken.example', message: 'HTTP 503' },
  ]);
});
