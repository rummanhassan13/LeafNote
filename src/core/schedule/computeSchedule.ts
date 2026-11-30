import { addDays, diffLocalDays, localDate, onDay, relativeDay } from '../dates';
import { fallbackProfileValues } from '../profile';
import { isRainExposed, settingPhrase } from '../placement';
import { getSeason, seasonLabel } from '../season';
import type {
  CareEvent,
  Hemisphere,
  Plant,
  PlantProfile,
  PlantSchedule,
  ReminderType,
  ScheduleReason,
  ScheduleStatus,
  WeatherSnapshot,
} from '../types';
import { clamp, pluralDays, sortByAt } from '../util';
import { computeLearnedFactor } from './learned';
import { rainCreditMm, rainExpectedSoon } from './rain';
import { computeWeatherFactor, HEAT_SPIKE_MULTIPLIER } from './weather';

/** Learned-factor drift (±5%) after which the explanation always mentions soil feedback. */
export const LEARNED_VISIBLE_DELTA = 0.05;
export const INTERVAL_MIN = 1;
export const INTERVAL_MAX = 60;
export const RECHECK_AFTER_DAYS = 2;

export interface ComputeScheduleInput {
  plant: Plant;
  profile: PlantProfile | null;
  /** May include other plants' events; filtered by plantId. */
  events: CareEvent[];
  weather: WeatherSnapshot | null;
  now: Date;
  timezone: string;
  zoneName?: string;
  /** Defaults to 45 (temperate). */
  lat?: number;
  /** Defaults to 'north'. */
  hemisphere?: Hemisphere;
}

const finalInterval = (raw: number) => Math.round(clamp(raw, INTERVAL_MIN, INTERVAL_MAX));

const isWatering = (e: CareEvent) => e.type === 'watered' || e.type === 'rain_credit';

const later = (a: string, b: string) => (Date.parse(a) >= Date.parse(b) ? a : b);

/** Reason for a factor that changes the interval; null when it moves it by 0 days. */
function deltaReason(
  code: ScheduleReason['code'],
  rawInterval: number,
  factor: number,
  text: (days: string, direction: 'sooner' | 'later') => string,
): ScheduleReason | null {
  const delta = finalInterval(rawInterval / factor) - finalInterval(rawInterval);
  if (delta === 0) return null;
  const effect = delta > 0 ? 'sooner' : 'later';
  return { code, effect, text: text(pluralDays(Math.abs(delta)), effect) };
}

/** Derives the watering schedule (with a human explanation) for one plant. */
export function computeSchedule(input: ComputeScheduleInput): PlantSchedule {
  const { plant, profile, weather, now, timezone } = input;
  const values = profile ?? fallbackProfileValues();
  const nowIso = now.toISOString();
  const today = localDate(now, timezone);
  const toLocal = (iso: string) => localDate(new Date(iso), timezone);
  const place = settingPhrase(plant.placement.setting);

  const events = sortByAt(
    input.events.filter((e) => e.plantId === plant.id && Date.parse(e.at) <= now.getTime()),
  );

  // --- interval ------------------------------------------------------------
  const season = getSeason(input.lat ?? 45, input.hemisphere ?? 'north', now, timezone);
  const baseIntervalDays = values.baseWaterIntervalDays[season];
  const learnedFactor = computeLearnedFactor(events);
  const weatherResult = computeWeatherFactor(weather, plant.placement);
  const weatherFactor = weatherResult.factor;
  const rawInterval = baseIntervalDays * learnedFactor * weatherFactor;
  const intervalDays = finalInterval(rawInterval);

  const explanation: ScheduleReason[] = [
    {
      code: 'base_season',
      effect: 'neutral',
      text: `${seasonLabel(season)} pace: every ${baseIntervalDays === 1 ? 'day' : pluralDays(baseIntervalDays)}`,
    },
  ];
  const push = (r: ScheduleReason | null) => {
    if (r) explanation.push(r);
  };

  const learnedText = (amount: string, dir: 'sooner' | 'later') =>
    dir === 'sooner'
      ? `Your soil checks say it dries out fast → ${amount} sooner`
      : `Your soil checks say it stays wet longer → ${amount} later`;
  const learnedReason = deltaReason('learned', rawInterval, learnedFactor, learnedText);
  if (learnedReason) push(learnedReason);
  else if (Math.abs(learnedFactor - 1) >= LEARNED_VISIBLE_DELTA) {
    // Too small to move the whole-day date yet, but the feedback still counts: say so.
    const dir = learnedFactor < 1 ? 'sooner' : 'later';
    push({ code: 'learned', effect: dir, text: learnedText('a little', dir) });
  }
  push(
    deltaReason(
      weatherResult.et0Factor < 1 ? 'weather_hot_dry' : 'weather_cool_humid',
      rawInterval,
      weatherResult.et0Factor,
      (days, dir) =>
        dir === 'sooner'
          ? `Hot, dry week ${place} → ${days} sooner`
          : `Cool, damp week ${place} → ${days} later`,
    ),
  );
  if (weatherResult.heatSpike) {
    push(
      deltaReason(
        'heat_spike',
        rawInterval,
        HEAT_SPIKE_MULTIPLIER,
        (days) => `Heat on the way (35°+) → ${days} sooner`,
      ),
    );
  }
  if (rawInterval > INTERVAL_MAX) {
    explanation.push({
      code: 'clamped',
      effect: 'sooner',
      text: `Capped at ${INTERVAL_MAX} days between waterings`,
    });
  } else if (rawInterval < INTERVAL_MIN) {
    explanation.push({ code: 'clamped', effect: 'later', text: 'Never more than once a day' });
  }

  // --- anchor --------------------------------------------------------------
  const lastWatering = [...events].reverse().find(isWatering) ?? null;
  const lastWateredAt = lastWatering?.at ?? null;
  const anchor = lastWateredAt ?? plant.createdAt;
  if (!lastWatering) {
    explanation.push({
      code: 'no_history',
      effect: 'neutral',
      text: 'No watering logged yet → counting from when you added it',
    });
  } else if (lastWatering.type === 'rain_credit') {
    const mm = rainCreditMm(lastWatering);
    explanation.push({
      code: 'rain_credit',
      effect: 'later',
      text: `Rain did the watering ${relativeDay(toLocal(lastWatering.at), today)}${mm != null ? ` (${mm} mm)` : ''}`,
    });
  }

  let nextWaterAt = addDays(anchor, intervalDays);
  let mode: 'normal' | 'recheck' | 'snoozed' = 'normal';

  // --- still wet → re-check ---------------------------------------------------
  const afterWatering = (e: CareEvent) => !lastWateredAt || Date.parse(e.at) > Date.parse(lastWateredAt);
  const latestReading = [...events].reverse().find((e) => e.soilReading != null);
  const stillWetCheck =
    latestReading &&
    latestReading.type === 'checked' &&
    latestReading.soilReading === 'still_wet' &&
    afterWatering(latestReading)
      ? latestReading
      : null;
  if (stillWetCheck) {
    nextWaterAt = later(addDays(stillWetCheck.at, RECHECK_AFTER_DAYS), nextWaterAt);
    mode = 'recheck';
  }

  // --- snooze --------------------------------------------------------------
  const snoozeUntil = events
    .filter((e) => e.type === 'snoozed' && (e.days ?? 0) > 0 && afterWatering(e))
    .map((e) => addDays(e.at, e.days ?? 0))
    .reduce<string | null>((acc, iso) => (acc ? later(acc, iso) : iso), null);
  if (snoozeUntil && Date.parse(snoozeUntil) > Date.parse(nextWaterAt)) {
    nextWaterAt = snoozeUntil;
    mode = 'snoozed';
  }

  // --- status --------------------------------------------------------------
  let dueInDays = diffLocalDays(today, nextWaterAt, timezone);
  let status: ScheduleStatus;
  if (mode === 'recheck') status = dueInDays < 0 ? 'due' : 'recheck';
  else if (mode === 'snoozed' && dueInDays > 0) status = 'snoozed';
  else status = dueInDays < 0 ? 'overdue' : dueInDays === 0 ? 'due' : 'ok';

  if (stillWetCheck) {
    explanation.push({
      code: 'still_wet',
      effect: 'later',
      text: `Still wet ${onDay(toLocal(stillWetCheck.at), today)} → re-check ${relativeDay(toLocal(nextWaterAt), today)}`,
    });
  }
  if (mode === 'snoozed') {
    explanation.push({
      code: 'snoozed',
      effect: 'later',
      text: `Snoozed until ${relativeDay(toLocal(nextWaterAt), today)}`,
    });
  }

  // --- rain postpone (outdoor only) ---------------------------------------
  if (
    (status === 'due' || status === 'overdue') &&
    isRainExposed(plant.placement.setting) &&
    rainExpectedSoon(weather)
  ) {
    nextWaterAt = addDays(nowIso, 1);
    dueInDays = diffLocalDays(today, nextWaterAt, timezone);
    status = 'postponed';
    explanation.push({
      code: 'rain_postpone',
      effect: 'later',
      text: 'Rain due in the next 12 h → skipping today',
    });
  }

  // --- reminder type -------------------------------------------------------
  let reminderType: ReminderType = 'water';
  if (values.rotRisk === 'high' || values.droughtTolerance === 'high') {
    reminderType = 'check';
    explanation.push({
      code: 'check_type',
      effect: 'neutral',
      text:
        values.rotRisk === 'high'
          ? 'Prone to rot, so check the soil first'
          : 'Drought-tolerant, so check the soil first',
    });
  } else if (stillWetCheck) {
    reminderType = 'check';
  }

  return {
    plantId: plant.id,
    nextWaterAt,
    reminderType,
    status,
    dueInDays,
    season,
    baseIntervalDays,
    learnedFactor,
    weatherFactor,
    intervalDays,
    lastWateredAt,
    explanation,
  };
}
