import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import type { FediverseClient } from '../api/client';
import {
  fetchTagTimelines,
  type AggregatedTrend,
  type SourcedStatus,
  type TrendInstanceError,
} from '../api/trends';
import type { Account, Relationship, Status } from '../types/mastodon';
import {
  getHashtagTimelineInstances,
  mergeHashtagTimeline,
  type HashtagTimelineContext,
} from '../utils/hashtagTimeline';
import { getTrendInstanceHost } from '../utils/trendInstances';
import {
  filterFollowedStatuses,
  getAlternativeTrendInstances,
} from '../utils/trendingStatuses';
import {
  getExternalStatusKey,
  resolveRemoteAccount,
  resolveRemoteStatus,
} from '../utils/remoteResolve';
import { AccountRow } from './AccountRow';
import { StatusCard } from './StatusCard';

interface SearchViewProps {
  client: FediverseClient;
  currentUser: Account;
  initialQuery?: string;
  trend?: AggregatedTrend;
  hashtagContext?: HashtagTimelineContext;
  configuredInstances?: string[];
  relationships: Record<string, Relationship>;
  onBack?: () => void;
  onEnsureRelationships: (ids: string[], signal?: AbortSignal) => Promise<void>;
  onToggleFollow: (accountId: string, currentlyFollowing: boolean) => Promise<void>;
  onToggleBlock: (accountId: string, currentlyBlocking: boolean) => Promise<void>;
  onReply: (status: Status) => void;
  onToggleLike: (status: Status) => Promise<void>;
  onToggleBoost: (status: Status) => Promise<void>;
  onToggleBookmark: (status: Status) => Promise<void>;
  onOpenThread: (status: Status) => void;
  onSelectAccount: (account: Account) => void;
  onSelectHashtag?: (hashtag: string, posterInstanceUrl?: string) => void;
  onShowToast?: (message: string) => void;
}

function patchStatusTarget(
  status: Status,
  targetId: string,
  updater: (target: Status) => Status,
): Status {
  if (status.id === targetId) {
    return updater(status);
  }
  if (status.reblog && status.reblog.id === targetId) {
    return {
      ...status,
      reblog: updater(status.reblog),
    };
  }
  return status;
}

export function SearchView({
  client,
  currentUser,
  initialQuery = '',
  trend,
  hashtagContext,
  configuredInstances = [],
  relationships,
  onBack,
  onEnsureRelationships,
  onToggleFollow,
  onToggleBlock,
  onReply,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onOpenThread,
  onSelectAccount,
  onSelectHashtag,
  onShowToast,
}: SearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<'accounts' | 'statuses'>(
    initialQuery.trim().startsWith('#') ? 'statuses' : 'accounts',
  );
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [externalStatuses, setExternalStatuses] = useState<SourcedStatus[]>([]);
  const [externalErrors, setExternalErrors] = useState<TrendInstanceError[]>([]);
  const [resolvedStatuses, setResolvedStatuses] = useState<Record<string, Status>>({});
  const [resolvingKeys, setResolvingKeys] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const normalizedQuery = query.trim().replace(/^#+/, '').toLowerCase();
  const activeTrend =
    trend && normalizedQuery === trend.name.trim().replace(/^#+/, '').toLowerCase()
      ? trend
      : undefined;
  const activeHashtag =
    !activeTrend &&
    hashtagContext &&
    normalizedQuery === hashtagContext.name.trim().replace(/^#+/, '').toLowerCase()
      ? hashtagContext
      : undefined;
  const alternativeInstances = activeTrend
    ? getAlternativeTrendInstances(activeTrend, client.instanceUrl)
    : [];
  const configuredInstancesKey = configuredInstances.join('|');
  const hashtagExternalInstances = useMemo(
    () =>
      activeHashtag
        ? getHashtagTimelineInstances(
            configuredInstancesKey ? configuredInstancesKey.split('|') : [],
            client.instanceUrl,
            activeHashtag.posterInstanceUrl,
          )
        : [],
    [activeHashtag, configuredInstancesKey, client.instanceUrl],
  );
  const combinedHashtagItems = useMemo(
    () =>
      activeHashtag ? mergeHashtagTimeline(statuses, externalStatuses) : [],
    [activeHashtag, statuses, externalStatuses],
  );

  useEffect(() => {
    setQuery(initialQuery);
    setTab(initialQuery.trim().startsWith('#') ? 'statuses' : 'accounts');
  }, [initialQuery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setAccounts([]);
      setStatuses([]);
      setExternalStatuses([]);
      setExternalErrors([]);
      setResolvedStatuses({});
      setResolvingKeys({});
      setHasSearched(false);
      setFallbackLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    let controller: AbortController | null = null;
    const delayMs = activeHashtag || activeTrend ? 0 : 320;
    const timer = window.setTimeout(async () => {
      const requestController = new AbortController();
      controller = requestController;
      setLoading(true);
      setFallbackLoading(false);
      setHasSearched(false);
      setExternalStatuses([]);
      setExternalErrors([]);
      setResolvedStatuses({});
      setResolvingKeys({});
      setError(null);

      try {
        if (activeHashtag) {
          const [accountSearchResult, localTagStatuses, externalTagResult] =
            await Promise.all([
              client
                .search(trimmed, 'accounts', true, 20, requestController.signal)
                .catch(() => ({ accounts: [], statuses: [], hashtags: [] })),
              client
                .getTagTimeline(
                  activeHashtag.name,
                  undefined,
                  20,
                  requestController.signal,
                )
                .then((page) => page.items)
                .catch(async () => {
                  try {
                    const fallbackSearch = await client.search(
                      trimmed,
                      'statuses',
                      true,
                      20,
                      requestController.signal,
                    );
                    return fallbackSearch.statuses;
                  } catch {
                    return [] as Status[];
                  }
                }),
              hashtagExternalInstances.length > 0
                ? fetchTagTimelines(
                    hashtagExternalInstances,
                    activeHashtag.name,
                    requestController.signal,
                  )
                : Promise.resolve({ statuses: [], errors: [] }),
            ]);

          if (cancelled) return;
          setAccounts(accountSearchResult.accounts);
          setStatuses(localTagStatuses);
          setExternalStatuses(externalTagResult.statuses);
          setExternalErrors(externalTagResult.errors);
          setHasSearched(true);
          if (accountSearchResult.accounts.length > 0) {
            void onEnsureRelationships(
              accountSearchResult.accounts.map((account) => account.id),
              requestController.signal,
            );
          }
          return;
        }

        const res = await client.search(
          trimmed,
          undefined,
          true,
          20,
          requestController.signal,
        );
        if (cancelled) return;

        let nextStatuses = res.statuses;
        let nextExternalStatuses: SourcedStatus[] = [];
        let nextExternalErrors: TrendInstanceError[] = [];

        if (activeTrend) {
          const accountIds = Array.from(
            new Set(
              res.statuses.map((status) => (status.reblog || status).account.id),
            ),
          );
          const statusRelationships = await client.getRelationships(
            accountIds,
            requestController.signal,
          );
          if (cancelled) return;
          nextStatuses = filterFollowedStatuses(res.statuses, statusRelationships);

          if (nextStatuses.length === 0) {
            const sources = getAlternativeTrendInstances(
              activeTrend,
              client.instanceUrl,
            );
            if (sources.length > 0) {
              setFallbackLoading(true);
              const fallback = await fetchTagTimelines(
                sources,
                activeTrend.name,
                requestController.signal,
              );
              if (cancelled) return;
              nextExternalStatuses = fallback.statuses;
              nextExternalErrors = fallback.errors;
            }
          }
        }

        if (cancelled) return;
        setAccounts(res.accounts);
        setStatuses(nextStatuses);
        setExternalStatuses(nextExternalStatuses);
        setExternalErrors(nextExternalErrors);
        setHasSearched(true);
        if (res.accounts.length > 0) {
          void onEnsureRelationships(
            res.accounts.map((account) => account.id),
            requestController.signal,
          );
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Suche fehlgeschlagen.');
      } finally {
        if (!cancelled) {
          setLoading(false);
          setFallbackLoading(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      controller?.abort();
      window.clearTimeout(timer);
    };
  }, [
    query,
    client,
    activeTrend,
    activeHashtag,
    hashtagExternalInstances,
    onEnsureRelationships,
  ]);

  async function withResolving(key: string, task: () => Promise<void>) {
    setResolvingKeys((previous) => ({ ...previous, [key]: true }));
    try {
      await task();
    } finally {
      setResolvingKeys((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    }
  }

  async function ensureResolvedExternalStatus(
    item: SourcedStatus,
    key: string,
  ): Promise<{ status: Status; wasResolved: boolean } | null> {
    const cached = resolvedStatuses[key];
    if (cached) {
      return { status: cached, wasResolved: true };
    }

    try {
      const resolved = await resolveRemoteStatus(client, item.status);
      if (!resolved) {
        onShowToast?.(
          'Beitrag konnte über deine Instanz nicht aufgelöst werden.',
        );
        return null;
      }
      setResolvedStatuses((previous) => ({ ...previous, [key]: resolved }));
      return { status: resolved, wasResolved: false };
    } catch (err) {
      onShowToast?.(
        err instanceof Error
          ? err.message
          : 'Beitrag konnte über deine Instanz nicht geladen werden.',
      );
      return null;
    }
  }

  async function handleExternalSelectAccount(
    item: SourcedStatus,
    key: string,
    account: Account,
  ) {
    const cached = resolvedStatuses[key];
    if (cached && cached.account.id === account.id) {
      onSelectAccount(cached.account);
      return;
    }

    await withResolving(key, async () => {
      try {
        const resolvedAccount = await resolveRemoteAccount(
          client,
          account,
          item.sourceInstanceUrl,
        );
        if (!resolvedAccount) {
          onShowToast?.(
            'Profil konnte über deine Instanz nicht aufgelöst werden.',
          );
          return;
        }
        onSelectAccount(resolvedAccount);
      } catch (err) {
        onShowToast?.(
          err instanceof Error
            ? err.message
            : 'Profil konnte über deine Instanz nicht geladen werden.',
        );
      }
    });
  }

  async function handleExternalReply(item: SourcedStatus, key: string) {
    await withResolving(key, async () => {
      const result = await ensureResolvedExternalStatus(item, key);
      if (!result) return;
      onReply(result.status);
    });
  }

  async function handleExternalOpenThread(item: SourcedStatus, key: string) {
    await withResolving(key, async () => {
      const result = await ensureResolvedExternalStatus(item, key);
      if (!result) return;
      onOpenThread(result.status);
    });
  }

  async function handleExternalToggleLike(item: SourcedStatus, key: string) {
    await withResolving(key, async () => {
      const result = await ensureResolvedExternalStatus(item, key);
      if (!result) return;
      if (!result.wasResolved && result.status.favourited) {
        onShowToast?.('Bereits geliked');
        return;
      }
      await onToggleLike(result.status);
      setResolvedStatuses((previous) => {
        const current = previous[key] ?? result.status;
        return {
          ...previous,
          [key]: {
            ...current,
            favourited: !current.favourited,
            favourites_count: current.favourited
              ? Math.max(0, current.favourites_count - 1)
              : current.favourites_count + 1,
          },
        };
      });
    });
  }

  async function handleExternalToggleBoost(item: SourcedStatus, key: string) {
    await withResolving(key, async () => {
      const result = await ensureResolvedExternalStatus(item, key);
      if (!result) return;
      if (!result.wasResolved && result.status.reblogged) {
        onShowToast?.('Bereits geboostet');
        return;
      }
      await onToggleBoost(result.status);
      setResolvedStatuses((previous) => {
        const current = previous[key] ?? result.status;
        return {
          ...previous,
          [key]: {
            ...current,
            reblogged: !current.reblogged,
            reblogs_count: current.reblogged
              ? Math.max(0, current.reblogs_count - 1)
              : current.reblogs_count + 1,
          },
        };
      });
    });
  }

  async function handleExternalToggleBookmark(item: SourcedStatus, key: string) {
    await withResolving(key, async () => {
      const result = await ensureResolvedExternalStatus(item, key);
      if (!result) return;
      if (!result.wasResolved && result.status.bookmarked) {
        onShowToast?.('Bereits als Lesezeichen gespeichert');
        return;
      }
      await onToggleBookmark(result.status);
      setResolvedStatuses((previous) => {
        const current = previous[key] ?? result.status;
        return {
          ...previous,
          [key]: {
            ...current,
            bookmarked: !current.bookmarked,
          },
        };
      });
    });
  }

  function renderStatusCard(status: Status) {
    return (
      <StatusCard
        key={status.id}
        status={status}
        currentUserId={currentUser.id}
        onReply={onReply}
        onToggleLike={async (target) => {
          await onToggleLike(target);
          setStatuses((previous) =>
            previous.map((item) =>
              patchStatusTarget(item, target.id, (current) => ({
                ...current,
                favourited: !current.favourited,
                favourites_count: current.favourited
                  ? Math.max(0, current.favourites_count - 1)
                  : current.favourites_count + 1,
              })),
            ),
          );
        }}
        onToggleBoost={async (target) => {
          await onToggleBoost(target);
          setStatuses((previous) =>
            previous.map((item) =>
              patchStatusTarget(item, target.id, (current) => ({
                ...current,
                reblogged: !current.reblogged,
                reblogs_count: current.reblogged
                  ? Math.max(0, current.reblogs_count - 1)
                  : current.reblogs_count + 1,
              })),
            ),
          );
        }}
        onToggleBookmark={async (target) => {
          await onToggleBookmark(target);
          setStatuses((previous) =>
            previous.map((item) =>
              patchStatusTarget(item, target.id, (current) => ({
                ...current,
                bookmarked: !current.bookmarked,
              })),
            ),
          );
        }}
        onOpenThread={onOpenThread}
        onSelectAccount={onSelectAccount}
        onSelectHashtag={onSelectHashtag}
      />
    );
  }

  function renderExternalStatusCard(item: SourcedStatus, keyOverride?: string) {
    const key = keyOverride ?? getExternalStatusKey(item);
    const resolved = resolvedStatuses[key];
    const displayedStatus = resolved
      ? item.status.reblog
        ? { ...item.status, reblog: resolved }
        : resolved
      : item.status;
    return (
      <StatusCard
        key={key}
        status={displayedStatus}
        sourceServer={getTrendInstanceHost(item.sourceInstanceUrl)}
        resolving={Boolean(resolvingKeys[key])}
        currentUserId={currentUser.id}
        onReply={() => handleExternalReply(item, key)}
        onToggleLike={() => handleExternalToggleLike(item, key)}
        onToggleBoost={() => handleExternalToggleBoost(item, key)}
        onToggleBookmark={() => handleExternalToggleBookmark(item, key)}
        onOpenThread={() => handleExternalOpenThread(item, key)}
        onSelectAccount={(account) =>
          handleExternalSelectAccount(item, key, account)
        }
        onSelectHashtag={onSelectHashtag}
      />
    );
  }

  const resultCount = activeHashtag
    ? combinedHashtagItems.length
    : activeTrend
      ? statuses.length + externalStatuses.length
      : statuses.length;
  const ownInstanceHost = getTrendInstanceHost(client.instanceUrl);
  const hashtagExternalHosts = hashtagExternalInstances.map(getTrendInstanceHost);

  return (
    <section aria-label="Suche">
      <header className="sticky-header">
        <div className="header-bar" style={{ gap: 10 }}>
          {onBack && (
            <button
              type="button"
              className="icon-btn"
              onClick={onBack}
              aria-label="Zurück"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <div className="search-box" style={{ flex: 1 }}>
            <Search size={17} className="search-box-icon" />
            <input
              id="main-search-input"
              type="text"
              className="search-input"
              placeholder="Accounts (@user@server) oder Beiträge suchen…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus={!initialQuery.trim()}
            />
            {query && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setQuery('')}
                aria-label="Suche leeren"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="tabs-row" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accounts'}
            className={`tab-btn ${tab === 'accounts' ? 'active' : ''}`}
            onClick={() => setTab('accounts')}
          >
            Accounts {hasSearched ? `(${accounts.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'statuses'}
            className={`tab-btn ${tab === 'statuses' ? 'active' : ''}`}
            onClick={() => setTab('statuses')}
          >
            {activeTrend || activeHashtag ? 'Hashtag' : 'Beiträge'}{' '}
            {hasSearched ? `(${resultCount})` : ''}
          </button>
        </div>
      </header>

      {error && (
        <div style={{ padding: 16 }}>
          <div className="alert-box alert-error" role="alert">
            {error}
          </div>
        </div>
      )}

      {loading ? (
        <div className="loading-center search-loading" role="status">
          <span className="spinner" />
          <span>
            {activeHashtag
              ? 'Kombinierte Hashtag-Timeline wird geladen…'
              : fallbackLoading
                ? 'Keine Treffer bei gefolgten Accounts – andere Quellserver werden durchsucht…'
                : 'Suche läuft…'}
          </span>
        </div>
      ) : !hasSearched ? (
        <div className="empty-state">
          <h2>Fediverse durchsuchen</h2>
          <p>
            Gib einen Namen, ein Handle wie <code>@gotosocial@superseriousbusiness.org</code> oder
            ein Stichwort ein.
          </p>
        </div>
      ) : tab === 'accounts' ? (
        accounts.length === 0 ? (
          <div className="empty-state">
            <h2>Keine Accounts gefunden</h2>
            <p>Für Remote-Accounts hilft oft das vollständige Handle inkl. Domain.</p>
          </div>
        ) : (
          accounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              relationship={relationships[account.id]}
              currentUserId={currentUser.id}
              onSelectAccount={onSelectAccount}
              onToggleFollow={onToggleFollow}
              onToggleBlock={onToggleBlock}
            />
          ))
        )
      ) : activeHashtag ? (
        <div className="trending-search-results">
          <div className="alert-box alert-info trending-search-info">
            <strong>Kombinierte Hashtag-Timeline für #{activeHashtag.name}</strong>
            <span>
              {hashtagExternalHosts.length > 0
                ? `Föderierte Beiträge von ${ownInstanceHost} kombiniert mit externen Timelines (${hashtagExternalHosts.join(', ')}).`
                : `Föderierte Beiträge von ${ownInstanceHost}. Weitere Server kannst du in den Einstellungen für Trending & Hashtags konfigurieren.`}
            </span>
          </div>

          {externalErrors.length > 0 && (
            <div className="trending-external-errors" role="alert">
              {externalErrors.map((externalError) => (
                <div className="alert-box alert-error" key={externalError.instanceUrl}>
                  <strong>{getTrendInstanceHost(externalError.instanceUrl)}</strong>
                  <span>{externalError.message}</span>
                </div>
              ))}
            </div>
          )}

          {combinedHashtagItems.length > 0 ? (
            combinedHashtagItems.map((entry) =>
              entry.kind === 'local'
                ? renderStatusCard(entry.status)
                : renderExternalStatusCard(entry.item, entry.key),
            )
          ) : (
            <div className="empty-state">
              <h2>Keine Beiträge zu #{activeHashtag.name} gefunden</h2>
              <p>
                Weder dein Server noch die abgefragten externen Server haben aktuell öffentliche
                Beiträge zu diesem Hashtag geliefert.
              </p>
            </div>
          )}
        </div>
      ) : activeTrend ? (
        <div className="trending-search-results">
          <div className="alert-box alert-info trending-search-info">
            <strong>Zuerst Beiträge von gefolgten Accounts</strong>
            <span>
              Gefiltert aus den Suchtreffern deiner Instanz. Die Historie aller gefolgten
              Accounts wird nicht vollständig durchsucht.
            </span>
          </div>

          {statuses.length > 0 ? (
            statuses.map(renderStatusCard)
          ) : (
            <>
              <div className="trending-fallback-notice">
                <strong>Keine Beiträge von gefolgten Accounts gefunden</strong>
                <span>
                  {externalStatuses.length > 0
                    ? 'Stattdessen werden öffentliche Beiträge der anderen Trend-Quellserver angezeigt.'
                    : 'Auch die anderen Trend-Quellserver liefern keine zusätzlichen Beiträge.'}
                </span>
              </div>

              {externalErrors.length > 0 && (
                <div className="trending-external-errors" role="alert">
                  {externalErrors.map((externalError) => (
                    <div className="alert-box alert-error" key={externalError.instanceUrl}>
                      <strong>{getTrendInstanceHost(externalError.instanceUrl)}</strong>
                      <span>{externalError.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {externalStatuses.length > 0 ? (
                externalStatuses.map((item) => renderExternalStatusCard(item))
              ) : (
                <div className="empty-state">
                  <h2>Keine weiteren Beiträge gefunden</h2>
                  <p>
                    {alternativeInstances.length === 0
                      ? 'Für diesen Trend sind keine anderen Quellserver verfügbar.'
                      : 'Auf den anderen Quellservern waren keine öffentlichen Beiträge verfügbar.'}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      ) : statuses.length === 0 ? (
        <div className="empty-state">
          <h2>Keine Beiträge gefunden</h2>
          <p>Versuche es mit einem anderen Suchbegriff.</p>
        </div>
      ) : (
        statuses.map(renderStatusCard)
      )}
    </section>
  );
}
