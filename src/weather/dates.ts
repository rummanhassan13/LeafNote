/**
 * Calendar-date helpers that operate on ISO date strings (`YYYY-MM-DD`).
 *
 * All arithmetic is done in UTC on the *calendar date*, never in the machine's
 * local timezone, so "today" always means today in the weather location.
 */
import type { ISODate } from '@/core/types';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Parse `YYYY-MM-DD` to UTC midnight ms, or NaN. */
export function isoDateToUtcMs(date: ISODate): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Format a UTC ms timestamp's calendar date as `YYYY-MM-DD`. */
export function utcMsToIsoDate(ms: number): ISODate {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  return utcMsToIsoDate(isoDateToUtcMs(date) + days * DAY_MS);
}

/** Whole days from `a` to `b` (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((isoDateToUtcMs(b) - isoDateToUtcMs(a)) / DAY_MS);
}

/** Short weekday name ("Mon") of a calendar date, independent of machine tz. */
export function weekdayShort(date: ISODate): string {
  const ms = isoDateToUtcMs(date);
  return Number.isNaN(ms) ? '' : WEEKDAYS[new Date(ms).getUTCDay()];
}

/** Local calendar date for a fixed UTC offset (as returned by Open-Meteo). */
export function localDateFromOffset(now: Date, utcOffsetSeconds: number): ISODate {
  return utcMsToIsoDate(now.getTime() + utcOffsetSeconds * 1000);
}

/**
 * Parse an Open-Meteo local timestamp (`YYYY-MM-DDTHH:mm`, no offset) into
 * "local-as-UTC" milliseconds. Returns NaN for anything else.
 */
export function localIsoToMs(value: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/** Calendar date of `now` in an IANA timezone; falls back to UTC if Intl can't resolve it. */
export function localDateInTimezone(now: Date, timeZone: string): ISODate {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    const y = get('year');
    const mo = get('month');
    const d = get('day');
    if (y && mo && d) return `${y}-${mo}-${d}`;
  } catch {
    // Unknown timezone or missing Intl support → UTC below.
  }
  return utcMsToIsoDate(now.getTime());
}
