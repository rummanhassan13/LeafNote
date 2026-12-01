import { diffLocalDays, localDate, onDay } from '../dates';
import { settingPhrase } from '../placement';
import { rainCreditId } from '../schedule/rain';
import type {
  Alert,
  AppData,
  BriefInput,
  BriefItem,
  Id,
  ISODate,
  Plant,
  PlantSchedule,
  TemperatureUnit,
  WeatherSnapshot,
} from '../types';
import { formatTempRange } from '../units';
import { pluralDays, sortByAt } from '../util';

const KIND_ORDER: Record<BriefItem['kind'], number> = { water: 0, check: 1, recheck: 2, skip: 3 };

/** Human "because…" phrase for a plant that is due, from its strongest schedule reason. */
export function dueReason(schedule: PlantSchedule, plant: Plant, today: ISODate, timezone = 'UTC'): string {
  const has = (code: string) => schedule.explanation.some((r) => r.code === code && r.effect === 'sooner');
  if (has('heat_spike')) return 'a heatwave is on the way';
  if (has('weather_hot_dry')) return `it's been hot ${settingPhrase(plant.placement.setting)}`;
  if (has('learned')) return 'it dries out fast';
  if (schedule.dueInDays < 0) return `it's ${pluralDays(-schedule.dueInDays)} overdue`;
  if (!schedule.lastWateredAt) return 'no watering logged yet';
  const since = diffLocalDays(schedule.lastWateredAt, today, timezone);
  return `it was last watered ${pluralDays(since)} ago`;
}

/** "31°/22°, dry, UV 9" from today's row, in the user's units; "" without weather. */
export function weatherSummary(weather: WeatherSnapshot | null, units: TemperatureUnit = 'C'): string {
  const day = weather?.daily.find((d) => d.date === weather.today);
  if (!day) return '';
  const sky = day.precipMm < 1 ? 'dry' : day.precipMm < 5 ? 'light rain' : 'rain';
  const parts = [formatTempRange(day.tempMaxC, day.tempMinC, units), sky];
  if (day.windGustMaxKmh >= 40) parts.push('windy');
  parts.push(`UV ${Math.round(day.uvIndexMax)}`);
  return parts.join(', ');
}

export interface ComposeBriefInputArgs {
  data: AppData;
  schedules: Record<Id, PlantSchedule>;
  alerts: Alert[];
  weather: WeatherSnapshot | null;
  today: ISODate;
}

/** Engine side of the morning brief: what to do today and why. */
export function composeBriefInput(args: ComposeBriefInputArgs): BriefInput {
  const { data, schedules, alerts, weather, today } = args;
  const timezone = data.settings.location?.timezone ?? 'UTC';
  const zoneNames = new Map(data.zones.map((z) => [z.id, z.name]));
  const active = data.plants.filter((p) => p.status === 'active');

  const items: (BriefItem & { order: number })[] = [];
  const plants: BriefInput['plants'] = {};

  for (const plant of active) {
    plants[plant.id] = {
      nickname: plant.nickname,
      commonName: plant.species.commonName,
      zoneName: zoneNames.get(plant.zoneId) ?? '',
    };
    const s = schedules[plant.id];
    if (!s) continue;
    const add = (kind: BriefItem['kind'], reason: string) =>
      items.push({ plantId: plant.id, kind, reason, order: s.dueInDays });

    if (s.status === 'due' || s.status === 'overdue') {
      add(s.reminderType, dueReason(s, plant, today, timezone));
    } else if (s.status === 'recheck' && s.dueInDays <= 0) {
      const lastReading = sortByAt(
        data.events.filter((e) => e.plantId === plant.id && e.soilReading != null),
      ).pop();
      add(
        'recheck',
        lastReading
          ? `it was still wet ${onDay(localDate(new Date(lastReading.at), timezone), today)}`
          : 'it was still wet',
      );
    } else if (s.status === 'postponed') {
      add('skip', "rain's on the way");
    } else {
      const credited = data.events.some(
        (e) =>
          e.plantId === plant.id &&
          e.type === 'rain_credit' &&
          (e.id === rainCreditId(plant.id, today) || localDate(new Date(e.at), timezone) === today),
      );
      if (credited) add('skip', 'rain did the job');
    }
  }

  items.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.order - b.order);

  return {
    date: today,
    locationLabel: data.settings.location?.label ?? '',
    weatherSummary: weatherSummary(weather, data.settings.units),
    items: items.map(({ plantId, kind, reason }) => ({ plantId, kind, reason })),
    alerts: alerts
      .filter((a) => a.dismissedAt == null)
      .map(({ type, severity, zoneIds, plantIds, title }) => ({ type, severity, zoneIds, plantIds, title })),
    plants,
  };
}
