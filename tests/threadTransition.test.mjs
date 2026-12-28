import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOptimisticThreadContext,
  computeComposerRevealScrollDelta,
} from '../src/utils/threadTransition.ts';

function makeStatus(id, inReplyToId = null) {
  return {
    id,
    created_at: '2026-01-01T00:00:00.000Z',
    in_reply_to_id: inReplyToId,
    in_reply_to_account_id: null,
    sensitive: false,
    spoiler_text: '',
    visibility: 'public',
    uri: `https://example.social/statuses/${id}`,
    url: `https://example.social/statuses/${id}`,
    replies_count: 0,
    reblogs_count: 0,
    favourites_count: 0,
    favourited: false,
    reblogged: false,
    content: `<p>${id}</p>`,
    reblog: null,
    account: {
      id: 'acc-1',
      username: 'user',
      acct: 'user',
      display_name: 'User',
      locked: false,
      created_at: '2026-01-01T00:00:00.000Z',
      note: '',
      url: 'https://example.social/@user',
      avatar: '',
      header: '',
      followers_count: 0,
      following_count: 0,
      statuses_count: 0,
    },
    media_attachments: [],
  };
}

test('buildOptimisticThreadContext partitions a linear reply chain around a deeper post', () => {
  const root = makeStatus('root');
  const r1 = makeStatus('r1', 'root');
  const r2 = makeStatus('r2', 'r1');
  const r3 = makeStatus('r3', 'r2');

  const result = buildOptimisticThreadContext([root, r1, r2, r3], r2, [root]);

  assert.deepEqual(
    result.ancestors.map((s) => s.id),
    ['root', 'r1'],
  );
  assert.deepEqual(
    result.descendants.map((s) => s.id),
    ['r3'],
  );
});

test('buildOptimisticThreadContext excludes sibling replies when focusing a branch', () => {
  const root = makeStatus('root');
  const sibling1 = makeStatus('s1', 'root');
  const sibling2 = makeStatus('s2', 'root');
  const childOfS2 = makeStatus('s2-a', 's2');

  const result = buildOptimisticThreadContext(
    [root, sibling1, sibling2, childOfS2],
    sibling2,
    [root],
  );

  assert.deepEqual(
    result.ancestors.map((s) => s.id),
    ['root'],
  );
  assert.deepEqual(
    result.descendants.map((s) => s.id),
    ['s2-a'],
  );
});

test('buildOptimisticThreadContext handles navigating back up to an ancestor', () => {
  const root = makeStatus('root');
  const r1 = makeStatus('r1', 'root');
  const r2 = makeStatus('r2', 'r1');

  const result = buildOptimisticThreadContext([root, r1, r2], root);

  assert.deepEqual(
    result.ancestors.map((s) => s.id),
    [],
  );
  assert.deepEqual(
    result.descendants.map((s) => s.id),
    ['r1', 'r2'],
  );
});

test('buildOptimisticThreadContext falls back to provided ancestors when reply link is missing', () => {
  const root = makeStatus('root');
  const orphanReply = makeStatus('orphan', 'unknown-parent');

  const result = buildOptimisticThreadContext([root, orphanReply], orphanReply, [root]);

  assert.deepEqual(
    result.ancestors.map((s) => s.id),
    ['root'],
  );
  assert.deepEqual(result.descendants, []);
});

test('computeComposerRevealScrollDelta returns 0 when focal post and composer fit comfortably', () => {
  const delta = computeComposerRevealScrollDelta({
    viewportTop: 0,
    viewportBottom: 800,
    stickyHeaderHeight: 54,
    focalTop: 180,
    composerBottom: 560,
  });

  assert.equal(delta, 0);
});

test('computeComposerRevealScrollDelta scrolls down when composer extends below viewport without clipping focal post', () => {
  const delta = computeComposerRevealScrollDelta({
    viewportTop: 0,
    viewportBottom: 700,
    stickyHeaderHeight: 54,
    focalTop: 480,
    composerBottom: 790,
    padding: 12,
  });

  // Needs 790 - (700 - 12) = 102px down; focalTop has 480 - (54 + 12) = 414px headroom.
  assert.equal(delta, 102);

  // When focal post is already close to header, clamp so focal post stays visible.
  const clampedDelta = computeComposerRevealScrollDelta({
    viewportTop: 0,
    viewportBottom: 400,
    stickyHeaderHeight: 54,
    focalTop: 90,
    composerBottom: 490,
    padding: 12,
  });

  assert.equal(clampedDelta, 24);
});

test('computeComposerRevealScrollDelta scrolls up when focal post is hidden behind sticky header', () => {
  const delta = computeComposerRevealScrollDelta({
    viewportTop: 0,
    viewportBottom: 800,
    stickyHeaderHeight: 54,
    focalTop: 20,
    composerBottom: 380,
    padding: 12,
  });

  assert.equal(delta, -46);
});
