import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { FediverseClient } from '../api/client';
import {
  fetchTagTimelines,
  type AggregatedTrend,
  type SourcedStatus,
  type TrendInstanceError,
} from '../api/trends';
import type { Account, Relationship, Status } from '../types/mastodon';
import { getTrendInstanceHost } from '../utils/trendInstances';
import {
  filterFollowedStatuses,
  getAlternativeTrendInstances,
} from '../utils/trendingStatuses';
import { AccountRow } from './AccountRow';
import { StatusCard } from './StatusCard';

interface SearchViewProps {
  client: FediverseClient;
  currentUser: Account;
  initialQuery?: string;
  trend?: AggregatedTrend;
  relationships: Record<string, Relationship>;
  onEnsureRelationships: (ids: string[]) => Promise<void>;
  onToggleFollow: (accountId: string, currentlyFollowing: boolean) => Promise<void>;
  onToggleBlock: (accountId: string, currentlyBlocking: boolean) => Promise<void>;
  onReply: (status: Status) => void;
  onToggleLike: (status: Status) => Promise<void>;
  onToggleBoost: (status: Status) => Promise<void>;
  onToggleBookmark: (status: Status) => Promise<void>;
  onOpenThread: (status: Status) => void;
  onSelectAccount: (account: Account) => void;
}

export function SearchView({
  client,
  currentUser,
  initialQuery = '',
  trend,
  relationships,
  onEnsureRelationships,
  onToggleFollow,
  onToggleBlock,
  onReply,
  onToggleLike,
  onToggleBoost,
  onToggleBookmark,
  onOpenThread,
  onSelectAccount,
}: SearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<'accounts' | 'statuses'>(
    initialQuery.trim().startsWith('#') ? 'statuses' : 'accounts',
  );
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [externalStatuses, setExternalStatuses] = useState<SourcedStatus[]>([]);
  const [externalErrors, setExternalErrors] = useState<TrendInstanceError[]>([]);
  const [loading, setLoading] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const normalizedQuery = query.trim().replace(/^#+/, '').toLowerCase();
  const activeTrend =
    trend && normalizedQuery === trend.name.trim().replace(/^#+/, '').toLowerCase()
      ? trend
      : undefined;
  const alternativeInstances = activeTrend
    ? getAlternativeTrendInstances(activeTrend, client.instanceUrl)
    : [];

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
      setHasSearched(false);
      setFallbackLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    let controller: AbortController | null = null;
    const timer = window.setTimeout(async () => {
      const requestController = new AbortController();
      controller = requestController;
      setLoading(true);
      setFallbackLoading(false);
      setHasSearched(false);
      setExternalStatuses([]);
      setExternalErrors([]);
      setError(null);

      try {
        const res = await client.search(trimmed, undefined, true);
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
          const statusRelationships = await client.getRelationships(accountIds);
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
          void onEnsureRelationships(res.accounts.map((account) => account.id));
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
    }, 320);

    return () => {
      cancelled = true;
      controller?.abort();
      window.clearTimeout(timer);
    };
  }, [query, client, activeTrend, onEnsureRelationships]);

  function renderStatusCard(status: Status) {
    return (
      <StatusCard
        key={status.id}
        status={status}
        currentUserId={currentUser.id}
        onReply={onReply}
        onToggleLike={onToggleLike}
        onToggleBoost={onToggleBoost}
        onToggleBookmark={async (target) => {
          await onToggleBookmark(target);
          setStatuses((previous) =>
            previous.map((item) => {
              if (item.id === target.id) {
                return { ...item, bookmarked: !item.bookmarked };
              }
              if (item.reblog && item.reblog.id === target.id) {
                return {
                  ...item,
                  reblog: { ...item.reblog, bookmarked: !item.reblog.bookmarked },
                };
              }
              return item;
            }),
          );
        }}
        onOpenThread={onOpenThread}
        onSelectAccount={onSelectAccount}
      />
    );
  }

  const resultCount = activeTrend
    ? statuses.length + externalStatuses.length
    : statuses.length;

  return (
    <section aria-label="Suche">
      <header className="sticky-header">
        <div className="header-bar" style={{ gap: 10 }}>
          <div className="search-box" style={{ flex: 1 }}>
            <Search size={17} className="search-box-icon" />
            <input
              id="main-search-input"
              type="text"
              className="search-input"
              placeholder="Accounts (@user@server) oder Beiträge suchen…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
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
            {activeTrend ? 'Hashtag' : 'Beiträge'} {hasSearched ? `(${resultCount})` : ''}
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
            {fallbackLoading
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
                externalStatuses.map((item) => (
                  <StatusCard
                    key={item.status.uri || `${item.sourceInstanceUrl}:${item.status.id}`}
                    status={item.status}
                    sourceServer={getTrendInstanceHost(item.sourceInstanceUrl)}
                    currentUserId={currentUser.id}
                    onReply={onReply}
                    onToggleLike={onToggleLike}
                    onToggleBoost={onToggleBoost}
                    onOpenThread={onOpenThread}
                    onSelectAccount={onSelectAccount}
                  />
                ))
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
