import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAccountResolveQueries,
  buildStatusResolveQueries,
  getExternalStatusKey,
  resolveRemoteAccount,
  resolveRemoteStatus,
} from '../src/utils/remoteResolve.ts';

test('buildAccountResolveQueries builds URL and qualified handle for local accounts on a remote source server', () => {
  const queries = buildAccountResolveQueries(
    {
      acct: 'alice',
      username: 'alice',
      url: 'https://mastodon.social/@alice/',
    },
    'https://mastodon.social',
  );

  assert.deepEqual(queries, [
    'https://mastodon.social/@alice',
    '@alice@mastodon.social',
  ]);
});

test('buildAccountResolveQueries keeps federated handle domain intact', () => {
  const queries = buildAccountResolveQueries(
    {
      acct: 'bob@chaos.social',
      username: 'bob',
      url: 'https://chaos.social/@bob',
    },
    'https://mastodon.social',
  );

  assert.deepEqual(queries, [
    'https://chaos.social/@bob',
    '@bob@chaos.social',
  ]);
});

test('buildAccountResolveQueries falls back to sourceInstanceUrl when account url is missing', () => {
  const queries = buildAccountResolveQueries(
    {
      acct: 'carol',
      username: 'carol',
      url: '',
    },
    'https://infosec.exchange',
  );

  assert.deepEqual(queries, ['@carol@infosec.exchange']);
});

test('buildStatusResolveQueries deduplicates valid http(s) url and uri and unwraps reblogs', () => {
  const queries = buildStatusResolveQueries({
    url: 'https://source.example/@booster/99',
    uri: 'https://source.example/users/booster/statuses/99',
    reblog: {
      url: 'https://origin.example/@author/123/',
      uri: 'https://origin.example/users/author/statuses/123',
      reblog: null,
    },
  });

  assert.deepEqual(queries, [
    'https://origin.example/@author/123',
    'https://origin.example/users/author/statuses/123',
  ]);
});

test('resolveRemoteAccount resolves by URL first and falls back to qualified handle', async () => {
  const calls = [];
  const localAccount = {
    id: 'local-42',
    acct: 'alice@mastodon.social',
    username: 'alice',
    url: 'https://mastodon.social/@alice',
  };
  const client = {
    async search(query, type, resolve, limit) {
      calls.push({ query, type, resolve, limit });
      if (query === '@alice@mastodon.social') {
        return { accounts: [localAccount], statuses: [], hashtags: [] };
      }
      return { accounts: [], statuses: [], hashtags: [] };
    },
  };

  const resolved = await resolveRemoteAccount(
    client,
    {
      acct: 'alice',
      username: 'alice',
      url: 'https://mastodon.social/@alice',
    },
    'https://mastodon.social',
  );

  assert.deepEqual(resolved, localAccount);
  assert.deepEqual(calls, [
    {
      query: 'https://mastodon.social/@alice',
      type: 'accounts',
      resolve: true,
      limit: 5,
    },
    {
      query: '@alice@mastodon.social',
      type: 'accounts',
      resolve: true,
      limit: 5,
    },
  ]);
});

test('resolveRemoteStatus matches exact remote status uri/url and unwraps reblogs', async () => {
  const calls = [];
  const localStatus = {
    id: 'local-status-7',
    uri: 'https://origin.example/users/author/statuses/123',
    url: 'https://origin.example/@author/123',
    reblog: null,
  };
  const client = {
    async search(query, type, resolve, limit) {
      calls.push({ query, type, resolve, limit });
      return {
        accounts: [],
        statuses: [
          {
            id: 'other-status',
            uri: 'https://origin.example/users/author/statuses/999',
            url: 'https://origin.example/@author/999',
            reblog: null,
          },
          localStatus,
        ],
        hashtags: [],
      };
    },
  };

  const resolved = await resolveRemoteStatus(client, {
    url: 'https://source.example/@booster/1',
    uri: 'https://source.example/users/booster/statuses/1',
    reblog: {
      url: 'https://origin.example/@author/123',
      uri: 'https://origin.example/users/author/statuses/123',
      reblog: null,
    },
  });

  assert.deepEqual(resolved, localStatus);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query, 'https://origin.example/@author/123');
  assert.equal(calls[0].type, 'statuses');
  assert.equal(calls[0].resolve, true);
});

test('resolveRemoteStatus returns null when no status can be resolved', async () => {
  const client = {
    async search() {
      return { accounts: [], statuses: [], hashtags: [] };
    },
  };

  const resolved = await resolveRemoteStatus(client, {
    url: 'https://blocked.example/@user/1',
    uri: 'https://blocked.example/users/user/statuses/1',
    reblog: null,
  });

  assert.equal(resolved, null);
});

test('getExternalStatusKey uses canonical reblog target uri when present', () => {
  const key = getExternalStatusKey({
    sourceInstanceUrl: 'https://source.example',
    status: {
      id: 'wrapper-1',
      uri: 'https://source.example/wrapper/1',
      url: 'https://source.example/@booster/1',
      reblog: {
        id: 'orig-2',
        uri: 'https://origin.example/statuses/2',
        url: 'https://origin.example/@author/2',
      },
    },
  });

  assert.equal(key, 'https://origin.example/statuses/2');
});

test('resolveRemoteStatus rejects non-matching results and tries every query', async () => {
  const calls = [];
  const client = {
    async search(query, type, resolve, limit, signal) {
      calls.push({ query, type, resolve, limit, signal });
      return {
        accounts: [],
        statuses: [
          {
            id: 'wrong-status',
            uri: 'https://origin.example/users/alice/statuses/999',
            url: 'https://origin.example/@alice/999',
            reblog: null,
          },
        ],
        hashtags: [],
      };
    },
  };
  const controller = new AbortController();

  const resolved = await resolveRemoteStatus(
    client,
    {
      url: 'https://origin.example/@alice/123',
      uri: 'https://origin.example/users/alice/statuses/123',
      reblog: null,
    },
    controller.signal,
  );

  assert.equal(resolved, null);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.signal, controller.signal);
  }
});

test('resolveRemoteAccount rejects non-matching results and tries every query', async () => {
  const calls = [];
  const client = {
    async search(query) {
      calls.push(query);
      return {
        accounts: [
          {
            id: 'wrong-account',
            acct: 'mallory@origin.example',
            username: 'mallory',
            url: 'https://origin.example/@mallory',
          },
        ],
        statuses: [],
        hashtags: [],
      };
    },
  };

  const resolved = await resolveRemoteAccount(
    client,
    {
      acct: 'alice',
      username: 'alice',
      url: 'https://origin.example/@alice',
    },
    'https://origin.example',
  );

  assert.equal(resolved, null);
  assert.deepEqual(calls, [
    'https://origin.example/@alice',
    '@alice@origin.example',
  ]);
});

test('resolveRemoteStatus continues past a non-matching first result set', async () => {
  const expected = {
    id: 'expected-status',
    uri: 'https://origin.example/users/alice/statuses/123',
    url: 'https://origin.example/@alice/123',
    reblog: null,
  };
  const client = {
    async search(query) {
      return {
        accounts: [],
        statuses: query.includes('/users/')
          ? [expected]
          : [
              {
                id: 'wrong-status',
                uri: 'https://origin.example/users/alice/statuses/999',
                url: 'https://origin.example/@alice/999',
                reblog: null,
              },
            ],
        hashtags: [],
      };
    },
  };

  const resolved = await resolveRemoteStatus(client, {
    url: 'https://origin.example/@alice/123',
    uri: 'https://origin.example/users/alice/statuses/123',
    reblog: null,
  });

  assert.equal(resolved, expected);
});
