import type { SourcedStatus } from '../api/trends';
import type { Status, StatusTag } from '../types/mastodon';
import { getExternalStatusKey } from './remoteResolve.ts';
import { normalizeTrendInstance } from './trendInstances.ts';

export interface HashtagTimelineContext {
  name: string;
  posterInstanceUrl?: string;
}

export type CombinedHashtagItem =
  | {
      kind: 'local';
      key: string;
      status: Status;
    }
  | {
      kind: 'external';
      key: string;
      item: SourcedStatus;
    };

export interface HashtagAnchorInfo {
  href?: string | null;
  text?: string | null;
  classList?: string[];
  rel?: string | null;
}

function normalizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
}

function extractOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function extractTagFromPath(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const parsed = new URL(href);
    const match = parsed.pathname.match(
      /\/(?:tags?|hashtags?|explore\/tags)\/([^/?#]+)\/?$/i,
    );
    if (!match?.[1]) return null;
    const decoded = decodeURIComponent(match[1]).trim().replace(/^#+/, '');
    if (!decoded || /\s/.test(decoded)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function extractTagFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith('#')) return null;
  const body = trimmed.replace(/^#+/, '');
  if (!body || /\s/.test(body)) return null;
  return body;
}

function cleanTagName(name: string): string {
  return name.trim().replace(/^#+/, '');
}

export function extractClickedHashtag(
  anchor: HashtagAnchorInfo,
  tags?: StatusTag[],
): string | null {
  const textTag = extractTagFromText(anchor.text);
  const normalizedHref = normalizeHttpUrl(anchor.href);

  if (normalizedHref && tags && tags.length > 0) {
    const matchedByUrl = tags.find(
      (tag) => normalizeHttpUrl(tag.url) === normalizedHref,
    );
    if (matchedByUrl) {
      const cleaned = cleanTagName(matchedByUrl.name);
      if (cleaned) {
        if (textTag && textTag.toLowerCase() === cleaned.toLowerCase()) {
          return textTag;
        }
        return cleaned;
      }
    }
  }

  const hasHashtagClass = (anchor.classList || []).some(
    (cls) => cls.toLowerCase() === 'hashtag',
  );
  const hasTagRel = (anchor.rel || '')
    .split(/\s+/)
    .some((token) => token.toLowerCase() === 'tag');
  const pathTag = extractTagFromPath(anchor.href);
  const matchedByText =
    textTag && tags
      ? tags.find(
          (tag) => cleanTagName(tag.name).toLowerCase() === textTag.toLowerCase(),
        )
      : undefined;

  if (textTag && (hasHashtagClass || hasTagRel || Boolean(pathTag) || Boolean(matchedByText))) {
    return textTag;
  }

  if (hasHashtagClass || hasTagRel) {
    return pathTag || textTag || null;
  }

  return null;
}

export function extractPosterInstanceUrl(
  status: Pick<Status, 'account' | 'url' | 'uri' | 'reblog'>,
  sourceServer?: string,
  linkHref?: string | null,
): string | undefined {
  const target = status.reblog || status;
  const acctParts = (target.account?.acct || '').trim().replace(/^@+/, '').split('@');
  const acctHost = acctParts.length === 2 && acctParts[1] ? acctParts[1] : null;

  const candidates: Array<string | null | undefined> = [
    extractOrigin(target.account?.url),
    acctHost ? `https://${acctHost}` : null,
    extractOrigin(target.url),
    extractOrigin(target.uri),
    sourceServer,
    extractOrigin(linkHref),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return normalizeTrendInstance(candidate);
    } catch {
      continue;
    }
  }

  return undefined;
}

export function getHashtagTimelineInstances(
  configuredInstances: string[],
  currentInstanceUrl: string,
  posterInstanceUrl?: string | null,
): string[] {
  const seenHosts = new Set<string>();
  try {
    seenHosts.add(new URL(currentInstanceUrl).host.toLowerCase());
  } catch {
    // Ignore malformed currentInstanceUrl
  }

  const instances: string[] = [];
  const addInstance = (raw: string | null | undefined) => {
    if (!raw) return;
    try {
      const normalized = normalizeTrendInstance(raw);
      const host = new URL(normalized).host.toLowerCase();
      if (seenHosts.has(host)) return;
      seenHosts.add(host);
      instances.push(normalized);
    } catch {
      return;
    }
  };

  addInstance(posterInstanceUrl);
  for (const configured of configuredInstances) {
    addInstance(configured);
  }

  return instances;
}

function getCanonicalStatusKey(status: Status, fallback: string): string {
  const target = status.reblog || status;
  return (
    normalizeHttpUrl(target.uri) ||
    normalizeHttpUrl(target.url) ||
    fallback
  );
}

export function mergeHashtagTimeline(
  localStatuses: Status[],
  externalStatuses: SourcedStatus[],
): CombinedHashtagItem[] {
  const seenCanonicalKeys = new Set<string>();
  const combined: CombinedHashtagItem[] = [];

  for (const status of localStatuses) {
    const canonicalKey = getCanonicalStatusKey(status, `local:${status.id}`);
    if (seenCanonicalKeys.has(canonicalKey)) continue;
    seenCanonicalKeys.add(canonicalKey);
    combined.push({
      kind: 'local',
      key: `local:${status.id}`,
      status,
    });
  }

  for (const item of externalStatuses) {
    const externalKey = getExternalStatusKey(item);
    const canonicalKey = getCanonicalStatusKey(item.status, `ext:${externalKey}`);
    if (seenCanonicalKeys.has(canonicalKey)) continue;
    seenCanonicalKeys.add(canonicalKey);
    combined.push({
      kind: 'external',
      key: externalKey,
      item,
    });
  }

  return combined.sort((a, b) => {
    const aTime = Date.parse(
      a.kind === 'local' ? a.status.created_at : a.item.status.created_at,
    );
    const bTime = Date.parse(
      b.kind === 'local' ? b.status.created_at : b.item.status.created_at,
    );
    const difference = bTime - aTime;
    return Number.isFinite(difference) ? difference : 0;
  });
}
