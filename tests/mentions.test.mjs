import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractKnownAccounts,
  getActiveMentionAtCursor,
  rankMentionAccounts,
} from '../src/utils/mentions.ts';

function makeAccount({ id, username, acct, display_name, url, followers_count = 10 }) {
  return {
    id,
    username,
    acct,
    display_name,
    locked: false,
    created_at: '2025-01-01T00:00:00.000Z',
    note: '',
    url,
    avatar: '',
    header: '',
    followers_count,
    following_count: 10,
    statuses_count: 10,
  };
}

const ACCOUNTS = [
  makeAccount({
    id: '1',
    username: 'ralf',
    acct: 'ralf',
    display_name: 'Ralf',
    url: 'https://gts.demo.local/@ralf',
    followers_count: 142,
  }),
  makeAccount({
    id: '2',
    username: 'lena_dev',
    acct: 'lena_dev@chaos.social',
    display_name: 'Lena Weber',
    url: 'https://chaos.social/@lena_dev',
    followers_count: 1290,
  }),
  makeAccount({
    id: '3',
    username: 'lena_dev',
    acct: 'lena_dev@mastodon.social',
    display_name: 'Lena Mirror',
    url: 'https://mastodon.social/@lena_dev',
    followers_count: 50,
  }),
  makeAccount({
    id: '4',
    username: 'hessen_tech',
    acct: 'hessen_tech@hessen.social',
    display_name: 'Hessen Tech',
    url: 'https://hessen.social/@hessen_tech',
    followers_count: 684,
  }),
];

test('getActiveMentionAtCursor detects @HANDLE and @HANDLE@SERVERNAME tokens', () => {
  assert.deepEqual(getActiveMentionAtCursor('@lena', 5), {
    query: 'lena',
    handleQuery: 'lena',
    serverQuery: null,
    start: 0,
    end: 5,
  });

  assert.deepEqual(getActiveMentionAtCursor('Hallo @lena_dev@', 16), {
    query: 'lena_dev@',
    handleQuery: 'lena_dev',
    serverQuery: '',
    start: 6,
    end: 16,
  });

  assert.deepEqual(getActiveMentionAtCursor('Hallo @lena_dev@chaos.soc', 25), {
    query: 'lena_dev@chaos.soc',
    handleQuery: 'lena_dev',
    serverQuery: 'chaos.soc',
    start: 6,
    end: 25,
  });

  // Cursor inside token still resolves full token bounds
  assert.deepEqual(getActiveMentionAtCursor('Hi (@lena_dev@chaos.social)!', 9), {
    query: 'lena_dev@chaos.social',
    handleQuery: 'lena_dev',
    serverQuery: 'chaos.social',
    start: 4,
    end: 26,
  });
});

test('getActiveMentionAtCursor ignores emails, bare @, hashtags, and completed mentions', () => {
  assert.equal(getActiveMentionAtCursor('@', 1), null);
  assert.equal(getActiveMentionAtCursor('@@lena', 6), null);
  assert.equal(getActiveMentionAtCursor('@lena@chaos@extra', 17), null);
  assert.equal(getActiveMentionAtCursor('test@example.com', 16), null);
  assert.equal(getActiveMentionAtCursor('#fediverse', 10), null);
  assert.equal(getActiveMentionAtCursor('@lena_dev@chaos.social ', 23), null);
});

test('rankMentionAccounts filters by @HANDLE@SERVERNAME pattern including local account host', () => {
  const onlyChaos = rankMentionAccounts('lena_dev@ch', ACCOUNTS);
  assert.deepEqual(
    onlyChaos.map((r) => r.account.acct),
    ['lena_dev@chaos.social'],
  );
  assert.equal(onlyChaos[0].matchKind, 'prefix');

  const bothLenas = rankMentionAccounts('lena_dev@', ACCOUNTS);
  assert.deepEqual(
    bothLenas.map((r) => r.account.acct),
    ['lena_dev@chaos.social', 'lena_dev@mastodon.social'],
  );

  const localByServer = rankMentionAccounts('ralf@gts.demo', ACCOUNTS);
  assert.deepEqual(
    localByServer.map((r) => r.account.acct),
    ['ralf'],
  );

  const exactFull = rankMentionAccounts('lena_dev@mastodon.social', ACCOUNTS);
  assert.equal(exactFull.length, 1);
  assert.equal(exactFull[0].account.acct, 'lena_dev@mastodon.social');
  assert.equal(exactFull[0].matchKind, 'exact');
});

test('rankMentionAccounts matches handles and display names and deduplicates', () => {
  const byDisplay = rankMentionAccounts('weber', [...ACCOUNTS, ACCOUNTS[1]]);
  assert.deepEqual(
    byDisplay.map((r) => r.account.acct),
    ['lena_dev@chaos.social'],
  );

  const byHandle = rankMentionAccounts('hes', ACCOUNTS);
  assert.deepEqual(
    byHandle.map((r) => r.account.acct),
    ['hessen_tech@hessen.social'],
  );
});

test('extractKnownAccounts collects unique accounts from statuses, reblogs, notifications, and extras', () => {
  const result = extractKnownAccounts({
    statuses: [
      {
        account: ACCOUNTS[1],
        reblog: { account: ACCOUNTS[3] },
      },
    ],
    notifications: [
      {
        account: ACCOUNTS[2],
        status: { account: ACCOUNTS[1], reblog: null },
      },
    ],
    extraAccounts: [ACCOUNTS[0], ACCOUNTS[1]],
  });

  assert.deepEqual(
    result.map((a) => a.acct),
    ['ralf', 'lena_dev@chaos.social', 'hessen_tech@hessen.social', 'lena_dev@mastodon.social'],
  );
});
