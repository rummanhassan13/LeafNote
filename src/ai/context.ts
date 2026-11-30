/**
 * Pure builders that turn app state into the AI request payloads.
 * They only ever include the city label, never coordinates.
 */
import type {
  AppData,
  Location,
  PlantProfile,
  PlantSchedule,
  Season,
  WeatherDay,
  WeatherSnapshot,
} from '@/core/types';

import type { ChatContext, ChatPlant, ClimateDay, ClimateSummary } from './schemas';

const clip = (s: string | null | undefined, n: number) => (s ?? '').slice(0, n);

function localToday(timezone: string | undefined, now: Date): string {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function toClimateDay(d: WeatherDay): ClimateDay {
  return {
    date: d.date,
    tempMaxC: d.tempMaxC,
    tempMinC: d.tempMinC,
    precipMm: d.precipMm,
    precipProbPct: d.precipProbPct,
    humidityMeanPct: d.humidityMeanPct,
    uvIndexMax: d.uvIndexMax,
  };
}

function splitDays(weather: WeatherSnapshot) {
  const sorted = [...weather.daily].sort((a, b) => a.date.localeCompare(b.date));
  const today = sorted.find((d) => d.date === weather.today) ?? null;
  const past = sorted.filter((d) => d.date < weather.today);
  const future = sorted.filter((d) => d.date > weather.today);
  return { today, past, future };
}

const r = (n: number) => Math.round(n);

/** "Today 31°/22°C, 40% humidity, UV 9, dry. Next 3 days: 29–33°C, 4 mm rain." */
export function weatherText(weather: WeatherSnapshot | null): string {
  if (!weather) return '';
  const { today, future } = splitDays(weather);
  const parts: string[] = [];
  if (today) {
    const rain =
      today.precipMm >= 1
        ? `${Math.round(today.precipMm)} mm rain`
        : today.precipProbPct >= 50
          ? 'rain likely'
          : 'dry';
    parts.push(
      `Today ${r(today.tempMaxC)}°/${r(today.tempMinC)}°C, ${r(today.humidityMeanPct)}% humidity, UV ${r(today.uvIndexMax)}, ${rain}.`,
    );
  }
  const next = future.slice(0, 3);
  if (next.length) {
    const max = next.map((d) => d.tempMaxC);
    const rain = next.reduce((s, d) => s + d.precipMm, 0);
    parts.push(
      `Next ${next.length} days: ${r(Math.min(...max))}–${r(Math.max(...max))}°C, ${rain >= 1 ? `${Math.round(rain)} mm rain` : 'mostly dry'}.`,
    );
  }
  if (weather.rainLast24hMm >= 1)
    parts.push(`${Math.round(weather.rainLast24hMm)} mm fell in the last 24 h.`);
  return parts.join(' ').slice(0, 400);
}

/** Climate summary for the profile endpoint: city + weather summary, no coordinates. */
export function buildClimateSummary(
  location: Location,
  weather: WeatherSnapshot | null,
  season: Season,
): ClimateSummary {
  const days = weather ? splitDays(weather) : null;
  return {
    city: clip(location.label, 120),
    hemisphere: location.hemisphere,
    season,
    today: days?.today ? toClimateDay(days.today) : null,
    next3Days: days ? days.future.slice(0, 3).map(toClimateDay) : [],
    text: weatherText(weather),
  };
}

function latestProfiles(profiles: PlantProfile[]): Map<string, PlantProfile> {
  const map = new Map<string, PlantProfile>();
  for (const p of profiles) {
    const cur = map.get(p.plantId);
    if (!cur || p.version > cur.version) map.set(p.plantId, p);
  }
  return map;
}

/** Everything the assistant may know, derived from the local store. Pure. */
export function buildChatContext(
  data: AppData,
  schedules: Record<string, PlantSchedule>,
  weather: WeatherSnapshot | null,
  now: Date = new Date(),
): ChatContext {
  const zoneName = new Map(data.zones.map((z) => [z.id, z.name]));
  const profiles = latestProfiles(data.profiles);
  const eventsByPlant = new Map<string, AppData['events']>();
  for (const ev of data.events) {
    const list = eventsByPlant.get(ev.plantId) ?? [];
    list.push(ev);
    eventsByPlant.set(ev.plantId, list);
  }

  const plants: ChatPlant[] = data.plants
    .filter((p) => p.status === 'active')
    .slice(0, 200)
    .map((p) => {
      const events = [...(eventsByPlant.get(p.id) ?? [])].sort((a, b) => b.at.localeCompare(a.at));
      const schedule = schedules[p.id];
      const prof = profiles.get(p.id);
      const lastWater = events.find((e) => e.type === 'watered' || e.type === 'rain_credit')?.at ?? null;
      return {
        id: p.id,
        nickname: clip(p.nickname, 60),
        commonName: clip(prof?.commonName ?? p.species.commonName, 80),
        scientificName: clip(prof?.scientificName ?? p.species.scientificName, 120),
        zoneId: p.zoneId,
        zoneName: clip(zoneName.get(p.zoneId) ?? 'Unassigned', 60),
        placement: p.placement,
        nextDueInDays: schedule ? schedule.dueInDays : null,
        reminderType: schedule ? schedule.reminderType : null,
        lastWateredAt: schedule?.lastWateredAt ?? lastWater,
        recentEvents: events
          .slice(0, 10)
          .map((e) => ({ type: e.type, soilReading: e.soilReading, at: e.at })),
        profile: prof
          ? {
              lightNeed: prof.lightNeed,
              droughtTolerance: prof.droughtTolerance,
              rotRisk: prof.rotRisk,
              humidityNeed: prof.humidityNeed,
              idealTempC: { ...prof.idealTempC },
              checkMethod: clip(prof.checkMethod, 200),
              commonProblems: prof.commonProblems.slice(0, 8).map((c) => ({
                symptom: clip(c.symptom, 200),
                likelyCause: clip(c.likelyCause, 300),
                fix: clip(c.fix, 400),
              })),
            }
          : null,
      };
    });

  const today = weather?.today ?? localToday(data.settings.location?.timezone, now);
  let chatWeather: ChatContext['weather'] = null;
  if (weather) {
    const { today: t, past, future } = splitDays(weather);
    const days = [...past.slice(-3), ...(t ? [t] : []), ...future.slice(0, 7)].slice(0, 14);
    chatWeather = {
      summary: weatherText(weather),
      days: days.map((d) => ({
        date: d.date,
        tempMaxC: d.tempMaxC,
        tempMinC: d.tempMinC,
        precipMm: d.precipMm,
        precipProbPct: d.precipProbPct,
        windGustMaxKmh: d.windGustMaxKmh,
        uvIndexMax: d.uvIndexMax,
        humidityMeanPct: d.humidityMeanPct,
      })),
    };
  }

  return {
    today,
    city: clip(data.settings.location?.label, 120),
    units: data.settings.units,
    zones: data.zones.slice(0, 50).map((z) => ({ id: z.id, name: clip(z.name, 60) })),
    plants,
    weather: chatWeather,
  };
}
