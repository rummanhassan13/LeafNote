/**
 * Wall-clock helpers for an IANA timezone, without a date library.
 * Pure; shared by the notification planner and the demo seed.
 */
import type { ISODate } from '@/core/types';

const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatter(timezone: string): Intl.DateTimeFormat | null {
  if (formatters.has(timezone)) return formatters.get(timezone)!;
  let f: Intl.DateTimeFormat | null = null;
  try {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    f = null; // Unknown timezone: treat as UTC.
  }
  formatters.set(timezone, f);
  return f;
}

/** Offset of `timezone` from UTC at the instant `ms`, in milliseconds (Lisbon summer → +3 600 000). */
export function timezoneOffsetMs(ms: number, timezone: string): number {
  const f = formatter(timezone);
  if (!f) return 0;
  const parts = f.formatToParts(new Date(ms));
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second'));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Parses "HH:mm" (24 h). Invalid input falls back to 08:00. */
export function parseClock(value: string | null | undefined): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value?.trim() ?? '');
  const hour = m ? Number(m[1]) : NaN;
  const minute = m ? Number(m[2]) : NaN;
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) return { hour: 8, minute: 0 };
  return { hour, minute };
}

/**
 * The instant at which the wall clock in `timezone` reads `date` `hour:minute`.
 * Times skipped by a DST jump resolve to the shifted instant (02:30 → 03:30).
 */
export function zonedTime(date: ISODate, hour: number, minute: number, timezone: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, hour, minute);
  const first = guess - timezoneOffsetMs(guess, timezone);
  const second = guess - timezoneOffsetMs(first, timezone);
  return new Date(second);
}
