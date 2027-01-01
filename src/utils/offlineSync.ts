import type { FediverseClient } from '../api/client';
import type { Status } from '../types/mastodon';
import { isScheduledStatus } from './scheduledStatuses.ts';
import { normalizeMaxCachedStatuses, type OutboxItem } from './offline.ts';

const CONNECTIVITY_ERROR = 'Keine Internetverbindung. Der Sync wurde nicht gestartet.';

export async function checkInternetConnection(
  client: Pick<FediverseClient, 'instanceUrl' | 'isDemo'>,
  options: { timeoutMs?: number; online?: boolean } = {},
): Promise<void> {
  const online =
    options.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  if (!online) throw new Error(CONNECTIVITY_ERROR);
  if (client.isDemo) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const instanceUrl = client.instanceUrl.replace(/\/+$/, '');
    const response = await fetch(`${instanceUrl}/api/v1/instance`, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch {
    throw new Error(CONNECTIVITY_ERROR);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchLatestStatuses(
  client: Pick<FediverseClient, 'getHomeTimeline'>,
  limit: number,
  signal?: AbortSignal,
): Promise<Status[]> {
  const target = normalizeMaxCachedStatuses(limit);
  const statuses = new Map<string, Status>();
  let maxId: string | undefined;
  const seenPages = new Set<string>();

  while (statuses.size < target) {
    const pageSize = Math.min(40, target - statuses.size);
    const page = await client.getHomeTimeline(maxId, pageSize, undefined, signal);
    for (const status of page.items) {
      if (!statuses.has(status.id)) statuses.set(status.id, status);
    }
    if (page.items.length === 0 || !page.nextMaxId || seenPages.has(page.nextMaxId)) break;
    seenPages.add(page.nextMaxId);
    maxId = page.nextMaxId;
  }

  return Array.from(statuses.values());
}

export async function publishOutboxItem(
  client: Pick<FediverseClient, 'uploadMedia' | 'createStatus'>,
  item: OutboxItem,
): Promise<Status> {
  const mediaIds: string[] = [];
  for (const media of item.media) {
    if (media.kind === 'existing') {
      mediaIds.push(media.mediaId);
      continue;
    }
    const file = new File([media.blob], media.name, {
      type: media.mimeType || media.blob.type,
      lastModified: new Date(item.createdAt).getTime(),
    });
    const uploaded = await client.uploadMedia(file, media.description.trim() || undefined);
    mediaIds.push(uploaded.id);
  }

  const created = await client.createStatus({
    ...item.payload,
    media_ids: mediaIds.length > 0 ? mediaIds : undefined,
    scheduled_at: undefined,
    idempotencyKey: item.id,
  });
  if (isScheduledStatus(created)) {
    throw new Error('Der Server hat den Beitrag unerwartet als geplant gespeichert.');
  }
  return created;
}
