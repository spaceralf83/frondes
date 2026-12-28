import type { CreateStatusResult, ScheduledStatus } from '../types/mastodon';

/** Mastodon API requires scheduled_at to be at least 5 minutes in the future. */
export const MIN_SCHEDULE_LEAD_MINUTES = 5;
const MIN_SCHEDULE_LEAD_MS = MIN_SCHEDULE_LEAD_MINUTES * 60_000;

export type ScheduledAtValidation =
  | { valid: true; date: Date; isoString: string }
  | { valid: false; error: string };

export function isScheduledStatus(value: CreateStatusResult): value is ScheduledStatus {
  return (
    typeof value === 'object' &&
    value !== null &&
    'scheduled_at' in value &&
    'params' in value
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date as a local `YYYY-MM-DDTHH:mm` string for `<input type="datetime-local">`.
 */
export function toLocalDateTimeInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Parses a `datetime-local` input value (`YYYY-MM-DDTHH:mm`) as a local Date,
 * or falls back to `new Date(value)` for ISO strings with timezone offsets.
 */
export function parseScheduledInput(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]) - 1;
    const day = Number(localMatch[3]);
    const hours = Number(localMatch[4]);
    const minutes = Number(localMatch[5]);
    const seconds = localMatch[6] ? Number(localMatch[6]) : 0;
    const date = new Date(year, month, day, hours, minutes, seconds, 0);
    if (
      Number.isNaN(date.getTime()) ||
      date.getFullYear() !== year ||
      date.getMonth() !== month ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns the minimum selectable Date (rounded up to the next full minute
 * that is at least 5 minutes in the future).
 */
export function getMinScheduledDate(now = new Date()): Date {
  const minMs = now.getTime() + MIN_SCHEDULE_LEAD_MS;
  const roundedMs = Math.ceil(minMs / 60_000) * 60_000;
  return new Date(roundedMs);
}

/**
 * Returns a convenient default scheduled Date (at least 15 minutes in the future,
 * rounded up to the next 5-minute mark).
 */
export function getDefaultScheduledDate(now = new Date()): Date {
  const targetMs = now.getTime() + 15 * 60_000;
  const stepMs = 5 * 60_000;
  const roundedMs = Math.ceil(targetMs / stepMs) * stepMs;
  return new Date(roundedMs);
}

/**
 * Returns a preset Date for "Tomorrow at 09:00" local time.
 */
export function getTomorrowMorningDate(now = new Date()): Date {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow;
}

export function validateScheduledAt(
  inputValue: string,
  now = new Date(),
): ScheduledAtValidation {
  if (!inputValue.trim()) {
    return {
      valid: false,
      error: 'Bitte wähle Datum und Uhrzeit für die Veröffentlichung aus.',
    };
  }

  const date = parseScheduledInput(inputValue);
  if (!date) {
    return {
      valid: false,
      error: 'Ungültiges Datum oder ungültige Uhrzeit.',
    };
  }

  if (date.getTime() - now.getTime() < MIN_SCHEDULE_LEAD_MS) {
    return {
      valid: false,
      error: `Der Zeitpunkt muss mindestens ${MIN_SCHEDULE_LEAD_MINUTES} Minuten in der Zukunft liegen.`,
    };
  }

  return {
    valid: true,
    date,
    isoString: date.toISOString(),
  };
}

export function sortScheduledStatuses(items: ScheduledStatus[]): ScheduledStatus[] {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.scheduled_at).getTime();
    const bTime = new Date(b.scheduled_at).getTime();
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    return aTime - bTime;
  });
}

export function formatScheduledDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatScheduledCountdown(isoDate: string, nowMs = Date.now()): string {
  const targetMs = new Date(isoDate).getTime();
  if (Number.isNaN(targetMs)) return '';

  const diffMs = targetMs - nowMs;
  if (diffMs <= 60_000) {
    return 'in Kürze';
  }

  const totalMinutes = Math.round(diffMs / 60_000);
  if (totalMinutes < 60) {
    return `in ${totalMinutes} Min.`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `in ${totalHours} Std. ${remMinutes} Min.` : `in ${totalHours} Std.`;
  }

  const totalDays = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (totalDays === 1) {
    return remHours > 0 ? `in 1 Tag ${remHours} Std.` : 'in 1 Tag';
  }
  return `in ${totalDays} Tagen`;
}
