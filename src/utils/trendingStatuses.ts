import type { AggregatedTrend } from '../api/trends';
import type { Relationship, Status } from '../types/mastodon';

export function filterFollowedStatuses(
  statuses: Status[],
  relationships: Relationship[],
): Status[] {
  const followedIds = new Set(
    relationships
      .filter((relationship) => relationship.following)
      .map((relationship) => relationship.id),
  );
  return statuses.filter((status) =>
    followedIds.has((status.reblog || status).account.id),
  );
}

export function getAlternativeTrendInstances(
  trend: AggregatedTrend,
  currentInstanceUrl: string,
): string[] {
  const seenHosts = new Set([new URL(currentInstanceUrl).host.toLowerCase()]);
  const instances: string[] = [];

  for (const source of trend.sources) {
    const host = new URL(source.instanceUrl).host.toLowerCase();
    if (seenHosts.has(host)) continue;
    seenHosts.add(host);
    instances.push(source.instanceUrl);
  }
  return instances;
}
