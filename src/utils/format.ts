import DOMPurify from 'dompurify';
import type { Account, CustomEmoji } from '../types/mastodon';
import { buildEmojiMap, filterAllowedClasses, splitTextByEmojis } from './htmlSafety.ts';

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const now = Date.now();
  const diffSec = Math.max(0, Math.floor((now - date.getTime()) / 1000));

  if (diffSec < 45) return 'Jetzt';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} Min.`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} Std.`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} T.`;

  return date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatFullDate(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatCount(count: number): string {
  if (!count) return '';
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace('.', ',')} Mio.`;
  }
  if (count >= 10_000) {
    return `${(count / 1_000).toFixed(1).replace('.', ',')} Tsd.`;
  }
  if (count >= 1_000) {
    return count.toLocaleString('de-DE');
  }
  return String(count);
}

export function getDisplayName(account: Account): string {
  return account.display_name?.trim() || account.username;
}

export function formatHandle(account: Account, instanceHost?: string): string {
  if (account.acct.includes('@')) {
    return `@${account.acct}`;
  }
  if (instanceHost) {
    return `@${account.acct}@${instanceHost}`;
  }
  return `@${account.acct}`;
}

/**
 * Tags allowed in remote status/bio HTML. `img` is intentionally absent:
 * Mastodon never sends images in `content`, and allowing them would let
 * posts fetched directly from external instances embed tracking pixels.
 * Custom emoji images are inserted afterwards by Frondes itself.
 */
const STATUS_ALLOWED_TAGS = [
  'p',
  'br',
  'a',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'del',
];

const STATUS_ALLOWED_ATTR = ['href', 'class', 'rel', 'target', 'title'];

let inertDocument: Document | null = null;

/**
 * A document without a browsing context: elements created here never load
 * resources or run handlers, so it is safe for building markup.
 */
function getInertDocument(): Document {
  if (!inertDocument) {
    inertDocument = document.implementation.createHTMLDocument('');
  }
  return inertDocument;
}

/**
 * Replaces `:shortcode:` in all text nodes below `root` with emoji `<img>`
 * elements. Works on text nodes only, so shortcodes inside attributes are
 * never touched, and sets every attribute via DOM APIs (no string-built HTML).
 */
function insertCustomEmojis(root: Element, emojis?: CustomEmoji[]): void {
  const emojiMap = buildEmojiMap(emojis);
  if (emojiMap.size === 0) return;

  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode as Text);
  }

  for (const node of textNodes) {
    const segments = splitTextByEmojis(node.data, emojiMap);
    if (segments.length === 1 && segments[0].type === 'text') continue;

    const fragment = doc.createDocumentFragment();
    for (const segment of segments) {
      if (segment.type === 'text') {
        fragment.appendChild(doc.createTextNode(segment.value));
        continue;
      }
      const img = doc.createElement('img');
      img.setAttribute('src', segment.url);
      img.setAttribute('alt', `:${segment.shortcode}:`);
      img.setAttribute('title', `:${segment.shortcode}:`);
      img.setAttribute('class', 'custom-emoji');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('referrerpolicy', 'no-referrer');
      fragment.appendChild(img);
    }
    node.replaceWith(fragment);
  }
}

function sanitizeStatusDom(html: string): Element | null {
  // RETURN_DOM yields the <body> of an inert document; nothing here is live.
  const body = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: STATUS_ALLOWED_TAGS,
    ALLOWED_ATTR: STATUS_ALLOWED_ATTR,
    RETURN_DOM: true,
  });
  if (!body) return null;

  for (const el of Array.from(body.querySelectorAll('[class]'))) {
    const allowed = filterAllowedClasses(el.getAttribute('class'));
    if (allowed) {
      el.setAttribute('class', allowed);
    } else {
      el.removeAttribute('class');
    }
  }

  // Ensure external links open safely in a new tab
  for (const anchor of Array.from(body.querySelectorAll('a[href]'))) {
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
  }

  return body;
}

export interface SanitizedStatusContent {
  html: string;
  text: string;
}

export function sanitizeStatusContent(
  html: string,
  emojis?: CustomEmoji[],
): SanitizedStatusContent {
  const body = sanitizeStatusDom(html);
  if (!body) return { html: '', text: '' };
  const text = body.textContent || '';
  insertCustomEmojis(body, emojis);
  return { html: body.innerHTML, text };
}

export function sanitizeStatusHtml(html: string, emojis?: CustomEmoji[]): string {
  return sanitizeStatusContent(html, emojis).html;
}

export function sanitizeDisplayNameHtml(name: string, emojis?: CustomEmoji[]): string {
  // The name is only ever treated as text; emoji images are added via DOM APIs.
  const container = getInertDocument().createElement('span');
  container.textContent = name;
  insertCustomEmojis(container, emojis);
  return container.innerHTML;
}

export function stripHtml(html: string): string {
  return sanitizeStatusContent(html).text;
}
