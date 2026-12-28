import type { FediverseClient } from '../api/client';
import type { SourcedStatus } from '../api/trends';
import type { Account, Status } from '../types/mastodon';

function normalizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function extractHost(raw: string | null | undefined): string | null {
  const normalized = normalizeHttpUrl(raw);
  if (!normalized) return null;
  try {
    return new URL(normalized).host.toLowerCase();
  } catch {
    return null;
  }
}

function getQualifiedHandle(
  account: Pick<Account, 'acct' | 'username' | 'url'>,
  sourceInstanceUrl?: string,
): string | null {
  const cleanedAcct = (account.acct || account.username || '').trim().replace(/^@+/, '');
  if (!cleanedAcct) return null;
  if (cleanedAcct.includes('@')) {
    return `@${cleanedAcct}`;
  }
  const host = extractHost(account.url) || extractHost(sourceInstanceUrl);
  if (!host) return null;
  return `@${cleanedAcct}@${host}`;
}

export function getExternalStatusKey(item: SourcedStatus): string {
  const target = item.status.reblog || item.status;
  return target.uri || target.url || `${item.sourceInstanceUrl}:${target.id}`;
}

export function buildAccountResolveQueries(
  account: Pick<Account, 'acct' | 'username' | 'url'>,
  sourceInstanceUrl?: string,
): string[] {
  const queries: string[] = [];
  const seen = new Set<string>();

  const add = (value: string | null) => {
    if (!value) return;
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    queries.push(value);
  };

  add(normalizeHttpUrl(account.url));
  add(getQualifiedHandle(account, sourceInstanceUrl));
  return queries;
}

export function buildStatusResolveQueries(
  status: Pick<Status, 'url' | 'uri' | 'reblog'>,
): string[] {
  const target = status.reblog || status;
  const queries: string[] = [];
  const seen = new Set<string>();

  const add = (value: string | null) => {
    if (!value) return;
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    queries.push(value);
  };

  add(normalizeHttpUrl(target.url));
  add(normalizeHttpUrl(target.uri));
  return queries;
}

export async function resolveRemoteAccount(
  client: Pick<FediverseClient, 'search'>,
  account: Pick<Account, 'acct' | 'username' | 'url'>,
  sourceInstanceUrl?: string,
): Promise<Account | null> {
  const queries = buildAccountResolveQueries(account, sourceInstanceUrl);
  const targetUrl = normalizeHttpUrl(account.url)?.toLowerCase() ?? null;
  const qualifiedHandle = getQualifiedHandle(account, sourceInstanceUrl)
    ?.replace(/^@+/, '')
    .toLowerCase() ?? null;

  for (const query of queries) {
    const results = await client.search(query, 'accounts', true, 5);
    if (results.accounts.length === 0) continue;

    const exactUrlMatch = targetUrl
      ? results.accounts.find(
          (candidate) => normalizeHttpUrl(candidate.url)?.toLowerCase() === targetUrl,
        )
      : undefined;
    if (exactUrlMatch) return exactUrlMatch;

    const exactHandleMatch = qualifiedHandle
      ? results.accounts.find((candidate) => {
          const candidateAcct = candidate.acct.trim().replace(/^@+/, '').toLowerCase();
          if (candidateAcct === qualifiedHandle) return true;
          const candidateQualified = getQualifiedHandle(candidate)
            ?.replace(/^@+/, '')
            .toLowerCase();
          return candidateQualified === qualifiedHandle;
        })
      : undefined;
    if (exactHandleMatch) return exactHandleMatch;

    return results.accounts[0];
  }

  return null;
}

export async function resolveRemoteStatus(
  client: Pick<FediverseClient, 'search'>,
  status: Pick<Status, 'url' | 'uri' | 'reblog'>,
): Promise<Status | null> {
  const target = status.reblog || status;
  const queries = buildStatusResolveQueries(target);
  const targetUrls = new Set(
    [normalizeHttpUrl(target.url), normalizeHttpUrl(target.uri)]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase()),
  );

  for (const query of queries) {
    const results = await client.search(query, 'statuses', true, 5);
    if (results.statuses.length === 0) continue;

    const exactMatch = results.statuses.find((candidate) => {
      const inner = candidate.reblog || candidate;
      const candidateUrl = normalizeHttpUrl(inner.url)?.toLowerCase();
      const candidateUri = normalizeHttpUrl(inner.uri)?.toLowerCase();
      return (
        (candidateUrl !== undefined && targetUrls.has(candidateUrl)) ||
        (candidateUri !== undefined && targetUrls.has(candidateUri))
      );
    });
    if (exactMatch) return exactMatch.reblog || exactMatch;

    const first = results.statuses[0];
    return first.reblog || first;
  }

  return null;
}
