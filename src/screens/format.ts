/**
 * Small, pure copy helpers shared by the screens. Everything date-related
 * works on ISO calendar dates in the user's location timezone.
 */
import {
  diffLocalDays,
  localDate,
  pluralDays,
  relativeDay,
  type BriefItem,
  type CareEvent,
  type Id,
  type ISODate,
  type PlantSchedule,
} from '@/core';
import { soilLabel } from '@/data/actions';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "Monday, 30 November" for a calendar date. */
export function longDate(date: ISODate): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${d} ${MONTHS[m - 1]}`;
}

/** "Good morning" / "Good afternoon" / "Good evening" for a local hour. */
export function greeting(hour: number): string {
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Local hour (0–23) of an instant in a timezone. */
export function localHour(at: Date, timezone: string): number {
  try {
    const h = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' })
      .formatToParts(at)
      .find((p) => p.type === 'hour')?.value;
    return Number(h ?? at.getHours()) % 24;
  } catch {
    return at.getHours();
  }
}

/** Capitalised relative day: "Today", "Tomorrow", "Thursday", "Dec 12". */
export function relativeDayCap(date: ISODate, today: ISODate): string {
  const r = relativeDay(date, today);
  return r.charAt(0).toUpperCase() + r.slice(1);
}

/** Calendar date of the schedule's next reminder. */
export function nextDate(schedule: PlantSchedule, timezone: string): ISODate {
  return localDate(new Date(schedule.nextWaterAt), timezone);
}

/** Short status line for cards: "Water today", "Check soil", "In 3 days"… */
export function statusLine(schedule: PlantSchedule | undefined): string {
  if (!schedule) return 'Getting to know it';
  const { status, dueInDays, reminderType } = schedule;
  const verb = reminderType === 'check' ? 'Check soil' : 'Water';
  if (status === 'snoozed')
    return dueInDays <= 1 ? 'Snoozed till tomorrow' : `Snoozed · ${pluralDays(dueInDays)}`;
  if (status === 'postponed') return 'Skipping today · rain';
  if (dueInDays < 0) return `${verb} · overdue ${pluralDays(-dueInDays)}`;
  if (dueInDays === 0) return reminderType === 'check' ? 'Check soil today' : 'Water today';
  if (dueInDays === 1) return `${verb} tomorrow`;
  return `${verb} in ${dueInDays} days`;
}

/** Clay label above a due row, e.g. "Overdue by 2 days", "Soil check". */
export function dueStatusLabel(schedule: PlantSchedule): string | undefined {
  if (schedule.dueInDays < 0) return `Overdue by ${pluralDays(-schedule.dueInDays)}`;
  if (schedule.status === 'recheck') return 'Re-check';
  if (schedule.reminderType === 'check') return 'Soil check';
  return undefined;
}

/** The "because…" line for a plant: the brief item reason, else the strongest schedule reason. */
export function reasonFor(
  plantId: Id,
  items: readonly BriefItem[],
  schedule: PlantSchedule | undefined,
): string {
  const item = items.find((i) => i.plantId === plantId);
  if (item?.reason) return capitalise(item.reason);
  const reason =
    schedule?.explanation.find((r) => r.effect !== 'neutral') ?? schedule?.explanation[0] ?? null;
  return reason ? capitalise(reason.text) : 'On its usual rhythm.';
}

export function capitalise(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Human line for a care event in the history timeline. */
export function eventTitle(e: CareEvent): string {
  switch (e.type) {
    case 'watered':
      return e.soilReading ? `Watered · soil was ${soilLabel(e.soilReading).toLowerCase()}` : 'Watered';
    case 'checked':
      return e.soilReading ? `Checked soil · ${soilLabel(e.soilReading).toLowerCase()}` : 'Checked soil';
    case 'fertilized':
      return 'Fed';
    case 'rotated':
      return 'Rotated';
    case 'repotted':
      return 'Repotted';
    case 'moved':
      return e.note ? `Moved · ${e.note}` : 'Moved';
    case 'photo':
      return 'New photo';
    case 'rain_credit': {
      const mm = e.note?.match(/([\d.]+)\s*mm/)?.[1];
      return mm ? `Rain did the watering (${mm} mm)` : 'Rain did the watering';
    }
    case 'snoozed':
      return `Snoozed ${pluralDays(e.days ?? 1)}`;
  }
}

/** "via assistant" / "automatic" / null for user events. */
export function eventSource(e: CareEvent): string | null {
  if (e.source === 'assistant') return 'via assistant';
  if (e.source === 'auto') return 'automatic';
  return null;
}

/** "Today", "Yesterday", "3 days ago", "Nov 12" for an event timestamp. */
export function agoLabel(at: string, today: ISODate, timezone: string): string {
  const date = localDate(new Date(at), timezone);
  const diff = diffLocalDays(date, today, 'UTC');
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  return relativeDayCap(date, today);
}

/** "08:00" → "8:00". */
export function prettyTime(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  return `${Number(h)}:${m ?? '00'}`;
}

/** Shift an "HH:mm" time by `minutes`, wrapping inside a day. */
export function shiftTime(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + (m || 0) + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** "YYYY-MM-DD" of an instant in local device time (for export file names). */
export function isoDay(at: Date): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}
