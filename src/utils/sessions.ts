import type { Account, AuthSession } from '../types/mastodon';

export const LEGACY_SESSION_STORAGE_KEY = 'frondes_auth_session_v1';
export const SESSIONS_STORAGE_KEY = 'frondes_auth_sessions_v2';

export interface SessionStore {
  sessions: AuthSession[];
  activeKey: string | null;
}

export function getSessionKey(
  session: Pick<AuthSession, 'instanceUrl' | 'account'>,
): string {
  return JSON.stringify([session.instanceUrl.toLowerCase(), session.account.id]);
}

export function getSessionHost(instanceUrl: string): string {
  try {
    return new URL(instanceUrl).host;
  } catch {
    return instanceUrl.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
}

export function getQualifiedHandle(session: AuthSession): string {
  const acct = session.account.acct || session.account.username;
  if (acct.includes('@')) {
    return `@${acct}`;
  }
  const host = getSessionHost(session.instanceUrl);
  return host ? `@${acct}@${host}` : `@${acct}`;
}

function isValidSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AuthSession>;
  return (
    typeof candidate.instanceUrl === 'string' &&
    candidate.instanceUrl.length > 0 &&
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.length > 0 &&
    typeof candidate.account === 'object' &&
    candidate.account !== null &&
    typeof candidate.account.id === 'string' &&
    candidate.account.id.length > 0
  );
}

function normalizeStore(rawSessions: unknown[], rawActiveKey: unknown): SessionStore {
  const seen = new Set<string>();
  const sessions: AuthSession[] = [];
  for (const item of rawSessions) {
    if (!isValidSession(item)) continue;
    const key = getSessionKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    sessions.push(item);
  }

  if (sessions.length === 0) {
    return { sessions: [], activeKey: null };
  }

  const activeKey =
    typeof rawActiveKey === 'string' && seen.has(rawActiveKey)
      ? rawActiveKey
      : getSessionKey(sessions[0]);

  return { sessions, activeKey };
}

export function loadSessionStore(): SessionStore {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        sessions?: unknown;
        activeKey?: unknown;
      };
      if (Array.isArray(parsed?.sessions)) {
        return normalizeStore(parsed.sessions, parsed.activeKey);
      }
    }
  } catch {
    // Fall through to legacy migration
  }

  try {
    const legacyRaw = localStorage.getItem(LEGACY_SESSION_STORAGE_KEY);
    if (!legacyRaw) {
      return { sessions: [], activeKey: null };
    }
    const legacy = JSON.parse(legacyRaw) as unknown;
    if (!isValidSession(legacy)) {
      return { sessions: [], activeKey: null };
    }
    const migrated: SessionStore = {
      sessions: [legacy],
      activeKey: getSessionKey(legacy),
    };
    saveSessionStore(migrated);
    return migrated;
  } catch {
    return { sessions: [], activeKey: null };
  }
}

export function saveSessionStore(store: SessionStore): void {
  try {
    const normalized = normalizeStore(store.sessions, store.activeKey);
    if (normalized.sessions.length === 0) {
      localStorage.removeItem(SESSIONS_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(normalized));
    }
    localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
  } catch {
    // Non-fatal storage error
  }
}

export function getActiveSession(store: SessionStore): AuthSession | null {
  if (store.sessions.length === 0) return null;
  if (store.activeKey) {
    const match = store.sessions.find((s) => getSessionKey(s) === store.activeKey);
    if (match) return match;
  }
  return store.sessions[0];
}

export function upsertSessionInStore(
  store: SessionStore,
  session: AuthSession,
  options?: { activate?: boolean },
): SessionStore {
  const activate = options?.activate ?? true;
  const key = getSessionKey(session);
  const existingIndex = store.sessions.findIndex((s) => getSessionKey(s) === key);
  const sessions =
    existingIndex === -1
      ? [...store.sessions, session]
      : store.sessions.map((s, idx) => (idx === existingIndex ? session : s));

  const activeKey = activate || !store.activeKey ? key : store.activeKey;
  return { sessions, activeKey };
}

export function switchSessionInStore(store: SessionStore, key: string): SessionStore {
  const exists = store.sessions.some((s) => getSessionKey(s) === key);
  if (!exists || store.activeKey === key) return store;
  return { ...store, activeKey: key };
}

export function removeSessionFromStore(store: SessionStore, key: string): SessionStore {
  const removedIndex = store.sessions.findIndex((s) => getSessionKey(s) === key);
  if (removedIndex === -1) return store;

  const sessions = store.sessions.filter((_, idx) => idx !== removedIndex);
  if (sessions.length === 0) {
    return { sessions: [], activeKey: null };
  }

  if (store.activeKey !== key) {
    return { sessions, activeKey: store.activeKey };
  }

  const nextIndex = Math.min(removedIndex, sessions.length - 1);
  return {
    sessions,
    activeKey: getSessionKey(sessions[nextIndex]),
  };
}

export function updateSessionAccountInStore(
  store: SessionStore,
  key: string,
  account: Account,
): SessionStore {
  let changed = false;
  const sessions = store.sessions.map((session) => {
    if (getSessionKey(session) !== key) return session;
    changed = true;
    return { ...session, account };
  });
  return changed ? { ...store, sessions } : store;
}
