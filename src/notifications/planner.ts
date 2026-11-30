/**
 * Pure notification planner: turns the store snapshot (+ weather) into the
 * notifications for the next few days. No platform APIs; fully unit-tested.
 *
 * - Morning brief at `settings.briefTime` (location timezone) every day.
 * - One watering/check reminder per plant on the day it is due, 30 min after
 *   the brief (so it arrives after the brief, with the soil-reading actions).
 *   Today's reminder slides to 18:00 when the morning slot has passed.
 *   More than 3 plants on one day are grouped into a single reminder.
 * - Weather alerts (warning/severe) at brief time on their day; cold snaps the
 *   evening before (18:00), so tender plants can come in overnight.
 * Ids are stable (`brief:<date>`, `reminder:<date>:<plantId|group>`,
 * `alert:<alertId>`), so re-planning dedupes naturally.
 */
import {
  addDays,
  addDaysToDate,
  capitalize,
  computeDashboard,
  diffLocalDays,
  joinNames,
  latestProfiles,
  localDate,
  numberWord,
  type Dashboard,
} from '@/core';
import type {
  Alert,
  AppData,
  Id,
  InboxItem,
  ISODate,
  ISODateTime,
  ReminderType,
  WeatherSnapshot,
} from '@/core/types';

import { parseClock, zonedTime } from './time';

export type NotificationKind = 'brief' | 'reminder' | 'alert';

/** Payload stored on every scheduled notification (`content.data`). */
export interface NotificationPayload {
  /** Marks notifications scheduled by Leafnote. */
  leafnote: 1;
  kind: NotificationKind;
  plantIds: Id[];
  date: ISODate;
  reminderType?: ReminderType;
  alertId?: Id;
  [key: string]: unknown;
}

export interface PlannedNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  fireAt: ISODateTime;
  plantIds: Id[];
  data: NotificationPayload;
}

/** What `syncNotifications` did. */
export interface SyncResult {
  /** OS notifications scheduled (native) or browser notifications shown (web). */
  scheduled: number;
  /** New in-app inbox items written. */
  inboxAdded: number;
}

export interface PlanInput {
  data: AppData;
  now: Date;
  /** Days to plan, starting today (default 3: today, tomorrow, the day after). */
  days?: number;
  /** Current weather; the planner projects schedules and alerts from it. */
  weather?: WeatherSnapshot | null;
  /** Precomputed dashboard for `now` (optional; computed when omitted). */
  dashboard?: Dashboard;
}

export const PLAN_DAYS = 3;
/** Reminders fire this long after the brief. */
export const REMINDER_DELAY_MIN = 30;
/** Evening slot: cold-snap warnings and late reminders. */
export const EVENING = { hour: 18, minute: 0 };
/** More plants than this on one day → one grouped reminder. */
export const GROUP_REMINDERS_OVER = 3;
/** Stay well under iOS's 64 pending notifications. */
export const MAX_SCHEDULED = 48;

export const REMINDER_CATEGORY = 'leafnote.reminder';

const SEVERITY_RANK: Record<Alert['severity'], number> = { info: 0, warning: 1, severe: 2 };

interface DueEntry {
  plantId: Id;
  type: ReminderType;
}

/**
 * All plan entries for the window, including ones whose time has already passed
 * today. `slideLate` moves today's missed reminder slot to the evening.
 */
function buildPlan(input: PlanInput, slideLate: boolean): PlannedNotification[] {
  const { data, now } = input;
  const days = Math.max(1, Math.min(7, input.days ?? PLAN_DAYS));
  if (!data.settings.onboarded) return [];
  const active = data.plants.filter((p) => p.status === 'active');
  if (!active.length) return [];

  const timezone = data.settings.location?.timezone ?? 'UTC';
  const dash = input.dashboard ?? computeDashboard(data, input.weather ?? null, now);
  const today = dash.today;
  const brief = parseClock(data.settings.briefTime);
  const nickname = (id: Id) => data.plants.find((p) => p.id === id)?.nickname ?? 'Your plant';
  const at = (date: ISODate, hour: number, minute: number) =>
    zonedTime(date, hour, minute, timezone).toISOString();
  const dates = Array.from({ length: days }, (_, i) => addDaysToDate(today, i));
  const lastDate = dates[dates.length - 1];

  // --- project due dates -------------------------------------------------------
  const dueByDate = new Map<ISODate, DueEntry[]>(dates.map((d) => [d, []]));
  const dueToday = new Set(dash.due);
  const profiles = latestProfiles(data.profiles);
  for (const plant of active) {
    const s = dash.schedules[plant.id];
    if (!s) continue;
    const profile = profiles[plant.id];
    const usualType: ReminderType =
      profile && (profile.rotRisk === 'high' || profile.droughtTolerance === 'high') ? 'check' : 'water';
    let date: ISODate = dueToday.has(plant.id)
      ? today
      : s.dueInDays <= 0
        ? addDaysToDate(today, 1) // e.g. postponed for rain → tomorrow
        : localDate(new Date(s.nextWaterAt), timezone);
    let type: ReminderType = s.reminderType;
    // Assume each reminder is acted on; the next one follows one interval later.
    while (date <= lastDate) {
      if (date >= today) dueByDate.get(date)?.push({ plantId: plant.id, type });
      date = addDaysToDate(date, Math.max(1, s.intervalDays));
      type = usualType;
    }
  }

  // --- alerts by day -----------------------------------------------------------
  const alertsByDate = new Map<ISODate, Alert[]>();
  for (const a of dash.activeAlerts) {
    const list = alertsByDate.get(a.validFor) ?? [];
    list.push(a);
    alertsByDate.set(a.validFor, list);
  }
  for (const list of alertsByDate.values()) {
    list.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  }

  const plan: PlannedNotification[] = [];
  const push = (n: Omit<PlannedNotification, 'data'> & { extra?: Partial<NotificationPayload> }) => {
    const { extra, ...rest } = n;
    plan.push({
      ...rest,
      data: {
        leafnote: 1,
        kind: n.kind,
        plantIds: n.plantIds,
        date: localDate(new Date(n.fireAt), timezone),
        ...extra,
      },
    });
  };

  for (const date of dates) {
    const due = dueByDate.get(date) ?? [];
    const alerts = alertsByDate.get(date) ?? [];
    const skipped = date === today ? dash.skipped : [];
    const briefAt = at(date, brief.hour, brief.minute);

    // Morning brief.
    const content = briefCopy(due, skipped, alerts, nickname);
    push({
      id: `brief:${date}`,
      kind: 'brief',
      title: content.title,
      body: content.body,
      fireAt: briefAt,
      plantIds: due.map((d) => d.plantId),
    });

    // Reminders.
    let reminderAt = addDays(briefAt, REMINDER_DELAY_MIN / 1440);
    if (slideLate && date === today && Date.parse(reminderAt) <= now.getTime()) {
      const evening = at(date, EVENING.hour, EVENING.minute);
      if (Date.parse(evening) > Date.parse(reminderAt)) reminderAt = evening;
    }
    const groups: DueEntry[][] = due.length > GROUP_REMINDERS_OVER ? [due] : due.map((d) => [d]);
    for (const group of groups) {
      const ids = group.map((d) => d.plantId);
      const copy = reminderCopy(group, nickname);
      push({
        id: `reminder:${date}:${group.length === 1 ? ids[0] : 'group'}`,
        kind: 'reminder',
        title: copy.title,
        body: copy.body,
        fireAt: reminderAt,
        plantIds: ids,
        extra: { reminderType: group.every((d) => d.type === 'check') ? 'check' : 'water' },
      });
    }
  }

  // Alerts: warning+ only (info ones live in the brief).
  for (const a of dash.activeAlerts) {
    if (SEVERITY_RANK[a.severity] < SEVERITY_RANK.warning) continue;
    const offset = diffLocalDays(today, a.validFor, 'UTC');
    let fireAt: ISODateTime | null = null;
    if (a.type === 'cold_snap') {
      const eveningBefore = at(addDaysToDate(a.validFor, -1), EVENING.hour, EVENING.minute);
      if (offset <= days && Date.parse(eveningBefore) > now.getTime()) fireAt = eveningBefore;
      else if (offset >= 0 && offset < days) fireAt = at(a.validFor, brief.hour, brief.minute);
    } else if (offset >= 0 && offset < days) {
      fireAt = at(a.validFor, brief.hour, brief.minute);
    }
    if (!fireAt) continue;
    push({
      id: `alert:${a.id}`,
      kind: 'alert',
      title: a.title,
      body: alertBody(a, a.type === 'cold_snap' && fireAt < at(a.validFor, 0, 0)),
      fireAt,
      plantIds: a.plantIds,
      extra: { alertId: a.id, date: a.validFor },
    });
  }

  // Dedupe by id (first wins), sort by time then id.
  const seen = new Set<string>();
  return plan
    .filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)))
    .sort((a, b) => (a.fireAt === b.fireAt ? a.id.localeCompare(b.id) : a.fireAt < b.fireAt ? -1 : 1));
}

/** Notifications to schedule: future only, stable ids, sorted by time, capped. */
export function planNotifications(input: PlanInput): PlannedNotification[] {
  const nowMs = input.now.getTime();
  return buildPlan(input, true)
    .filter((n) => Date.parse(n.fireAt) > nowMs)
    .slice(0, MAX_SCHEDULED);
}

/**
 * Today's inbox items whose time has come (brief, reminders, alerts), for the
 * in-app inbox. Items already in `data.inbox` are left out so `readAt` survives.
 */
export function planInbox(input: PlanInput): InboxItem[] {
  const { data, now } = input;
  const timezone = data.settings.location?.timezone ?? 'UTC';
  const today = localDate(now, timezone);
  const existing = new Set(data.inbox.map((i) => i.id));
  return buildPlan({ ...input, days: 1 }, false)
    .filter((n) => Date.parse(n.fireAt) <= now.getTime())
    .filter((n) => localDate(new Date(n.fireAt), timezone) === today)
    .filter((n) => !existing.has(n.id))
    .map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      plantIds: n.plantIds,
      at: n.fireAt,
      readAt: null,
    }));
}

/* -------------------------------------------------------------------------- */
/* Copy                                                                        */
/* -------------------------------------------------------------------------- */

const possessive = (name: string) => (name.endsWith('s') ? `${name}'` : `${name}'s`);

export function briefCopy(
  due: DueEntry[],
  skipped: Id[],
  alerts: Alert[],
  nickname: (id: Id) => string,
): { title: string; body: string } {
  const water = due.filter((d) => d.type === 'water').map((d) => nickname(d.plantId));
  const check = due.filter((d) => d.type === 'check').map((d) => nickname(d.plantId));
  const lines: string[] = [];
  if (water.length) lines.push(`${joinNames(water)} ${water.length === 1 ? 'needs' : 'need'} water.`);
  if (check.length === 1) lines.push(`Check ${possessive(check[0])} soil.`);
  else if (check.length > 1) lines.push(`Check the soil of ${joinNames(check)}.`);
  if (skipped.length) lines.push(`Skip ${joinNames(skipped.map(nickname))}: the rain has it covered.`);
  if (alerts[0]) lines.push(`${alerts[0].title}.`);
  if (!lines.length) lines.push('Nothing needs you today. Every plant is on schedule.');

  const n = due.length;
  const title =
    n === 0
      ? 'A quiet day for your plants'
      : `${capitalize(numberWord(n))} ${n === 1 ? 'plant needs' : 'plants need'} you today`;
  return { title, body: lines.slice(0, 3).join(' ') };
}

export function reminderCopy(
  group: DueEntry[],
  nickname: (id: Id) => string,
): { title: string; body: string } {
  const names = group.map((d) => nickname(d.plantId));
  const ask = 'How was the soil? Tap a reading and Leafnote adjusts the schedule.';
  if (group.length === 1) {
    const name = names[0];
    return group[0].type === 'check'
      ? { title: `Check ${possessive(name)} soil`, body: `Push a finger in 2–3 cm. ${ask}` }
      : { title: `${name} is thirsty`, body: `Time to water ${name}. ${ask}` };
  }
  return {
    title: `${joinNames(names)} need you`,
    body: `${capitalize(numberWord(names.length))} plants are due today. ${ask}`,
  };
}

function alertBody(a: Alert, eveningBefore: boolean): string {
  const advice = a.advice[0] ?? a.message;
  return eveningBefore ? `Tomorrow: ${lowerFirst(advice)}` : advice;
}

const lowerFirst = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * Cheap change key over everything the plan depends on. Inbox writes and the
 * action log don't affect it, so syncing never re-triggers itself.
 */
export function planFingerprint(data: AppData, weather: WeatherSnapshot | null): string {
  const s = data.settings;
  return [
    s.onboarded,
    s.notificationsEnabled,
    s.briefTime,
    s.location?.id ?? '',
    s.location?.timezone ?? '',
    data.plants.map((p) => `${p.id}:${p.status}:${p.nickname}:${p.zoneId}:${p.placement.setting}`).join(','),
    data.zones.map((z) => `${z.id}:${z.name}`).join(','),
    data.profiles.map((p) => `${p.id}:${p.version}`).join(','),
    data.events.map((e) => `${e.id}:${e.soilReading ?? ''}`).join(','),
    data.alerts.map((a) => `${a.id}:${a.dismissedAt ? 1 : 0}`).join(','),
    weather ? `${weather.locationKey}:${weather.scenario}:${weather.today}:${weather.fetchedAt}` : '',
  ].join('|');
}
