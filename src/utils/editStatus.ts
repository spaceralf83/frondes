import type {
  EditStatusMediaAttribute,
  MediaAttachment,
  ScheduledStatus,
  StatusVisibility,
} from '../types/mastodon';

/**
 * Converts Mastodon status HTML to plain text as a fallback when
 * `/api/v1/statuses/:id/source` is not available on an instance.
 */
export function htmlToPlainText(html: string): string {
  if (!html) return '';

  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/?(?:p|div)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '');

  const decoded = withBreaks
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });

  return decoded.replace(/\r\n/g, '\n').trim();
}

export interface ScheduledEditComparisonInput {
  status: string;
  spoiler_text?: string;
  sensitive?: boolean;
  visibility?: StatusVisibility;
  mediaChanged: boolean;
}

/**
 * Returns true if any non-time property of a scheduled status was modified,
 * meaning Mastodon's `PUT /api/v1/scheduled_statuses/:id` (which only accepts
 * `scheduled_at`) is insufficient and the scheduled status must be recreated.
 */
export function hasScheduledContentChanges(
  original: ScheduledStatus,
  next: ScheduledEditComparisonInput,
): boolean {
  if (next.mediaChanged) return true;

  const origText = (original.params.text || '').trim();
  const nextText = next.status.trim();
  if (origText !== nextText) return true;

  const origSpoiler = (original.params.spoiler_text || '').trim();
  const nextSpoiler = (next.spoiler_text || '').trim();
  if (origSpoiler !== nextSpoiler) return true;

  const origSensitive = Boolean(original.params.sensitive || origSpoiler.length > 0);
  const nextSensitive = Boolean(next.sensitive || nextSpoiler.length > 0);
  if (origSensitive !== nextSensitive) return true;

  const origVisibility = original.params.visibility || 'public';
  const nextVisibility = next.visibility || 'public';
  if (origVisibility !== nextVisibility) return true;

  return false;
}

export function buildMediaAttributes(
  attachments: ReadonlyArray<{ id: string; description: string }>,
): EditStatusMediaAttribute[] {
  return attachments.map((item) => ({
    id: item.id,
    description: item.description.trim(),
  }));
}

function guessExtensionFromMime(mime: string, kind: MediaAttachment['type']): string {
  const subtype = mime.split('/')[1]?.split(';')[0]?.toLowerCase();
  if (subtype === 'jpeg') return 'jpg';
  if (subtype && /^[a-z0-9]+$/.test(subtype)) return subtype;
  if (kind === 'video' || kind === 'gifv') return 'mp4';
  if (kind === 'audio') return 'mp3';
  return 'png';
}

/**
 * Downloads an existing scheduled media attachment so it can be re-uploaded
 * when recreating a scheduled status (Mastodon does not allow reusing a media
 * ID that is already bound to an existing scheduled status).
 */
export async function fetchMediaAsFile(media: MediaAttachment): Promise<File> {
  let response: Response;
  try {
    response = await fetch(media.url);
  } catch {
    throw new Error(
      'Ein vorhandener Medienanhang konnte für die Bearbeitung nicht neu geladen werden. Bitte entferne ihn und hänge die Datei erneut an.',
    );
  }

  if (!response.ok) {
    throw new Error(
      'Ein vorhandener Medienanhang konnte nicht geladen werden. Bitte entferne ihn und hänge die Datei erneut an.',
    );
  }

  const blob = await response.blob();
  const mime =
    blob.type ||
    (media.type === 'video' || media.type === 'gifv'
      ? 'video/mp4'
      : media.type === 'audio'
        ? 'audio/mpeg'
        : 'image/png');
  const ext = guessExtensionFromMime(mime, media.type);
  const fileName = `attachment-${media.id}.${ext}`;
  return new File([blob], fileName, { type: mime });
}
