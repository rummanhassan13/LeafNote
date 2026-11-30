import type { ISODate, ISODateTime } from './types';

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timezone);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    formatter = formatterFor('UTC');
  }
  formatterCache.set(timezone, formatter);
  return formatter;
}

/** Calendar date (`YYYY-MM-DD`) of an instant in an IANA timezone. Invalid timezones fall back to UTC. */
export function localDate(at: Date, timezone: string): ISODate {
  const parts = formatterFor(timezone).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** True for a bare calendar date `YYYY-MM-DD`. */
export function isISODate(value: string): boolean {
  return ISO_DATE_RE.test(value);
}

/** Adds (possibly fractional) days to a timestamp. */
export function addDays(iso: ISODateTime, days: number): ISODateTime {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString();
}

function dateToUtcMs(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Adds whole days to a calendar date. */
export function addDaysToDate(date: ISODate, n: number): ISODate {
  return new Date(dateToUtcMs(date) + n * DAY_MS).toISOString().slice(0, 10);
}

function toLocalDate(value: Date | string, timezone: string): ISODate {
  if (typeof value === 'string' && isISODate(value)) return value;
  return localDate(typeof value === 'string' ? new Date(value) : value, timezone);
}

/**
 * Whole calendar days from `a` to `b` in `timezone` (positive when `b` is later).
 * Accepts instants (`Date` / ISO timestamps) or bare `YYYY-MM-DD` dates.
 */
export function diffLocalDays(a: Date | string, b: Date | string, timezone: string): number {
  return Math.round((dateToUtcMs(toLocalDate(b, timezone)) - dateToUtcMs(toLocalDate(a, timezone))) / DAY_MS);
}

/** Month 1–12 of a calendar date. */
export function monthOf(date: ISODate): number {
  return Number(date.slice(5, 7));
}

/** "Tuesday" for a calendar date. */
export function weekdayName(date: ISODate): string {
  return WEEKDAYS[new Date(dateToUtcMs(date)).getUTCDay()];
}

/** "Nov 12" for a calendar date. */
export function shortDate(date: ISODate): string {
  return `${MONTHS[monthOf(date) - 1]} ${Number(date.slice(8, 10))}`;
}

/** "today" / "tomorrow" / "yesterday" / "Thursday" (within a week) / "Nov 12". */
export function relativeDay(date: ISODate, today: ISODate): string {
  const diff = diffLocalDays(today, date, 'UTC');
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  if (Math.abs(diff) <= 6) return weekdayName(date);
  return shortDate(date);
}

/** Like `relativeDay` but reads after a verb: "today", "on Thursday", "on Nov 12". */
export function onDay(date: ISODate, today: ISODate): string {
  const rel = relativeDay(date, today);
  return rel === 'today' || rel === 'tomorrow' || rel === 'yesterday' ? rel : `on ${rel}`;
}
