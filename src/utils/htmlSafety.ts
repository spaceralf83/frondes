/**
 * Pure, DOM-free helpers for rendering untrusted Fediverse HTML safely.
 * Kept separate from format.ts so they can be unit-tested in Node.
 */

/**
 * Classes that Mastodon/GoToSocial emit in status and bio HTML and that Frondes
 * relies on (e.g. `hashtag` for in-app hashtag navigation). Every other class
 * from remote content is dropped so untrusted posts cannot borrow Frondes' own
 * CSS classes (overlays, modals, buttons) to spoof UI.
 */
export const STATUS_CLASS_ALLOWLIST: ReadonlySet<string> = new Set([
  'mention',
  'hashtag',
  'u-url',
  'h-card',
  'invisible',
  'ellipsis',
  'quote-inline',
]);

/** Returns the allowlisted subset of a `class` attribute, or `''` if none remain. */
export function filterAllowedClasses(classAttr: string | null | undefined): string {
  if (!classAttr) return '';
  const kept: string[] = [];
  for (const cls of classAttr.split(/\s+/)) {
    if (cls && STATUS_CLASS_ALLOWLIST.has(cls) && !kept.includes(cls)) {
      kept.push(cls);
    }
  }
  return kept.join(' ');
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  );
}

/**
 * Validates a custom emoji image URL. Absolute `https:` URLs and local offline
 * `blob:` URLs with an allowed source are accepted, plus `http:` on loopback
 * hosts for local development. Returns the normalized URL or `null`.
 */
export function getSafeEmojiUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol === 'https:') return parsed.href;
  if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) return parsed.href;
  if (parsed.protocol === 'blob:') {
    try {
      const source = new URL(parsed.href.slice('blob:'.length));
      if (source.protocol === 'https:') return parsed.href;
      if (source.protocol === 'http:' && isLoopbackHost(source.hostname)) return parsed.href;
    } catch {
      return null;
    }
  }
  return null;
}

/** Shortcodes as used by Mastodon/GoToSocial: letters, digits and underscores. */
const SHORTCODE_PATTERN = /^[A-Za-z0-9_]+$/;

export function isValidEmojiShortcode(shortcode: unknown): shortcode is string {
  return typeof shortcode === 'string' && SHORTCODE_PATTERN.test(shortcode);
}

export interface EmojiTextSegment {
  type: 'text';
  value: string;
}

export interface EmojiImageSegment {
  type: 'emoji';
  shortcode: string;
  url: string;
}

export type EmojiSegment = EmojiTextSegment | EmojiImageSegment;

/**
 * Builds a shortcode → safe URL map, dropping entries with invalid shortcodes
 * or unsafe URLs.
 */
export function buildEmojiMap(
  emojis: ReadonlyArray<{ shortcode?: unknown; url?: unknown }> | null | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const emoji of emojis || []) {
    if (!isValidEmojiShortcode(emoji.shortcode)) continue;
    const url = getSafeEmojiUrl(emoji.url);
    if (url) map.set(emoji.shortcode, url);
  }
  return map;
}

/**
 * Splits plain text into text and emoji segments. Callers must render text
 * segments as text nodes and emoji segments via DOM APIs, never via string
 * concatenation into HTML.
 */
export function splitTextByEmojis(text: string, emojiMap: Map<string, string>): EmojiSegment[] {
  if (!text || emojiMap.size === 0 || !text.includes(':')) {
    return [{ type: 'text', value: text }];
  }
  const segments: EmojiSegment[] = [];
  const pattern = /:([A-Za-z0-9_]+):/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const url = emojiMap.get(match[1]);
    if (!url) {
      // Allow the closing colon to start the next shortcode (":a::b:").
      pattern.lastIndex = match.index + 1;
      continue;
    }
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'emoji', shortcode: match[1], url });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}
