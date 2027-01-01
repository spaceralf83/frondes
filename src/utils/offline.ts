import type {
  Account,
  CreateStatusPayload,
  CustomEmoji,
  MediaAttachment,
  ScheduledStatus,
  Status,
} from '../types/mastodon';

export const MIN_CACHED_STATUSES = 1;
export const MAX_CACHED_STATUSES = 500;
export const DEFAULT_CACHED_STATUSES = 50;

export interface OfflineSettings {
  enabled: boolean;
  maxCachedStatuses: number;
}

export const DEFAULT_OFFLINE_SETTINGS: OfflineSettings = {
  enabled: false,
  maxCachedStatuses: DEFAULT_CACHED_STATUSES,
};

export type OutboxMedia =
  | { kind: 'existing'; mediaId: string }
  | {
      kind: 'new';
      id: string;
      name: string;
      mimeType: string;
      blob: Blob;
      description: string;
    };

export interface OutboxItem {
  id: string;
  sessionKey: string;
  createdAt: string;
  payload: CreateStatusPayload;
  media: OutboxMedia[];
}

export interface CachedTimeline {
  sessionKey: string;
  statuses: Status[];
  scheduledStatuses: ScheduledStatus[];
  updatedAt: string;
}

const SETTINGS_PREFIX = 'frondes_offline_settings_v1:';

export function normalizeMaxCachedStatuses(value: number | string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_CACHED_STATUSES;
  return Math.min(
    MAX_CACHED_STATUSES,
    Math.max(MIN_CACHED_STATUSES, Math.round(parsed)),
  );
}

export function parseOfflineSettings(value: string | null): OfflineSettings {
  if (!value) return { ...DEFAULT_OFFLINE_SETTINGS };
  try {
    const parsed = JSON.parse(value) as Partial<OfflineSettings>;
    return {
      enabled: parsed.enabled === true,
      maxCachedStatuses: normalizeMaxCachedStatuses(
        parsed.maxCachedStatuses ?? DEFAULT_CACHED_STATUSES,
      ),
    };
  } catch {
    return { ...DEFAULT_OFFLINE_SETTINGS };
  }
}

export function loadOfflineSettings(sessionKey: string | null): OfflineSettings {
  if (!sessionKey || typeof localStorage === 'undefined') {
    return { ...DEFAULT_OFFLINE_SETTINGS };
  }
  return parseOfflineSettings(
    localStorage.getItem(`${SETTINGS_PREFIX}${encodeURIComponent(sessionKey)}`),
  );
}

export function saveOfflineSettings(sessionKey: string, settings: OfflineSettings): void {
  const normalized: OfflineSettings = {
    enabled: settings.enabled,
    maxCachedStatuses: normalizeMaxCachedStatuses(settings.maxCachedStatuses),
  };
  localStorage.setItem(
    `${SETTINGS_PREFIX}${encodeURIComponent(sessionKey)}`,
    JSON.stringify(normalized),
  );
}

export function removeOfflineSettings(sessionKey: string): void {
  localStorage.removeItem(`${SETTINGS_PREFIX}${encodeURIComponent(sessionKey)}`);
}

function statusTime(status: Status): number {
  const time = new Date(status.created_at).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function mergeAndTrimStatuses(
  lists: ReadonlyArray<ReadonlyArray<Status>>,
  limit: number,
): Status[] {
  const byId = new Map<string, Status>();
  for (const list of lists) {
    for (const status of list) {
      if (!byId.has(status.id)) byId.set(status.id, status);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => statusTime(b) - statusTime(a))
    .slice(0, normalizeMaxCachedStatuses(limit));
}

export function sortOutboxItems(items: OutboxItem[], oldestFirst = false): OutboxItem[] {
  return [...items].sort((a, b) => {
    const difference = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return oldestFirst ? difference : -difference;
  });
}

export function createOutboxItem(
  sessionKey: string,
  payload: CreateStatusPayload,
  media: OutboxMedia[],
  now = new Date(),
): OutboxItem {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `offline-${now.getTime()}-${Math.random().toString(36).slice(2)}`;
  return {
    id,
    sessionKey,
    createdAt: now.toISOString(),
    payload: { ...payload, scheduled_at: undefined, media_ids: undefined },
    media,
  };
}

function addUrl(urls: Set<string>, value: string | null | undefined): void {
  if (!value) return;
  if (/^https?:\/\//i.test(value)) urls.add(value);
}

function addAccountUrls(urls: Set<string>, account: Account): void {
  addUrl(urls, account.avatar);
  addUrl(urls, account.avatar_static);
  addUrl(urls, account.header);
  addUrl(urls, account.header_static);
  for (const emoji of account.emojis || []) addEmojiUrls(urls, emoji);
}

function addEmojiUrls(urls: Set<string>, emoji: CustomEmoji): void {
  addUrl(urls, emoji.url);
  addUrl(urls, emoji.static_url);
}

function addMediaUrls(urls: Set<string>, media: MediaAttachment): void {
  addUrl(urls, media.url);
  addUrl(urls, media.preview_url);
}

export function collectCachedMediaUrls(timeline: Pick<CachedTimeline, 'statuses' | 'scheduledStatuses'>): string[] {
  const urls = new Set<string>();
  const visitStatus = (status: Status) => {
    addAccountUrls(urls, status.account);
    for (const emoji of status.emojis || []) addEmojiUrls(urls, emoji);
    for (const media of status.media_attachments) addMediaUrls(urls, media);
    if (status.reblog) visitStatus(status.reblog);
  };
  for (const status of timeline.statuses) visitStatus(status);
  for (const scheduled of timeline.scheduledStatuses) {
    for (const media of scheduled.media_attachments) addMediaUrls(urls, media);
  }
  return Array.from(urls);
}

function localizeAccount(account: Account, resolveUrl: (url: string) => string): Account {
  return {
    ...account,
    avatar: resolveUrl(account.avatar),
    avatar_static: account.avatar_static ? resolveUrl(account.avatar_static) : account.avatar_static,
    header: resolveUrl(account.header),
    header_static: account.header_static ? resolveUrl(account.header_static) : account.header_static,
    emojis: account.emojis?.map((emoji) => ({
      ...emoji,
      url: resolveUrl(emoji.url),
      static_url: resolveUrl(emoji.static_url),
    })),
  };
}

function localizeMedia(media: MediaAttachment, resolveUrl: (url: string) => string): MediaAttachment {
  return {
    ...media,
    url: resolveUrl(media.url),
    preview_url: media.preview_url ? resolveUrl(media.preview_url) : media.preview_url,
  };
}

export function localizeStatus(status: Status, resolveUrl: (url: string) => string): Status {
  return {
    ...status,
    account: localizeAccount(status.account, resolveUrl),
    emojis: status.emojis?.map((emoji) => ({
      ...emoji,
      url: resolveUrl(emoji.url),
      static_url: resolveUrl(emoji.static_url),
    })),
    media_attachments: status.media_attachments.map((media) => localizeMedia(media, resolveUrl)),
    reblog: status.reblog ? localizeStatus(status.reblog, resolveUrl) : null,
  };
}

export function localizeScheduledStatus(
  status: ScheduledStatus,
  resolveUrl: (url: string) => string,
): ScheduledStatus {
  return {
    ...status,
    media_attachments: status.media_attachments.map((media) => localizeMedia(media, resolveUrl)),
  };
}
