import { addDaysToDate } from '../dates';
import { EXPOSURE, isOutdoorish } from '../placement';
import type { Placement, WeatherSnapshot } from '../types';
import { clamp } from '../util';

/** Reference ET0 (mm/day) at which weather has no effect. */
export const REFERENCE_ET0 = 3.5;
export const WEATHER_MIN = 0.6;
export const WEATHER_MAX = 1.5;
export const HEAT_SPIKE_C = 35;
export const HEAT_SPIKE_MULTIPLIER = 0.85;

export interface WeatherFactorResult {
  /** Final factor applied to the interval (includes the heat spike). */
  factor: number;
  /** ET0 part only, before the heat spike. */
  et0Factor: number;
  /** Mean ET0 used, `null` when there was no weather. */
  avgEt0: number | null;
  heatSpike: boolean;
}

/**
 * Weather multiplier for the watering interval.
 * avgEt0 = mean ET0 of the 3 days before `today` (fallback: any past days, else today).
 * factor = clamp((3.5 / max(avgEt0, 0.1)) ^ exposure, 0.6, 1.5), × 0.85 when a ≥35 °C day
 * is forecast today..today+2 for open-air placements.
 */
export function computeWeatherFactor(
  weather: WeatherSnapshot | null,
  placement: Placement,
): WeatherFactorResult {
  if (!weather) return { factor: 1, et0Factor: 1, avgEt0: null, heatSpike: false };

  const past = weather.daily.filter((d) => d.date < weather.today).slice(-3);
  const sample = past.length > 0 ? past : weather.daily.filter((d) => d.date === weather.today);
  const avgEt0 =
    sample.length > 0 ? sample.reduce((sum, d) => sum + d.et0Mm, 0) / sample.length : REFERENCE_ET0;

  const exposure = EXPOSURE[placement.setting];
  const et0Factor = clamp(
    Math.pow(REFERENCE_ET0 / Math.max(avgEt0, 0.1), exposure),
    WEATHER_MIN,
    WEATHER_MAX,
  );

  const until = addDaysToDate(weather.today, 2);
  const heatSpike =
    isOutdoorish(placement.setting) &&
    weather.daily.some((d) => d.date >= weather.today && d.date <= until && d.tempMaxC >= HEAT_SPIKE_C);

  return {
    factor: heatSpike ? et0Factor * HEAT_SPIKE_MULTIPLIER : et0Factor,
    et0Factor,
    avgEt0,
    heatSpike,
  };
}
