import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterFollowedStatuses,
  getAlternativeTrendInstances,
} from '../src/utils/trendingStatuses.ts';

function status(id, accountId, reblog = null) {
  return {
    id,
    account: { id: accountId },
    reblog,
  };
}

test('filters search results to accounts the user follows, including reblog targets', () => {
  const reblog = status('reblog-target', 'followed-remote');
  const statuses = [
    status('own-search-id', 'not-followed'),
    status('followed-status', 'followed-local'),
    status('reblog-wrapper', 'not-followed', reblog),
  ];
  const relationships = [
    { id: 'followed-local', following: true },
    { id: 'followed-remote', following: true },
    { id: 'not-followed', following: false },
  ];

  assert.deepEqual(
    filterFollowedStatuses(statuses, relationships).map((item) => item.id),
    ['followed-status', 'reblog-wrapper'],
  );
});

test('selects only other unique trend source instances', () => {
  const trend = {
    name: 'Fediverse',
    uses: 10,
    accounts: 5,
    sources: [
      { instanceUrl: 'https://current.example', url: '', uses: 4, accounts: 2 },
      { instanceUrl: 'https://other.example', url: '', uses: 4, accounts: 2 },
      { instanceUrl: 'https://other.example', url: '', uses: 2, accounts: 1 },
      { instanceUrl: 'https://third.example', url: '', uses: 2, accounts: 1 },
    ],
  };

  assert.deepEqual(
    getAlternativeTrendInstances(trend, 'https://current.example'),
    ['https://other.example', 'https://third.example'],
  );
});
