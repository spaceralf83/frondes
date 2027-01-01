import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectCachedMediaUrls,
  createOutboxItem,
  DEFAULT_CACHED_STATUSES,
  localizeScheduledStatus,
  localizeStatus,
  MAX_CACHED_STATUSES,
  mergeAndTrimStatuses,
  normalizeMaxCachedStatuses,
  parseOfflineSettings,
  sortOutboxItems,
} from '../src/utils/offline.ts';

function makeStatus(id, createdAt) {
  return {
    id,
    created_at: createdAt,
    account: {
      id: `account-${id}`,
      avatar: `https://media.example/avatar-${id}.png`,
      avatar_static: `https://media.example/avatar-static-${id}.png`,
      header: '',
      header_static: '',
      emojis: [],
    },
    emojis: [],
    media_attachments: [],
    reblog: null,
  };
}

test('offline settings are validated and cache limits are clamped', () => {
  assert.deepEqual(parseOfflineSettings(null), {
    enabled: false,
    maxCachedStatuses: DEFAULT_CACHED_STATUSES,
  });
  assert.deepEqual(parseOfflineSettings('{invalid'), {
    enabled: false,
    maxCachedStatuses: DEFAULT_CACHED_STATUSES,
  });
  assert.deepEqual(
    parseOfflineSettings(JSON.stringify({ enabled: true, maxCachedStatuses: 75 })),
    { enabled: true, maxCachedStatuses: 75 },
  );
  assert.equal(normalizeMaxCachedStatuses(0), 1);
  assert.equal(normalizeMaxCachedStatuses(100000), MAX_CACHED_STATUSES);
  assert.equal(normalizeMaxCachedStatuses('not-a-number'), DEFAULT_CACHED_STATUSES);
  assert.equal(normalizeMaxCachedStatuses(10.6), 11);
});

test('mergeAndTrimStatuses deduplicates, sorts newest first and evicts oldest', () => {
  const oldest = makeStatus('old', '2026-01-01T00:00:00.000Z');
  const middle = { ...makeStatus('middle', '2026-01-02T00:00:00.000Z'), content: '<p>first</p>' };
  const newest = makeStatus('new', '2026-01-03T00:00:00.000Z');
  const replacement = { ...middle, content: '<p>updated</p>' };

  const result = mergeAndTrimStatuses(
    [
      [oldest, middle],
      [replacement, newest],
    ],
    2,
  );

  assert.deepEqual(result.map((status) => status.id), ['new', 'middle']);
  assert.equal(result[1].content, '<p>first</p>');
});

test('outbox items can be ordered for display and oldest-first publishing', () => {
  const first = createOutboxItem('session', { status: 'first' }, [], new Date('2026-01-01T00:00:00.000Z'));
  const second = createOutboxItem('session', { status: 'second' }, [], new Date('2026-01-02T00:00:00.000Z'));

  assert.deepEqual(sortOutboxItems([first, second]).map((item) => item.payload.status), ['second', 'first']);
  assert.deepEqual(sortOutboxItems([second, first], true).map((item) => item.payload.status), ['first', 'second']);
  assert.equal(first.payload.scheduled_at, undefined);
});

test('cached media URLs include status media, avatars, emoji and scheduled media', () => {
  const status = makeStatus('one', '2026-01-01T00:00:00.000Z');
  status.media_attachments = [
    {
      id: 'media-one',
      type: 'image',
      url: 'https://media.example/full.jpg',
      preview_url: 'https://media.example/preview.jpg',
    },
  ];
  status.emojis = [
    {
      shortcode: 'wave',
      url: 'https://media.example/wave.gif',
      static_url: 'https://media.example/wave.png',
    },
  ];

  const urls = collectCachedMediaUrls({
    statuses: [status],
    scheduledStatuses: [
      {
        id: 'scheduled-one',
        scheduled_at: '2026-01-02T00:00:00.000Z',
        params: { text: 'scheduled' },
        media_attachments: [
          {
            id: 'media-two',
            type: 'video',
            url: 'https://media.example/video.mp4',
            preview_url: null,
          },
        ],
      },
    ],
  });

  assert.ok(urls.includes('https://media.example/full.jpg'));
  assert.ok(urls.includes('https://media.example/preview.jpg'));
  assert.ok(urls.includes('https://media.example/avatar-one.png'));
  assert.ok(urls.includes('https://media.example/wave.gif'));
  assert.ok(urls.includes('https://media.example/video.mp4'));
  assert.equal(new Set(urls).size, urls.length);
});

test('localizeStatus and localizeScheduledStatus replace only cached URLs', () => {
  const status = makeStatus('one', '2026-01-01T00:00:00.000Z');
  status.media_attachments = [
    {
      id: 'media-one',
      type: 'image',
      url: 'https://media.example/full.jpg',
      preview_url: 'https://media.example/missing.jpg',
    },
  ];
  const resolveUrl = (url) => url.endsWith('full.jpg') || url.includes('avatar-one.png')
    ? `blob:${url}`
    : url;

  const localized = localizeStatus(status, resolveUrl);
  assert.equal(localized.media_attachments[0].url, 'blob:https://media.example/full.jpg');
  assert.equal(localized.media_attachments[0].preview_url, 'https://media.example/missing.jpg');
  assert.equal(localized.account.avatar, 'blob:https://media.example/avatar-one.png');
  assert.equal(status.media_attachments[0].url, 'https://media.example/full.jpg');

  const scheduled = localizeScheduledStatus(
    {
      id: 'scheduled-one',
      scheduled_at: '2026-01-02T00:00:00.000Z',
      params: { text: 'scheduled' },
      media_attachments: status.media_attachments,
    },
    resolveUrl,
  );
  assert.equal(scheduled.media_attachments[0].url, 'blob:https://media.example/full.jpg');
});
