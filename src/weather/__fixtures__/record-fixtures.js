/* global __dirname */
/**
 * Records REAL Open-Meteo responses as test fixtures, using the exact
 * production query parameters (kept in sync with `buildForecastUrl`).
 *
 * Run (behind an HTTPS proxy, Node ≥ 22.21 needs NODE_USE_ENV_PROXY=1):
 *   node src/weather/__fixtures__/record-fixtures.js && npx prettier --write 'src/weather/__fixtures__/*.json'
 *
 * Open-Meteo rate-limits shared IPs and then answers with
 *   {"error":true,"reason":"Daily API request limit exceeded. Please try again tomorrow."}
 * (HTTP 429/400, sometimes 200). Each request is retried with exponential
 * backoff; a recording that still fails is skipped (existing file kept) and
 * the first error body seen is saved as `rate-limited.json`.
 */
const fs = require('fs');
const path = require('path');

const DAILY = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_gusts_10m_max',
  'uv_index_max',
  'et0_fao_evapotranspiration',
  'relative_humidity_2m_mean',
].join(',');

const forecastUrl = (lat, lon) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}` +
  `&daily=${DAILY}&hourly=precipitation,precipitation_probability` +
  `&current=temperature_2m,relative_humidity_2m,weather_code` +
  `&timezone=auto&past_days=3&forecast_days=7&wind_speed_unit=kmh`;

const geocodingUrl = (name) =>
  `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en&format=json`;

const TARGETS = [
  { file: 'recorded-forecast-lisbon.json', url: forecastUrl(38.7, -9.1), kind: 'forecast' },
  { file: 'recorded-forecast-berlin.json', url: forecastUrl(52.5, 13.4), kind: 'forecast' },
  { file: 'recorded-forecast-mumbai.json', url: forecastUrl(19.1, 72.9), kind: 'forecast' },
  { file: 'recorded-geocoding-lisbon.json', url: geocodingUrl('Lisbon'), kind: 'geocoding' },
  { file: 'recorded-geocoding-springfield.json', url: geocodingUrl('Springfield'), kind: 'geocoding' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, kind, attempts = 4) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      const body = await res.json();
      const usable = res.ok && body && body.error !== true && (kind !== 'forecast' || body.daily);
      if (usable) return { body };
      lastError = { status: res.status, body };
      console.warn(`  attempt ${i + 1}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 120)}`);
    } catch (err) {
      lastError = { status: 0, body: null };
      console.warn(`  attempt ${i + 1}: ${err}`);
    }
    if (i < attempts - 1) await sleep(1000 * 2 ** i);
  }
  return { error: lastError };
}

(async () => {
  const recordedAt = new Date().toISOString();
  let failures = 0;
  for (const t of TARGETS) {
    console.log(`${t.file} ← ${t.url}`);
    const result = await fetchWithRetry(t.url, t.kind);
    if (result.body) {
      fs.writeFileSync(path.join(__dirname, t.file), `${JSON.stringify(result.body, null, 2)}\n`);
      console.log(`  saved (recorded ${recordedAt})`);
    } else {
      failures++;
      const errFile = path.join(__dirname, 'rate-limited.json');
      if (result.error && result.error.body && result.error.body.error === true && !fs.existsSync(errFile)) {
        fs.writeFileSync(errFile, `${JSON.stringify(result.error.body, null, 2)}\n`);
        console.log('  saved error body as rate-limited.json');
      }
    }
  }
  if (failures) {
    console.warn(`${failures} recording(s) failed; existing fixtures were kept.`);
    process.exitCode = 1;
  }
})();
