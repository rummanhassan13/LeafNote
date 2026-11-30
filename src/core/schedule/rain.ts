import { localDate } from '../dates';
import { isRainExposed } from '../placement';
import type { CareEvent, Plant, WeatherSnapshot } from '../types';

export const RAIN_CREDIT_MM = 5;
export const RAIN_POSTPONE_MM = 5;
export const RAIN_POSTPONE_PROB = 70;

/** Deterministic id of the rain credit for a plant on a local date. */
export function rainCreditId(plantId: string, date: string): string {
  return `rain:${plantId}:${date}`;
}

/** Reads the mm amount back out of a rain-credit note ("8 mm of rain"). */
export function rainCreditMm(event: CareEvent): number | null {
  const match = event.note?.match(/(\d+(?:\.\d+)?)\s*mm/);
  return match ? Number(match[1]) : null;
}

/**
 * Returns a new `rain_credit` event when ≥5 mm fell in the last 24 h on a plant
 * that gets rained on (outdoor ground / pot) and none was logged for it today.
 * The caller persists it. "Today" is `weather.today` (location timezone).
 */
export function detectRainCredit(input: {
  plant: Plant;
  events: CareEvent[];
  weather: WeatherSnapshot | null;
  now: Date;
}): CareEvent | null {
  const { plant, events, weather, now } = input;
  if (!weather || !isRainExposed(plant.placement.setting)) return null;
  if (weather.rainLast24hMm < RAIN_CREDIT_MM) return null;

  const today = weather.today;
  const id = rainCreditId(plant.id, today);
  const already = events.some(
    (e) =>
      e.plantId === plant.id &&
      e.type === 'rain_credit' &&
      (e.id === id || localDate(new Date(e.at), weather.timezone) === today),
  );
  if (already) return null;

  const mm = Math.round(weather.rainLast24hMm * 10) / 10;
  return {
    id,
    plantId: plant.id,
    type: 'rain_credit',
    soilReading: null,
    note: `${mm} mm of rain`,
    at: now.toISOString(),
    source: 'auto',
  };
}

/** True when ≥5 mm at ≥70% is forecast in the next 12 h. */
export function rainExpectedSoon(weather: WeatherSnapshot | null): boolean {
  return (
    !!weather &&
    weather.rainNext12h.mm >= RAIN_POSTPONE_MM &&
    weather.rainNext12h.probabilityPct >= RAIN_POSTPONE_PROB
  );
}
