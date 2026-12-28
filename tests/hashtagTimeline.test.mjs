import test from 'node:test';
import assert from 'node:assert/strict';
import { MastodonClient } from '../src/api/client.ts';
import {
  extractClickedHashtag,
  extractPosterInstanceUrl,
  getHashtagTimelineInstances,
  mergeHashtagTimeline,
} from '../src/utils/hashtagTimeline.ts';

test('extractClickedHashtag detects Mastodon hashtag links and preserves CamelCase', () => {
  const tag = extractClickedHashtag(
    {
      href: 'https://chaos.social/tags/fediversetips',
      text: '#FediverseTips',
      classList: ['mention', 'hashtag'],
      rel: 'noopener noreferrer',
    },
    [{ name: 'fediversetips', url: 'https://chaos.social/tags/fediversetips' }],
  );

  assert.equal(tag, 'FediverseTips');
});

test('extractClickedHashtag detects Pleroma/Misskey tag URLs without hashtag class', () => {
  const tag = extractClickedHashtag({
    href: 'https://pleroma.example/tag/GoToSocial',
    text: '#GoToSocial',
    classList: [],
    rel: 'noopener noreferrer',
  });

  assert.equal(tag, 'GoToSocial');
});

test('extractClickedHashtag detects links matching status.tags by text even with custom href', () => {
  const tag = extractClickedHashtag(
    {
      href: 'https://gotosocial.org',
      text: '#GoToSocial',
      classList: [],
      rel: 'noopener noreferrer',
    },
    [{ name: 'GoToSocial', url: 'https://chaos.social/tags/gotosocial' }],
  );

  assert.equal(tag, 'GoToSocial');
});

test('extractClickedHashtag ignores mentions, regular URLs, and non-hashtag # links', () => {
  assert.equal(
    extractClickedHashtag({
      href: 'https://chaos.social/@lena',
      text: '@lena',
      classList: ['u-url', 'mention'],
      rel: 'noopener noreferrer',
    }),
    null,
  );

  assert.equal(
    extractClickedHashtag({
      href: 'https://example.com/docs#section',
      text: 'https://example.com/docs#section',
      classList: [],
      rel: 'noopener noreferrer',
    }),
    null,
  );

  assert.equal(
    extractClickedHashtag({
      href: 'https://github.com/org/repo/issues/123',
      text: '#123',
      classList: [],
      rel: 'noopener noreferrer',
    }),
    null,
  );
});

test('extractPosterInstanceUrl unwraps reblogs and prefers poster account origin', () => {
  const status = {
    url: 'https://booster.example/@booster/1',
    uri: 'https://booster.example/@booster/1',
    account: {
      acct: 'booster@booster.example',
      url: 'https://booster.example/@booster',
    },
    reblog: {
      url: 'https://chaos.social/@lena/99',
      uri: 'https://chaos.social/@lena/99',
      account: {
        acct: 'lena@chaos.social',
        url: 'https://chaos.social/@lena',
      },
      reblog: null,
    },
  };

  assert.equal(
    extractPosterInstanceUrl(status, 'mastodon.social', 'https://other.example/tags/foo'),
    'https://chaos.social',
  );
});

test('extractPosterInstanceUrl falls back to acct domain, sourceServer, or hashtag href', () => {
  assert.equal(
    extractPosterInstanceUrl({
      url: null,
      uri: '',
      account: { acct: 'alice@hessen.social', url: '' },
      reblog: null,
    }),
    'https://hessen.social',
  );

  assert.equal(
    extractPosterInstanceUrl(
      {
        url: null,
        uri: '',
        account: { acct: 'alice', url: '' },
        reblog: null,
      },
      'mastodon.online',
    ),
    'https://mastodon.online',
  );

  assert.equal(
    extractPosterInstanceUrl(
      {
        url: null,
        uri: '',
        account: { acct: 'alice', url: 'http://insecure.example/@alice' },
        reblog: null,
      },
      undefined,
      'https://safe.example/tags/fediverse',
    ),
    'https://safe.example',
  );
});

test('getHashtagTimelineInstances combines poster server and configured servers without duplicates or own server', () => {
  const result = getHashtagTimelineInstances(
    [
      'https://mastodon.social',
      'https://own.example',
      'https://chaos.social',
      'https://mstdn.social',
    ],
    'https://own.example',
    'https://chaos.social',
  );

  assert.deepEqual(result, [
    'https://chaos.social',
    'https://mastodon.social',
    'https://mstdn.social',
  ]);
});

test('getHashtagTimelineInstances excludes poster server when it matches own server', () => {
  const result = getHashtagTimelineInstances(
    ['https://mastodon.social'],
    'https://own.example',
    'https://own.example',
  );

  assert.deepEqual(result, ['https://mastodon.social']);
});

test('mergeHashtagTimeline merges chronologically and prefers local federated copies over external duplicates', () => {
  const localStatuses = [
    {
      id: 'local-1',
      created_at: '2026-04-01T12:00:00.000Z',
      uri: 'https://chaos.social/@lena/100',
      url: 'https://chaos.social/@lena/100',
      reblog: null,
    },
    {
      id: 'local-2',
      created_at: '2026-04-01T10:00:00.000Z',
      uri: 'https://own.example/@me/200',
      url: 'https://own.example/@me/200',
      reblog: null,
    },
  ];

  const externalStatuses = [
    {
      sourceInstanceUrl: 'https://chaos.social',
      status: {
        id: 'ext-dup',
        created_at: '2026-04-01T12:00:00.000Z',
        uri: 'https://chaos.social/@lena/100/',
        url: 'https://chaos.social/@lena/100',
        reblog: null,
      },
    },
    {
      sourceInstanceUrl: 'https://mastodon.social',
      status: {
        id: 'ext-new',
        created_at: '2026-04-01T13:00:00.000Z',
        uri: 'https://mastodon.social/@bob/300',
        url: 'https://mastodon.social/@bob/300',
        reblog: null,
      },
    },
    {
      sourceInstanceUrl: 'https://mstdn.social',
      status: {
        id: 'ext-mid',
        created_at: '2026-04-01T11:00:00.000Z',
        uri: 'https://mstdn.social/@carol/400',
        url: 'https://mstdn.social/@carol/400',
        reblog: null,
      },
    },
  ];

  const merged = mergeHashtagTimeline(localStatuses, externalStatuses);

  assert.deepEqual(
    merged.map((entry) =>
      entry.kind === 'local'
        ? `local:${entry.status.id}`
        : `external:${entry.item.status.id}`,
    ),
    ['external:ext-new', 'local:local-1', 'external:ext-mid', 'local:local-2'],
  );
});

test('MastodonClient.getTagTimeline queries the authenticated tag timeline endpoint', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), headers: init?.headers });
    return new Response(JSON.stringify([{ id: 'tag-1', content: '<p>#Fedi</p>' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const client = new MastodonClient({
      instanceUrl: 'https://own.example',
      accessToken: 'secret-token',
    });
    const page = await client.getTagTimeline('#FediÜ', undefined, 15);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].id, 'tag-1');
    assert.equal(requests.length, 1);
    assert.equal(
      requests[0].url,
      'https://own.example/api/v1/timelines/tag/Fedi%C3%9C?limit=15',
    );
    assert.equal(
      new Headers(requests[0].headers).get('Authorization'),
      'Bearer secret-token',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
