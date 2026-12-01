/**
 * Deterministic synthetic weather for the developer scenario switcher.
 *
 * Each scenario has 10 daily rows: 3 past days, today, and 6 forecast days,
 * dated relative to "today" in the location's timezone. Values are chosen to
 * clearly cross the alert-engine thresholds on TODAY for the scenario's own
 * alert(s) while staying quiet for every other alert:
 *
 *   heatwave max ≥ 35 °C · heavy rain ≥ 10 mm · gusts ≥ 50 km/h · cold min ≤ 5 °C
 *   (open-air plants also get a cold snap at or below their own comfortable minimum — up
 *   to 18 °C in the mock species catalog — so every other scenario keeps its lows above 18 °C)
 *   dry air humidity < 30 % · high UV ≥ 8 · rain credit ≥ 5 mm (last 24 h)
 *   rain postpone ≥ 5 mm in next 12 h with ≥ 70 %
 */
import type { Location, WeatherDay, WeatherScenario, WeatherSnapshot } from '@/core/types';

import { addDays, localDateInTimezone } from './dates';
import { locationKeyFor } from './geo';

export type SyntheticScenario = Exclude<WeatherScenario, 'live'>;

export const SYNTHETIC_SCENARIOS: readonly SyntheticScenario[] = [
  'normal',
  'heatwave',
  'storm',
  'cold_snap',
  'dry_air',
];

/** Column-wise table: index 0 = today − 3, index 3 = today, index 9 = today + 6. */
interface ScenarioTable {
  max: number[];
  min: number[];
  precip: number[];
  prob: number[];
  gust: number[];
  uv: number[];
  et0: number[];
  hum: number[];
  code: number[];
  rainLast24hMm: number;
  rainNext12h: { mm: number; probabilityPct: number };
  current: { tempC: number; humidityPct: number; weatherCode: number };
}

//                     -3    -2    -1   today   +1    +2    +3    +4    +5    +6
const TABLES: Record<SyntheticScenario, ScenarioTable> = {
  normal: {
    max: [21.4, 22.1, 22.8, 22.0, 22.6, 23.1, 21.7, 20.9, 21.8, 22.5],
    min: [18.4, 18.7, 19.0, 18.6, 18.8, 19.1, 18.5, 18.2, 18.4, 18.7],
    precip: [0, 0, 0.3, 0, 0, 0, 0.6, 1.2, 0, 0],
    prob: [5, 8, 20, 10, 5, 8, 25, 35, 15, 5],
    gust: [18.4, 20.2, 22.7, 19.8, 21.2, 23.4, 24.1, 22.0, 19.1, 18.7],
    uv: [5.1, 5.3, 4.8, 5.2, 5.4, 5.6, 4.6, 4.2, 5.0, 5.3],
    et0: [3.4, 3.6, 3.3, 3.5, 3.6, 3.8, 3.2, 3.0, 3.4, 3.6],
    hum: [61, 58, 64, 60, 59, 57, 66, 70, 63, 60],
    code: [1, 2, 3, 2, 1, 1, 3, 61, 2, 1],
    rainLast24hMm: 0.3,
    rainNext12h: { mm: 0, probabilityPct: 10 },
    current: { tempC: 19.6, humidityPct: 58, weatherCode: 2 },
  },
  heatwave: {
    max: [32.4, 33.6, 34.3, 39.2, 40.1, 38.4, 34.2, 31.5, 29.8, 28.6],
    min: [21.2, 22.4, 23.6, 25.1, 26.3, 24.8, 22.5, 20.4, 19.6, 18.9],
    precip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    prob: [0, 0, 0, 0, 0, 2, 5, 8, 10, 6],
    gust: [18.7, 16.2, 15.4, 17.3, 19.8, 22.4, 26.1, 24.5, 20.8, 19.2],
    uv: [9.1, 9.3, 9.4, 9.8, 10.0, 9.6, 9.0, 8.6, 8.2, 8.1],
    et0: [6.6, 6.9, 7.1, 7.4, 7.5, 7.2, 6.5, 5.8, 5.3, 5.0],
    hum: [38, 36, 35, 34, 33, 35, 39, 44, 48, 50],
    code: [0, 0, 0, 0, 0, 0, 1, 1, 2, 1],
    rainLast24hMm: 0,
    rainNext12h: { mm: 0, probabilityPct: 0 },
    current: { tempC: 36.8, humidityPct: 31, weatherCode: 0 },
  },
  storm: {
    max: [22.4, 21.8, 21.2, 20.6, 21.0, 21.9, 22.4, 23.0, 23.4, 22.8],
    min: [18.6, 18.4, 18.3, 18.2, 18.3, 18.5, 18.8, 19.1, 19.4, 18.9],
    precip: [1.2, 3.4, 14.6, 26.4, 7.8, 2.1, 0.4, 0, 0.8, 1.5],
    prob: [30, 55, 90, 95, 75, 45, 20, 10, 25, 35],
    gust: [28.4, 36.9, 48.2, 76.3, 44.6, 34.2, 26.5, 22.1, 24.8, 27.3],
    uv: [3.8, 2.9, 1.6, 1.2, 2.4, 3.6, 4.4, 4.9, 4.7, 4.1],
    et0: [2.4, 1.9, 1.4, 1.5, 1.7, 2.3, 2.8, 3.1, 3.0, 2.7],
    hum: [78, 84, 91, 92, 89, 83, 77, 72, 74, 79],
    code: [3, 61, 65, 95, 63, 80, 3, 2, 61, 61],
    rainLast24hMm: 18.4,
    rainNext12h: { mm: 16.2, probabilityPct: 95 },
    current: { tempC: 19.4, humidityPct: 94, weatherCode: 95 },
  },
  cold_snap: {
    max: [11.6, 9.8, 7.9, 4.8, 4.2, 6.1, 7.8, 9.4, 10.6, 11.2],
    min: [7.8, 6.9, 6.2, -2.4, -3.1, 0.6, 3.8, 6.4, 7.1, 7.6],
    precip: [0, 0, 0.2, 0, 0.6, 0, 0, 0.4, 0, 0],
    prob: [10, 15, 20, 10, 35, 15, 10, 20, 10, 5],
    gust: [26.4, 30.1, 32.8, 27.5, 24.9, 22.3, 21.4, 23.8, 25.6, 24.1],
    uv: [2.4, 2.2, 2.0, 2.1, 1.8, 2.2, 2.4, 2.3, 2.5, 2.6],
    et0: [1.3, 1.2, 1.1, 0.9, 0.8, 1.0, 1.1, 1.2, 1.3, 1.3],
    hum: [68, 70, 72, 71, 74, 69, 67, 70, 68, 66],
    code: [2, 3, 3, 0, 71, 1, 2, 3, 2, 1],
    rainLast24hMm: 0.2,
    rainNext12h: { mm: 0, probabilityPct: 10 },
    current: { tempC: 1.4, humidityPct: 72, weatherCode: 0 },
  },
  dry_air: {
    max: [24.8, 25.6, 26.3, 27.1, 27.4, 26.8, 25.9, 24.7, 23.8, 23.2],
    min: [18.4, 18.8, 19.1, 19.6, 19.9, 19.5, 19.0, 18.6, 18.3, 18.2],
    precip: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    prob: [0, 0, 0, 0, 0, 0, 5, 10, 10, 5],
    gust: [22.4, 24.1, 25.8, 25.3, 26.4, 24.7, 22.9, 21.5, 20.8, 21.9],
    uv: [5.8, 6.0, 6.1, 6.0, 6.2, 6.1, 5.9, 5.7, 5.6, 5.5],
    et0: [4.6, 5.0, 5.3, 5.5, 5.6, 5.4, 5.0, 4.6, 4.3, 4.1],
    hum: [38, 34, 31, 22, 21, 24, 29, 34, 39, 43],
    code: [0, 0, 1, 0, 0, 0, 1, 2, 1, 1],
    rainLast24hMm: 0,
    rainNext12h: { mm: 0, probabilityPct: 0 },
    current: { tempC: 25.3, humidityPct: 18, weatherCode: 0 },
  },
};

export const SCENARIO_PAST_DAYS = 3;
export const SCENARIO_FORECAST_DAYS = 7;

export function buildScenarioSnapshot(
  scenario: SyntheticScenario,
  location: Location,
  now: Date,
): WeatherSnapshot {
  const t = TABLES[scenario] ?? TABLES.normal;
  const today = localDateInTimezone(now, location.timezone);
  const daily: WeatherDay[] = t.max.map((_, i) => ({
    date: addDays(today, i - SCENARIO_PAST_DAYS),
    tempMaxC: t.max[i],
    tempMinC: t.min[i],
    precipMm: t.precip[i],
    precipProbPct: t.prob[i],
    windGustMaxKmh: t.gust[i],
    uvIndexMax: t.uv[i],
    et0Mm: t.et0[i],
    humidityMeanPct: t.hum[i],
    weatherCode: t.code[i],
  }));
  return {
    locationKey: locationKeyFor(location.lat, location.lon),
    fetchedAt: now.toISOString(),
    source: 'scenario',
    scenario,
    timezone: location.timezone,
    today,
    daily,
    rainLast24hMm: t.rainLast24hMm,
    rainNext12h: { ...t.rainNext12h },
    current: { ...t.current },
  };
}
