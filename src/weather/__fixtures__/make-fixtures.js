/* global __dirname */
/**
 * Generates hand-authored Open-Meteo forecast fixtures for edge cases the real
 * recordings (record-fixtures.js) cannot guarantee: rain inside the 24 h / 12 h
 * windows, heavy monsoon rain, and `null` gaps. Shapes and units mirror the
 * real response of
 *   /v1/forecast?daily=…&hourly=precipitation,precipitation_probability
 *   &current=temperature_2m,relative_humidity_2m,weather_code
 *   &timezone=auto&past_days=3&forecast_days=7&wind_speed_unit=kmh
 * Daily precipitation_sum equals the sum of the hourly values, and
 * precipitation_probability_max equals the hourly maximum, as in the real API.
 *
 * Run: node src/weather/__fixtures__/make-fixtures.js && npx prettier --write 'src/weather/__fixtures__/*.json'
 */
const fs = require('fs');
const path = require('path');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Distribute `totalMm` over the given hour ranges (inclusive, hour = end of
 * the accumulation hour) in 0.1 mm steps.
 */
function distribute(totalMm, ranges, rand) {
  const hours = new Array(24).fill(0);
  const tenths = Math.round(totalMm * 10);
  if (tenths === 0) return hours;
  const idx = [];
  for (const [a, b] of ranges) for (let h = a; h <= b; h++) idx.push(h);
  const weights = idx.map(() => 0.3 + rand());
  const sum = weights.reduce((s, w) => s + w, 0);
  let assigned = 0;
  idx.forEach((h, i) => {
    const t = Math.floor((tenths * weights[i]) / sum);
    hours[h] = t;
    assigned += t;
  });
  let k = 0;
  while (assigned < tenths) {
    hours[idx[k % idx.length]] += 1;
    assigned += 1;
    k += 1;
  }
  return hours.map((t) => t / 10);
}

function build(spec) {
  const rand = mulberry32(spec.seed);
  const dailyTime = spec.days.map((_, i) => addDays(spec.start, i));
  const hourlyTime = [];
  const hourlyPrecip = [];
  const hourlyProb = [];
  const precipSum = [];
  const probMax = [];

  spec.days.forEach((d, i) => {
    const mm = distribute(d.precip, d.rainHours || [], rand);
    for (let h = 0; h < 24; h++) {
      hourlyTime.push(`${dailyTime[i]}T${pad(h)}:00`);
      hourlyPrecip.push(mm[h]);
      let p;
      if (mm[h] > 0) p = d.prob - Math.floor(rand() * 15);
      else p = Math.floor(d.prob * (0.25 + rand() * 0.45));
      p = Math.max(0, Math.min(100, p));
      hourlyProb.push(p);
    }
    // Pin the daily max to the specified value on one hour, as recorded.
    let maxProb;
    const peak = i * 24 + (d.rainHours && d.rainHours.length ? d.rainHours[0][0] : 15);
    hourlyProb[peak] = d.prob;
    maxProb = Math.max(...hourlyProb.slice(i * 24, i * 24 + 24));
    precipSum.push(Math.round(mm.reduce((s, v) => s + v, 0) * 10) / 10);
    probMax.push(maxProb);
  });

  const pick = (k) => spec.days.map((d) => (d[k] === undefined ? null : d[k]));

  return {
    latitude: spec.latitude,
    longitude: spec.longitude,
    generationtime_ms: spec.generationtime_ms,
    utc_offset_seconds: spec.utc_offset_seconds,
    timezone: spec.timezone,
    timezone_abbreviation: spec.timezone_abbreviation,
    elevation: spec.elevation,
    current_units: {
      time: 'iso8601',
      interval: 'seconds',
      temperature_2m: '°C',
      relative_humidity_2m: '%',
      weather_code: 'wmo code',
    },
    current: {
      time: spec.current.time,
      interval: 900,
      temperature_2m: spec.current.temperature_2m,
      relative_humidity_2m: spec.current.relative_humidity_2m,
      weather_code: spec.current.weather_code,
    },
    hourly_units: { time: 'iso8601', precipitation: 'mm', precipitation_probability: '%' },
    hourly: {
      time: hourlyTime,
      precipitation: hourlyPrecip,
      precipitation_probability: hourlyProb,
    },
    daily_units: {
      time: 'iso8601',
      weather_code: 'wmo code',
      temperature_2m_max: '°C',
      temperature_2m_min: '°C',
      precipitation_sum: 'mm',
      precipitation_probability_max: '%',
      wind_gusts_10m_max: 'km/h',
      uv_index_max: '',
      et0_fao_evapotranspiration: 'mm',
      relative_humidity_2m_mean: '%',
    },
    daily: {
      time: dailyTime,
      weather_code: pick('code'),
      temperature_2m_max: pick('max'),
      temperature_2m_min: pick('min'),
      precipitation_sum: precipSum,
      precipitation_probability_max: probMax,
      wind_gusts_10m_max: pick('gust'),
      uv_index_max: pick('uv'),
      et0_fao_evapotranspiration: pick('et0'),
      relative_humidity_2m_mean: pick('hum'),
    },
  };
}

const d = (code, max, min, precip, prob, gust, uv, et0, hum, rainHours) => ({
  code,
  max,
  min,
  precip,
  prob,
  gust,
  uv,
  et0,
  hum,
  rainHours,
});

const SPECS = {
  // Request 52.5,13.4 · today 2026-01-20 · cold, overcast, light rain/snow.
  'synthetic-berlin-winter': {
    seed: 2,
    latitude: 52.52,
    longitude: 13.419998,
    generationtime_ms: 0.2510547637939453,
    utc_offset_seconds: 3600,
    timezone: 'Europe/Berlin',
    timezone_abbreviation: 'GMT+1',
    elevation: 38.0,
    start: '2026-01-17',
    current: { time: '2026-01-20T08:00', temperature_2m: 0.4, relative_humidity_2m: 93, weather_code: 61 },
    days: [
      d(3, 2.1, -1.8, 0, 10, 24.8, undefined, 0.21, 86),
      d(71, 0.6, -3.9, 0.8, 45, 27.4, 0.6, 0.18, 90, [[2, 7]]),
      d(61, 3.4, -0.6, 4.1, 80, 46.1, 0.55, 0.24, 92, [[18, 23]]),
      d(61, 4.2, 0.3, 3.6, 70, 52.6, 0.7, 0.27, 89, [
        [3, 6],
        [15, 18],
      ]),
      d(3, 3.1, -2.2, 0, 20, 38.9, 0.95, 0.31, 84),
      d(45, 1.4, -4.6, 0, 10, 18.3, 0.9, 0.19, 91),
      d(73, 0.2, -5.1, 2.4, 60, 22.7, 0.8, 0.15, 88, [[6, 12]]),
      d(3, 1.8, -3.3, 0, 15, 26.1, 1.05, 0.22, 83),
      d(2, 3.6, -1.4, 0, 10, 29.4, 1.1, 0.28, 79),
      d(61, 5.2, 0.9, 1.3, 55, 41.8, 0.85, 0.33, undefined, [[16, 20]]),
    ],
  },
  // Request 19.1,72.9 · today 2026-07-08 · active monsoon, very wet and humid.
  'synthetic-mumbai-monsoon': {
    seed: 3,
    latitude: 19.125,
    longitude: 72.875,
    generationtime_ms: 0.1919269561767578,
    utc_offset_seconds: 19800,
    timezone: 'Asia/Kolkata',
    timezone_abbreviation: 'GMT+5:30',
    elevation: 14.0,
    start: '2026-07-05',
    current: { time: '2026-07-08T09:30', temperature_2m: 27.1, relative_humidity_2m: 94, weather_code: 65 },
    days: [
      d(63, 30.4, 26.1, 34.8, 90, 47.5, 5.2, 2.84, 86, [[0, 23]]),
      d(65, 29.6, 25.8, 61.7, 100, 58.3, 4.4, 2.31, 90, [[0, 23]]),
      d(81, 29.9, 25.9, 47.9, 95, 54.0, 4.85, 2.47, 89, [[0, 23]]),
      d(65, 28.7, 25.3, 84.6, 100, 64.8, 3.6, 2.02, 93, [[0, 23]]),
      d(65, 29.1, 25.5, 69.4, 100, 61.2, 3.95, 2.16, 92, [[0, 23]]),
      d(82, 29.8, 25.9, 40.3, 90, 52.4, 4.7, 2.58, 88, [
        [0, 10],
        [14, 23],
      ]),
      d(63, 30.2, 26.2, 55.1, 95, 49.6, 4.9, 2.66, 89, [[0, 23]]),
      d(80, 30.7, 26.4, 29.8, 85, 45.2, 5.6, 2.95, 86, [
        [2, 9],
        [15, 22],
      ]),
      d(80, 30.9, 26.5, 21.6, 80, 43.8, 6.1, 3.08, 85, [
        [4, 8],
        [16, 21],
      ]),
      d(63, 30.5, 26.3, 18.2, 80, 44.1, 5.8, 3.0, 86, [[10, 20]]),
    ],
  },
};

for (const [name, spec] of Object.entries(SPECS)) {
  const out = build(spec);
  fs.writeFileSync(path.join(__dirname, `${name}.json`), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${name}.json (${out.hourly.time.length} hourly, ${out.daily.time.length} daily)`);
}
