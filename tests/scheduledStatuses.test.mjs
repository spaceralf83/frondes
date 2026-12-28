import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatScheduledCountdown,
  getDefaultScheduledDate,
  getMinScheduledDate,
  getTomorrowMorningDate,
  isScheduledStatus,
  MIN_SCHEDULE_LEAD_MINUTES,
  parseScheduledInput,
  sortScheduledStatuses,
  toLocalDateTimeInputValue,
  validateScheduledAt,
} from '../src/utils/scheduledStatuses.ts';
import { MastodonClient } from '../src/api/client.ts';

test('isScheduledStatus distinguishes ScheduledStatus from regular Status', () => {
  const scheduled = {
    id: 'sched-1',
    scheduled_at: '2026-12-28T12:00:00.000Z',
    params: { text: 'Hallo Zukunft' },
    media_attachments: [],
  };
  const status = {
    id: 'st-1',
    created_at: '2026-12-28T10:00:00.000Z',
    in_reply_to_id: null,
    in_reply_to_account_id: null,
    sensitive: false,
    spoiler_text: '',
    visibility: 'public',
    uri: 'https://example.org/1',
    replies_count: 0,
    reblogs_count: 0,
    favourites_count: 0,
    content: '<p>Hallo</p>',
    reblog: null,
    account: {
      id: '1',
      username: 'ralf',
      acct: 'ralf',
      display_name: 'Ralf',
      locked: false,
      created_at: '2025-01-01T00:00:00.000Z',
      note: '',
      url: 'https://example.org/@ralf',
      avatar: '',
      header: '',
      followers_count: 0,
      following_count: 0,
      statuses_count: 0,
    },
    media_attachments: [],
  };

  assert.equal(isScheduledStatus(scheduled), true);
  assert.equal(isScheduledStatus(status), false);
});

test('toLocalDateTimeInputValue and parseScheduledInput round-trip local datetimes', () => {
  const local = new Date(2026, 11, 28, 14, 35, 0, 0);
  const formatted = toLocalDateTimeInputValue(local);
  assert.equal(formatted, '2026-12-28T14:35');

  const parsed = parseScheduledInput(formatted);
  assert.ok(parsed);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 11);
  assert.equal(parsed.getDate(), 28);
  assert.equal(parsed.getHours(), 14);
  assert.equal(parsed.getMinutes(), 35);

  assert.equal(parseScheduledInput(''), null);
  assert.equal(parseScheduledInput('2026-02-31T10:00'), null);
  assert.equal(parseScheduledInput('not-a-date'), null);
});

test('validateScheduledAt enforces the 5-minute Mastodon lead time', () => {
  const now = new Date('2026-12-28T10:00:00.000Z');

  const empty = validateScheduledAt('', now);
  assert.equal(empty.valid, false);

  const invalid = validateScheduledAt('invalid', now);
  assert.equal(invalid.valid, false);

  const tooSoon = validateScheduledAt('2026-12-28T10:04:59.000Z', now);
  assert.equal(tooSoon.valid, false);
  if (!tooSoon.valid) {
    assert.match(tooSoon.error, new RegExp(String(MIN_SCHEDULE_LEAD_MINUTES)));
  }

  const exactMin = validateScheduledAt('2026-12-28T10:05:00.000Z', now);
  assert.equal(exactMin.valid, true);
  if (exactMin.valid) {
    assert.equal(exactMin.isoString, '2026-12-28T10:05:00.000Z');
  }
});

test('getMinScheduledDate, getDefaultScheduledDate, and getTomorrowMorningDate return future dates', () => {
  const now = new Date(2026, 11, 28, 10, 2, 15, 0);

  const minDate = getMinScheduledDate(now);
  assert.equal(minDate.getTime() >= now.getTime() + 5 * 60_000, true);
  assert.equal(minDate.getSeconds(), 0);

  const defaultDate = getDefaultScheduledDate(now);
  assert.equal(defaultDate.getTime() >= now.getTime() + 15 * 60_000, true);
  assert.equal(defaultDate.getMinutes() % 5, 0);

  const tomorrow = getTomorrowMorningDate(now);
  assert.equal(tomorrow.getDate(), 29);
  assert.equal(tomorrow.getHours(), 9);
  assert.equal(tomorrow.getMinutes(), 0);
});

test('sortScheduledStatuses sorts soonest scheduled posts first', () => {
  const items = [
    { id: 'c', scheduled_at: '2026-12-30T10:00:00.000Z', params: { text: 'C' }, media_attachments: [] },
    { id: 'a', scheduled_at: '2026-12-28T12:00:00.000Z', params: { text: 'A' }, media_attachments: [] },
    { id: 'b', scheduled_at: '2026-12-29T08:00:00.000Z', params: { text: 'B' }, media_attachments: [] },
  ];

  const sorted = sortScheduledStatuses(items);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['a', 'b', 'c'],
  );
});

test('formatScheduledCountdown formats relative German countdowns', () => {
  const nowMs = Date.parse('2026-12-28T10:00:00.000Z');
  assert.equal(formatScheduledCountdown('2026-12-28T10:00:30.000Z', nowMs), 'in Kürze');
  assert.equal(formatScheduledCountdown('2026-12-28T10:25:00.000Z', nowMs), 'in 25 Min.');
  assert.equal(formatScheduledCountdown('2026-12-28T12:15:00.000Z', nowMs), 'in 2 Std. 15 Min.');
  assert.equal(formatScheduledCountdown('2026-12-29T10:00:00.000Z', nowMs), 'in 1 Tag');
  assert.equal(formatScheduledCountdown('2026-12-31T10:00:00.000Z', nowMs), 'in 3 Tagen');
});

test('MastodonClient calls scheduled status endpoints with expected payloads', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET', body: init?.body ? String(init.body) : null });

    if (String(url).endsWith('/api/v1/statuses')) {
      return new Response(
        JSON.stringify({
          id: 'sched-42',
          scheduled_at: '2026-12-28T15:00:00.000Z',
          params: { text: 'Hallo Zukunft', visibility: 'unlisted' },
          media_attachments: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (String(url).includes('/api/v1/scheduled_statuses?')) {
      return new Response(
        JSON.stringify([
          {
            id: 'sched-42',
            scheduled_at: '2026-12-28T15:00:00.000Z',
            params: { text: 'Hallo Zukunft', visibility: 'unlisted' },
            media_attachments: [],
          },
        ]),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            Link: '<https://example.org/api/v1/scheduled_statuses?max_id=sched-42>; rel="next"',
          },
        },
      );
    }

    if (String(url).endsWith('/api/v1/scheduled_statuses/sched-42') && init?.method === 'PUT') {
      return new Response(
        JSON.stringify({
          id: 'sched-42',
          scheduled_at: '2026-12-28T16:30:00.000Z',
          params: { text: 'Hallo Zukunft', visibility: 'unlisted' },
          media_attachments: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (String(url).endsWith('/api/v1/scheduled_statuses/sched-42') && init?.method === 'DELETE') {
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response('Not Found', { status: 404 });
  };

  try {
    const client = new MastodonClient({
      instanceUrl: 'https://example.org',
      accessToken: 'secret-token',
    });

    const created = await client.createStatus({
      status: 'Hallo Zukunft',
      visibility: 'unlisted',
      scheduled_at: '2026-12-28T15:00:00.000Z',
    });
    assert.equal(isScheduledStatus(created), true);
    assert.deepEqual(JSON.parse(calls[0].body), {
      status: 'Hallo Zukunft',
      visibility: 'unlisted',
      scheduled_at: '2026-12-28T15:00:00.000Z',
    });

    const listed = await client.getScheduledStatuses(undefined, 10);
    assert.equal(listed.items.length, 1);
    assert.equal(listed.nextMaxId, 'sched-42');
    assert.equal(calls[1].url, 'https://example.org/api/v1/scheduled_statuses?limit=10');

    const updated = await client.updateScheduledStatus('sched-42', '2026-12-28T16:30:00.000Z');
    assert.equal(updated.scheduled_at, '2026-12-28T16:30:00.000Z');
    assert.equal(calls[2].method, 'PUT');
    assert.deepEqual(JSON.parse(calls[2].body), {
      scheduled_at: '2026-12-28T16:30:00.000Z',
    });

    await client.cancelScheduledStatus('sched-42');
    assert.equal(calls[3].method, 'DELETE');
    assert.equal(calls[3].url, 'https://example.org/api/v1/scheduled_statuses/sched-42');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
