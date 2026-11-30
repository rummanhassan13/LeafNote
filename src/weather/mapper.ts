/**
 * Open-Meteo forecast JSON → `WeatherSnapshot` (engine input).
 */
import type { WeatherDay, WeatherScenario, WeatherSnapshot } from '@/core/types';

import { localDateFromOffset, localIsoToMs } from './dates';
import { locationKeyFor } from './geo';
import type { OpenMeteoForecastResponse, Series } from './openMeteo';

const HOUR_MS = 3_600_000;

/** Defaults used only when a whole series is null. */
const DEFAULTS = {
  tempMaxC: 20,
  tempMinC: 12,
  humidityMeanPct: 60,
  et0Mm: 3,
  windGustMaxKmh: 0,
  uvIndexMax: 0,
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Fill `null`s with the previous non-null value (or, for leading gaps, the
 * first non-null value; or `fallback` if the series is all null).
 */
export function carryForward(values: Series, fallback: number): number[] {
  const first = values.find((v): v is number => v !== null);
  let last = first ?? fallback;
  return values.map((v) => {
    if (v !== null) last = v;
    return last;
  });
}

const zeros = (values: Series): number[] => values.map((v) => v ?? 0);

function mapDaily(daily: OpenMeteoForecastResponse['daily']): WeatherDay[] {
  // Continuous state (temperatures, humidity, ET0, gusts, UV) is carried over gaps;
  // event quantities (precipitation, probability) default to 0.
  const tMax = carryForward(daily.temperature_2m_max, DEFAULTS.tempMaxC);
  const tMin = carryForward(daily.temperature_2m_min, DEFAULTS.tempMinC);
  const hum = carryForward(daily.relative_humidity_2m_mean, DEFAULTS.humidityMeanPct);
  const et0 = carryForward(daily.et0_fao_evapotranspiration, DEFAULTS.et0Mm);
  const gust = carryForward(daily.wind_gusts_10m_max, DEFAULTS.windGustMaxKmh);
  const uv = carryForward(daily.uv_index_max, DEFAULTS.uvIndexMax);
  const precip = zeros(daily.precipitation_sum);
  const prob = zeros(daily.precipitation_probability_max);

  const rows: WeatherDay[] = [];
  daily.time.forEach((date, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const row: WeatherDay = {
      date,
      tempMaxC: tMax[i],
      tempMinC: Math.min(tMin[i], tMax[i]),
      precipMm: Math.max(0, precip[i]),
      precipProbPct: Math.min(100, Math.max(0, prob[i])),
      windGustMaxKmh: Math.max(0, gust[i]),
      uvIndexMax: Math.max(0, uv[i]),
      et0Mm: Math.max(0, et0[i]),
      humidityMeanPct: Math.min(100, Math.max(0, hum[i])),
    };
    const code = daily.weather_code[i];
    if (code !== null) row.weatherCode = code;
    rows.push(row);
  });
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

interface HourlyWindows {
  rainLast24hMm: number;
  rainNext12h: { mm: number; probabilityPct: number };
}

/**
 * Open-Meteo hourly precipitation at time T is the sum over the *preceding*
 * hour. With `nowHour` = now floored to the hour (local):
 * - last 24 h  = entries with T in (nowHour − 24 h, nowHour]  (24 entries)
 * - next 12 h  = entries with T in (nowHour, nowHour + 12 h]  (12 entries)
 */
export function hourlyWindows(json: OpenMeteoForecastResponse, now: Date): HourlyWindows {
  const localNowMs = now.getTime() + json.utc_offset_seconds * 1000;
  const nowHour = Math.floor(localNowMs / HOUR_MS) * HOUR_MS;
  let last24 = 0;
  let next12 = 0;
  let nextProb = 0;
  json.hourly.time.forEach((time, i) => {
    const t = localIsoToMs(time);
    if (Number.isNaN(t)) return;
    const mm = Math.max(0, json.hourly.precipitation[i] ?? 0);
    if (t > nowHour - 24 * HOUR_MS && t <= nowHour) last24 += mm;
    else if (t > nowHour && t <= nowHour + 12 * HOUR_MS) {
      next12 += mm;
      nextProb = Math.max(nextProb, json.hourly.precipitation_probability[i] ?? 0);
    }
  });
  return {
    rainLast24hMm: round1(last24),
    rainNext12h: { mm: round1(next12), probabilityPct: Math.min(100, nextProb) },
  };
}

export function mapForecast(
  json: OpenMeteoForecastResponse,
  now: Date,
  scenario: WeatherScenario = 'live',
  /** Key of the *requested* location; Open-Meteo snaps coordinates to its grid. */
  locationKey: string = locationKeyFor(json.latitude, json.longitude),
): WeatherSnapshot {
  const daily = mapDaily(json.daily);
  const today = localDateFromOffset(now, json.utc_offset_seconds);
  const todayRow = daily.find((d) => d.date === today);
  const { rainLast24hMm, rainNext12h } = hourlyWindows(json, now);

  let current: WeatherSnapshot['current'] = null;
  if (json.current && json.current.temperature_2m !== null) {
    current = {
      tempC: json.current.temperature_2m,
      humidityPct: json.current.relative_humidity_2m ?? todayRow?.humidityMeanPct ?? DEFAULTS.humidityMeanPct,
    };
    if (json.current.weather_code !== null) current.weatherCode = json.current.weather_code;
  }

  return {
    locationKey,
    fetchedAt: now.toISOString(),
    source: 'open-meteo',
    scenario,
    timezone: json.timezone,
    today,
    daily,
    rainLast24hMm,
    rainNext12h,
    current,
  };
}
