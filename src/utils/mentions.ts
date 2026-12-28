import type { Account, Notification, Status } from '../types/mastodon';

export interface ActiveMentionToken {
  query: string;
  handleQuery: string;
  serverQuery: string | null;
  start: number;
  end: number;
}

export type MentionMatchKind = 'exact' | 'prefix' | 'similar';

export interface RankedMentionAccount {
  account: Account;
  matchKind: MentionMatchKind;
  score: number;
}

const MENTION_CHAR_RE = /[\p{L}\p{N}._@-]/u;
const BOUNDARY_BEFORE_MENTION_RE = /[\s([{"'„‚\n]/;

export function getActiveMentionAtCursor(
  text: string,
  cursorPos: number,
): ActiveMentionToken | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));

  let start = safeCursor;
  while (start > 0 && MENTION_CHAR_RE.test(text[start - 1])) {
    start -= 1;
  }

  let end = safeCursor;
  while (end < text.length && MENTION_CHAR_RE.test(text[end])) {
    end += 1;
  }

  const token = text.slice(start, end);
  if (!token.startsWith('@')) {
    return null;
  }

  if (start > 0 && !BOUNDARY_BEFORE_MENTION_RE.test(text[start - 1])) {
    return null;
  }

  const query = token.slice(1);
  if (query.length < 1) {
    return null;
  }

  const parts = query.split('@');
  if (parts.length > 2) {
    return null;
  }

  const handleQuery = parts[0];
  if (!handleQuery) {
    return null;
  }

  const serverQuery = parts.length === 2 ? parts[1] : null;

  return {
    query,
    handleQuery,
    serverQuery,
    start,
    end,
  };
}

export function getAccountServer(account: Pick<Account, 'acct' | 'url'>): string {
  const atIndex = account.acct.indexOf('@');
  if (atIndex !== -1) {
    return account.acct.slice(atIndex + 1).toLowerCase();
  }
  if (account.url) {
    try {
      return new URL(account.url).host.toLowerCase();
    } catch {
      return '';
    }
  }
  return '';
}

function getAccountHandle(account: Pick<Account, 'acct' | 'username'>): string {
  const atIndex = account.acct.indexOf('@');
  if (atIndex !== -1) {
    return account.acct.slice(0, atIndex).toLowerCase();
  }
  return (account.acct || account.username).toLowerCase();
}

export function extractKnownAccounts(sources: {
  statuses?: Status[];
  notifications?: Notification[];
  extraAccounts?: (Account | null | undefined)[];
}): Account[] {
  const byKey = new Map<string, Account>();

  function collect(account?: Account | null) {
    if (!account || !account.acct) return;
    const key = account.acct.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, account);
    }
  }

  if (sources.extraAccounts) {
    for (const account of sources.extraAccounts) {
      collect(account);
    }
  }

  if (sources.statuses) {
    for (const status of sources.statuses) {
      collect(status.account);
      if (status.reblog) {
        collect(status.reblog.account);
      }
    }
  }

  if (sources.notifications) {
    for (const notif of sources.notifications) {
      collect(notif.account);
      if (notif.status) {
        collect(notif.status.account);
        if (notif.status.reblog) {
          collect(notif.status.reblog.account);
        }
      }
    }
  }

  return Array.from(byKey.values());
}

export function rankMentionAccounts(
  rawQuery: string,
  candidates: Account[],
  limit = 6,
): RankedMentionAccount[] {
  const cleaned = rawQuery.trim().replace(/^@/, '').toLowerCase();
  if (!cleaned) return [];

  const parts = cleaned.split('@');
  if (parts.length > 2) return [];

  const handleQuery = parts[0];
  const serverQuery = parts.length === 2 ? parts[1] : null;
  if (!handleQuery) return [];

  const deduped = new Map<string, Account>();
  for (const account of candidates) {
    const key = account.acct.toLowerCase();
    if (!key) continue;
    if (!deduped.has(key)) {
      deduped.set(key, account);
    }
  }

  const ranked: RankedMentionAccount[] = [];

  for (const account of deduped.values()) {
    const handle = getAccountHandle(account);
    const server = getAccountServer(account);
    const displayName = (account.display_name || '').toLowerCase();
    const followerBoost = Math.min(20, Math.log10((account.followers_count || 0) + 1) * 5);

    let matchKind: MentionMatchKind | null = null;
    let baseScore = 0;

    if (serverQuery !== null) {
      // User typed @handle@ or @handle@server
      let handleScore = 0;
      if (handle === handleQuery) {
        handleScore = 500;
      } else if (handle.startsWith(handleQuery)) {
        handleScore = 360 - Math.min(40, (handle.length - handleQuery.length) * 2);
      } else if (handleQuery.length >= 2 && handle.includes(handleQuery)) {
        handleScore = 220;
      }

      if (handleScore > 0) {
        if (serverQuery.length === 0) {
          matchKind = handle === handleQuery ? 'exact' : 'prefix';
          baseScore = handleScore + 300;
        } else if (server === serverQuery) {
          matchKind = handle === handleQuery ? 'exact' : 'prefix';
          baseScore = handleScore + 500;
        } else if (server.startsWith(serverQuery)) {
          matchKind = handle === handleQuery || handle.startsWith(handleQuery) ? 'prefix' : 'similar';
          baseScore = handleScore + 350 - Math.min(40, (server.length - serverQuery.length) * 2);
        } else if (serverQuery.length >= 2 && server.includes(serverQuery)) {
          matchKind = 'similar';
          baseScore = handleScore + 200;
        }
      }
    } else {
      // User typed @query without second '@'
      if (handle === handleQuery) {
        matchKind = 'exact';
        baseScore = 1000;
      } else if (handle.startsWith(handleQuery)) {
        matchKind = 'prefix';
        baseScore = 760 - Math.min(40, (handle.length - handleQuery.length) * 2);
      } else if (
        displayName.startsWith(handleQuery) ||
        displayName.split(/\s+/).some((word) => word.startsWith(handleQuery))
      ) {
        matchKind = 'prefix';
        baseScore = 620;
      } else if (handleQuery.length >= 2 && handle.includes(handleQuery)) {
        matchKind = 'similar';
        baseScore = 520;
      } else if (handleQuery.length >= 2 && server.startsWith(handleQuery)) {
        matchKind = 'similar';
        baseScore = 460;
      } else if (handleQuery.length >= 2 && displayName.includes(handleQuery)) {
        matchKind = 'similar';
        baseScore = 420;
      } else if (handleQuery.length >= 3 && server.includes(handleQuery)) {
        matchKind = 'similar';
        baseScore = 360;
      }
    }

    if (matchKind) {
      ranked.push({
        account,
        matchKind,
        score: baseScore + followerBoost,
      });
    }
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.account.followers_count || 0) !== (a.account.followers_count || 0)) {
      return (b.account.followers_count || 0) - (a.account.followers_count || 0);
    }
    return a.account.acct.localeCompare(b.account.acct, 'de');
  });

  return ranked.slice(0, limit);
}
