import { buildAlerts, evaluateAlerts, sortAlerts, templateAlertCopy } from './alerts';
import { composeBriefInput, templateBrief } from './brief';
import { localDate } from './dates';
import { derivePlantMood } from './mood';
import { latestProfiles } from './profile';
import { computeSchedule, detectRainCredit } from './schedule';
import type {
  Alert,
  AppData,
  Brief,
  BriefInput,
  CareEvent,
  Id,
  ISODate,
  Plant,
  PlantMood,
  PlantSchedule,
  WeatherSnapshot,
  Zone,
} from './types';

export interface Dashboard {
  today: ISODate;
  schedules: Record<Id, PlantSchedule>;
  moods: Record<Id, PlantMood>;
  /** Template copy, dismissed state preserved from data.alerts; severity desc then date. */
  alerts: Alert[];
  /** Not dismissed. */
  activeAlerts: Alert[];
  /** New rain_credit events the caller should persist. */
  rainCredits: CareEvent[];
  /** Plant ids due/overdue/recheck today, most overdue first. */
  due: Id[];
  /** Plant ids deliberately skipped today (rain postpone or rain credit). */
  skipped: Id[];
  /** Plants due in the next 7 days (not due today), soonest first. */
  upcoming: { plantId: Id; dueInDays: number }[];
  briefInput: BriefInput;
  templateBrief: Brief;
}

export const UPCOMING_DAYS = 7;

/** Everything the screens need, derived from the store snapshot, weather and the clock. */
export function computeDashboard(data: AppData, weather: WeatherSnapshot | null, now: Date): Dashboard {
  const location = data.settings.location;
  const timezone = location?.timezone ?? 'UTC';
  const lat = location?.lat ?? 45;
  const hemisphere = location?.hemisphere ?? 'north';
  const today = localDate(now, timezone);

  const active = data.plants.filter((p) => p.status === 'active');
  const profiles = latestProfiles(data.profiles);
  const zonesById: Record<Id, Zone> = Object.fromEntries(data.zones.map((z) => [z.id, z]));
  const plantsById: Record<Id, Plant> = Object.fromEntries(data.plants.map((p) => [p.id, p]));

  const rainCredits = active
    .map((plant) => detectRainCredit({ plant, events: data.events, weather, now }))
    .filter((e): e is CareEvent => e !== null);
  const events = [...data.events, ...rainCredits];

  const schedules: Record<Id, PlantSchedule> = {};
  for (const plant of active) {
    schedules[plant.id] = computeSchedule({
      plant,
      profile: profiles[plant.id] ?? null,
      events,
      weather,
      now,
      timezone,
      zoneName: zonesById[plant.zoneId]?.name,
      lat,
      hemisphere,
    });
  }

  const hits = evaluateAlerts({ plants: active, profiles: data.profiles, zones: data.zones, weather });
  const alerts = sortAlerts(
    buildAlerts(
      hits,
      (hit) => templateAlertCopy(hit, { plantsById, zonesById, today, units: data.settings.units }),
      data.alerts,
    ),
  );
  const activeAlerts = alerts.filter((a) => a.dismissedAt == null);

  const moods: Record<Id, PlantMood> = {};
  for (const plant of active) {
    moods[plant.id] = derivePlantMood({ schedule: schedules[plant.id], events, activeAlerts, today });
  }

  const briefInput = composeBriefInput({
    data: { ...data, events },
    schedules,
    alerts: activeAlerts,
    weather,
    today,
  });

  const list = Object.values(schedules);
  const due = list
    .filter(
      (s) => s.status === 'due' || s.status === 'overdue' || (s.status === 'recheck' && s.dueInDays <= 0),
    )
    .sort((a, b) => a.dueInDays - b.dueInDays)
    .map((s) => s.plantId);
  const skipped = briefInput.items.filter((i) => i.kind === 'skip').map((i) => i.plantId);
  const upcoming = list
    .filter((s) => !due.includes(s.plantId) && !skipped.includes(s.plantId))
    .filter((s) => s.dueInDays >= 1 && s.dueInDays <= UPCOMING_DAYS)
    .sort((a, b) => a.dueInDays - b.dueInDays)
    .map((s) => ({ plantId: s.plantId, dueInDays: s.dueInDays }));

  return {
    today,
    schedules,
    moods,
    alerts,
    activeAlerts,
    rainCredits,
    due,
    skipped,
    upcoming,
    briefInput,
    templateBrief: templateBrief(briefInput, now),
  };
}
