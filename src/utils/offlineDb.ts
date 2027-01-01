import {
  localizeScheduledStatus,
  localizeStatus,
  sortOutboxItems,
  type CachedTimeline,
  type OutboxItem,
} from './offline';

const DB_NAME = 'frondes-offline';
const DB_VERSION = 1;
const TIMELINE_STORE = 'timelines';
const MEDIA_STORE = 'media';
const OUTBOX_STORE = 'outbox';

interface MediaRecord {
  key: string;
  sessionKey: string;
  url: string;
  blob: Blob;
  cachedAt: string;
}

export interface LocalizedCachedTimeline extends CachedTimeline {
  objectUrls: string[];
}

export interface MediaCacheResult {
  cached: number;
  failed: string[];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Dieser Browser unterstützt keine lokale Offline-Speicherung.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TIMELINE_STORE)) {
        db.createObjectStore(TIMELINE_STORE, { keyPath: 'sessionKey' });
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        const store = db.createObjectStore(MEDIA_STORE, { keyPath: 'key' });
        store.createIndex('sessionKey', 'sessionKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
        store.createIndex('sessionKey', 'sessionKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline-Datenbank konnte nicht geöffnet werden.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline-Datenzugriff fehlgeschlagen.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('Offline-Speicherung abgebrochen.'));
    transaction.onerror = () => reject(transaction.error || new Error('Offline-Speicherung fehlgeschlagen.'));
  });
}

async function readStore<T>(
  storeName: string,
  read: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(storeName, 'readonly');
    const result = await requestResult(read(transaction.objectStore(storeName)));
    await transactionDone(transaction);
    return result;
  } finally {
    db.close();
  }
}

function mediaKey(sessionKey: string, url: string): string {
  return JSON.stringify([sessionKey, url]);
}

export async function getCachedTimeline(sessionKey: string): Promise<CachedTimeline | null> {
  const result = await readStore<CachedTimeline | undefined>(TIMELINE_STORE, (store) =>
    store.get(sessionKey),
  );
  return result || null;
}

export async function saveCachedTimeline(timeline: CachedTimeline): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(TIMELINE_STORE, 'readwrite');
    transaction.objectStore(TIMELINE_STORE).put(timeline);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function getMediaRecords(sessionKey: string): Promise<MediaRecord[]> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(MEDIA_STORE, 'readonly');
    const index = transaction.objectStore(MEDIA_STORE).index('sessionKey');
    const records = await requestResult(index.getAll(sessionKey) as IDBRequest<MediaRecord[]>);
    await transactionDone(transaction);
    return records;
  } finally {
    db.close();
  }
}

export async function getLocalizedCachedTimeline(
  sessionKey: string,
): Promise<LocalizedCachedTimeline | null> {
  const timeline = await getCachedTimeline(sessionKey);
  if (!timeline) return null;
  const records = await getMediaRecords(sessionKey);
  const objectUrls: string[] = [];
  const localizedUrls = new Map<string, string>();
  for (const record of records) {
    const objectUrl = URL.createObjectURL(record.blob);
    objectUrls.push(objectUrl);
    localizedUrls.set(record.url, objectUrl);
  }
  const resolveUrl = (url: string) => localizedUrls.get(url) || url;
  return {
    ...timeline,
    statuses: timeline.statuses.map((status) => localizeStatus(status, resolveUrl)),
    scheduledStatuses: timeline.scheduledStatuses.map((status) =>
      localizeScheduledStatus(status, resolveUrl),
    ),
    objectUrls,
  };
}

export async function cacheMedia(
  sessionKey: string,
  urls: string[],
  signal?: AbortSignal,
): Promise<MediaCacheResult> {
  const existing = await getMediaRecords(sessionKey);
  const knownUrls = new Set(existing.map((record) => record.url));
  const missingUrls = Array.from(new Set(urls)).filter((url) => !knownUrls.has(url));
  const downloaded: MediaRecord[] = [];
  const failed: string[] = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < missingUrls.length) {
      const url = missingUrls[cursor];
      cursor += 1;
      if (signal?.aborted) {
        failed.push(url);
        continue;
      }
      try {
        const response = await fetch(url, { signal, credentials: 'omit' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        downloaded.push({
          key: mediaKey(sessionKey, url),
          sessionKey,
          url,
          blob,
          cachedAt: new Date().toISOString(),
        });
      } catch {
        failed.push(url);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(4, missingUrls.length) }, () => worker()),
  );

  if (downloaded.length > 0) {
    const db = await openDatabase();
    try {
      const transaction = db.transaction(MEDIA_STORE, 'readwrite');
      const store = transaction.objectStore(MEDIA_STORE);
      for (const record of downloaded) store.put(record);
      await transactionDone(transaction);
    } finally {
      db.close();
    }
  }

  return { cached: downloaded.length, failed };
}

export async function pruneMedia(sessionKey: string, retainedUrls: string[]): Promise<void> {
  const retained = new Set(retainedUrls);
  const records = await getMediaRecords(sessionKey);
  const obsolete = records.filter((record) => !retained.has(record.url));
  if (obsolete.length === 0) return;
  const db = await openDatabase();
  try {
    const transaction = db.transaction(MEDIA_STORE, 'readwrite');
    const store = transaction.objectStore(MEDIA_STORE);
    for (const record of obsolete) store.delete(record.key);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function addOutboxItem(item: OutboxItem): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(OUTBOX_STORE, 'readwrite');
    transaction.objectStore(OUTBOX_STORE).put(item);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function getOutboxItems(sessionKey: string): Promise<OutboxItem[]> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(OUTBOX_STORE, 'readonly');
    const index = transaction.objectStore(OUTBOX_STORE).index('sessionKey');
    const items = await requestResult(index.getAll(sessionKey) as IDBRequest<OutboxItem[]>);
    await transactionDone(transaction);
    return sortOutboxItems(items);
  } finally {
    db.close();
  }
}

export async function deleteOutboxItem(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(OUTBOX_STORE, 'readwrite');
    transaction.objectStore(OUTBOX_STORE).delete(id);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function deleteOfflineAccountData(sessionKey: string): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(
      [TIMELINE_STORE, MEDIA_STORE, OUTBOX_STORE],
      'readwrite',
    );
    transaction.objectStore(TIMELINE_STORE).delete(sessionKey);
    const mediaIndex = transaction.objectStore(MEDIA_STORE).index('sessionKey');
    const outboxIndex = transaction.objectStore(OUTBOX_STORE).index('sessionKey');
    const mediaKeys = await requestResult(mediaIndex.getAllKeys(sessionKey));
    const outboxKeys = await requestResult(outboxIndex.getAllKeys(sessionKey));
    for (const key of mediaKeys) transaction.objectStore(MEDIA_STORE).delete(key);
    for (const key of outboxKeys) transaction.objectStore(OUTBOX_STORE).delete(key);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export function revokeLocalizedTimeline(timeline: LocalizedCachedTimeline | null): void {
  if (!timeline) return;
  for (const url of timeline.objectUrls) URL.revokeObjectURL(url);
}

export type { MediaRecord };
