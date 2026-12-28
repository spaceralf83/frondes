import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMediaAttributes,
  fetchMediaAsFile,
  hasScheduledContentChanges,
  htmlToPlainText,
} from '../src/utils/editStatus.ts';
import { MastodonClient } from '../src/api/client.ts';

test('htmlToPlainText converts Mastodon HTML paragraphs, breaks, and entities', () => {
  assert.equal(htmlToPlainText(''), '');
  assert.equal(
    htmlToPlainText('<p>Hallo <strong>Welt</strong>!<br />Zweite Zeile</p><p>Zweiter Absatz &amp; &quot;Quotes&quot;</p>'),
    'Hallo Welt!\nZweite Zeile\n\nZweiter Absatz & "Quotes"',
  );
  assert.equal(
    htmlToPlainText('<p>Link: <a href="https://example.org">#Fediverse</a> &#39;ok&#39;</p>'),
    "Link: #Fediverse 'ok'",
  );
});

test('hasScheduledContentChanges distinguishes time-only changes from content edits', () => {
  const original = {
    id: 'sched-1',
    scheduled_at: '2026-12-28T15:00:00.000Z',
    params: {
      text: 'Geplanter Beitrag',
      spoiler_text: 'Hinweis',
      sensitive: true,
      visibility: 'unlisted',
      in_reply_to_id: null,
      media_ids: [],
    },
    media_attachments: [],
  };

  // Identical content (e.g. only scheduled_at changed)
  assert.equal(
    hasScheduledContentChanges(original, {
      status: '  Geplanter Beitrag ',
      spoiler_text: 'Hinweis',
      sensitive: true,
      visibility: 'unlisted',
      mediaChanged: false,
    }),
    false,
  );

  // Text changed
  assert.equal(
    hasScheduledContentChanges(original, {
      status: 'Bearbeiteter Beitrag',
      spoiler_text: 'Hinweis',
      sensitive: true,
      visibility: 'unlisted',
      mediaChanged: false,
    }),
    true,
  );

  // Spoiler cleared
  assert.equal(
    hasScheduledContentChanges(original, {
      status: 'Geplanter Beitrag',
      spoiler_text: undefined,
      sensitive: false,
      visibility: 'unlisted',
      mediaChanged: false,
    }),
    true,
  );

  // Visibility changed
  assert.equal(
    hasScheduledContentChanges(original, {
      status: 'Geplanter Beitrag',
      spoiler_text: 'Hinweis',
      sensitive: true,
      visibility: 'public',
      mediaChanged: false,
    }),
    true,
  );

  // Media changed
  assert.equal(
    hasScheduledContentChanges(original, {
      status: 'Geplanter Beitrag',
      spoiler_text: 'Hinweis',
      sensitive: true,
      visibility: 'unlisted',
      mediaChanged: true,
    }),
    true,
  );
});

test('buildMediaAttributes trims alt text descriptions', () => {
  assert.deepEqual(
    buildMediaAttributes([
      { id: 'm1', description: '  Sonnenuntergang  ' },
      { id: 'm2', description: '   ' },
    ]),
    [
      { id: 'm1', description: 'Sonnenuntergang' },
      { id: 'm2', description: '' },
    ],
  );
});

test('MastodonClient calls getStatusSource and editStatus endpoints with expected payloads', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method || 'GET',
      body: init?.body ? String(init.body) : null,
    });

    if (String(url).endsWith('/api/v1/statuses/st-99/source')) {
      return new Response(
        JSON.stringify({
          id: 'st-99',
          text: 'Originaltext',
          spoiler_text: 'CW alt',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (String(url).endsWith('/api/v1/statuses/st-99') && init?.method === 'PUT') {
      return new Response(
        JSON.stringify({
          id: 'st-99',
          created_at: '2026-12-28T10:00:00.000Z',
          edited_at: '2026-12-28T10:05:00.000Z',
          in_reply_to_id: null,
          in_reply_to_account_id: null,
          sensitive: false,
          spoiler_text: '',
          visibility: 'public',
          uri: 'https://example.org/statuses/st-99',
          replies_count: 0,
          reblogs_count: 0,
          favourites_count: 0,
          content: '<p>Neuer Text</p>',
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
            statuses_count: 1,
          },
          media_attachments: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('Not Found', { status: 404 });
  };

  try {
    const client = new MastodonClient({
      instanceUrl: 'https://example.org',
      accessToken: 'secret-token',
    });

    const source = await client.getStatusSource('st-99');
    assert.deepEqual(source, {
      id: 'st-99',
      text: 'Originaltext',
      spoiler_text: 'CW alt',
    });
    assert.equal(calls[0].method, 'GET');

    const edited = await client.editStatus('st-99', {
      status: 'Neuer Text',
      spoiler_text: '',
      sensitive: false,
      media_ids: ['m-1'],
      media_attributes: [{ id: 'm-1', description: 'Neuer Alt-Text' }],
    });
    assert.equal(edited.edited_at, '2026-12-28T10:05:00.000Z');
    assert.equal(calls[1].method, 'PUT');
    assert.deepEqual(JSON.parse(calls[1].body), {
      status: 'Neuer Text',
      spoiler_text: '',
      sensitive: false,
      media_ids: ['m-1'],
      media_attributes: [{ id: 'm-1', description: 'Neuer Alt-Text' }],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchMediaAsFile downloads existing media into a File and reports errors cleanly', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url) => {
    if (String(url).includes('ok.jpg')) {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }
    return new Response('Forbidden', { status: 403 });
  };

  try {
    const file = await fetchMediaAsFile({
      id: 'm42',
      type: 'image',
      url: 'https://cdn.example.org/ok.jpg',
    });
    assert.equal(file.name, 'attachment-m42.jpg');
    assert.equal(file.type, 'image/jpeg');
    assert.equal(file.size, 3);

    await assert.rejects(
      () =>
        fetchMediaAsFile({
          id: 'm43',
          type: 'image',
          url: 'https://cdn.example.org/blocked.jpg',
        }),
      /Medienanhang/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
