/**
 * Open-Meteo forecast client (https://open-meteo.com/en/docs).
 *
 * Pure TS: `fetch` is injected so this runs in Node/Jest, React Native and web.
 */
import { roundCoord } from './geo';

export const FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
export const DEFAULT_TIMEOUT_MS = 10_000;

export const DAILY_VARIABLES = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_gusts_10m_max',
  'uv_index_max',
  'et0_fao_evapotranspiration',
  'relative_humidity_2m_mean',
] as const;
export const HOURLY_VARIABLES = ['precipitation', 'precipitation_probability'] as const;
export const CURRENT_VARIABLES = ['temperature_2m', 'relative_humidity_2m', 'weather_code'] as const;

export type DailyVariable = (typeof DAILY_VARIABLES)[number];
export type HourlyVariable = (typeof HOURLY_VARIABLES)[number];

/** Minimal response shape we rely on; `fetch`, RN fetch and test fakes all satisfy it. */
export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<FetchResponseLike>;

/** Nullable numeric series exactly as Open-Meteo returns it (gaps are `null`). */
export type Series = (number | null)[];

export interface OpenMeteoForecastResponse {
  latitude: number;
  longitude: number;
  generationtime_ms: number;
  utc_offset_seconds: number;
  timezone: string;
  timezone_abbreviation: string;
  elevation: number;
  current_units?: Record<string, string>;
  current?: {
    time: string;
    interval: number;
    temperature_2m: number | null;
    relative_humidity_2m: number | null;
    weather_code: number | null;
  };
  hourly_units?: Record<string, string>;
  hourly: { time: string[] } & Record<HourlyVariable, Series>;
  daily_units?: Record<string, string>;
  daily: { time: string[] } & Record<DailyVariable, Series>;
}

export type WeatherErrorKind = 'timeout' | 'aborted' | 'network' | 'http' | 'invalid';

export class WeatherFetchError extends Error {
  readonly kind: WeatherErrorKind;
  readonly status?: number;
  constructor(kind: WeatherErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'WeatherFetchError';
    this.kind = kind;
    this.status = status;
  }
}

export function buildForecastUrl(lat: number, lon: number): string {
  const params: [string, string][] = [
    ['latitude', roundCoord(lat).toFixed(1)],
    ['longitude', roundCoord(lon).toFixed(1)],
    ['daily', DAILY_VARIABLES.join(',')],
    ['hourly', HOURLY_VARIABLES.join(',')],
    ['current', CURRENT_VARIABLES.join(',')],
    ['timezone', 'auto'],
    ['past_days', '3'],
    ['forecast_days', '7'],
    ['wind_speed_unit', 'kmh'],
  ];
  return `${FORECAST_ENDPOINT}?${params.map(([k, v]) => `${k}=${v}`).join('&')}`;
}

/* -------------------------------------------------------------------------- */
/* Defensive validation                                                        */
/* -------------------------------------------------------------------------- */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const numOr = (v: unknown, fallback: number): number => num(v) ?? fallback;
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** Coerce to a series of exactly `length` entries; non-numbers become `null`. */
function series(v: unknown, length: number): Series {
  const arr = Array.isArray(v) ? v : [];
  return Array.from({ length }, (_, i) => num(arr[i]));
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => str(x)) : [];
}

function stringRecord(v: unknown): Record<string, string> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) out[k] = str(val);
  return out;
}

/**
 * Validate an unknown JSON value into an `OpenMeteoForecastResponse`.
 * Throws `WeatherFetchError('invalid')` only when the payload is unusable
 * (an API error object or no daily time axis); everything else is normalised.
 */
export function parseForecastResponse(json: unknown): OpenMeteoForecastResponse {
  if (!isObj(json)) throw new WeatherFetchError('invalid', 'Forecast response is not an object');
  if (json.error === true) {
    throw new WeatherFetchError('invalid', `Open-Meteo error: ${str(json.reason, 'unknown reason')}`);
  }
  const dailyIn = isObj(json.daily) ? json.daily : {};
  const dailyTime = strings(dailyIn.time);
  if (dailyTime.length === 0) throw new WeatherFetchError('invalid', 'Forecast response has no daily data');

  const hourlyIn = isObj(json.hourly) ? json.hourly : {};
  const hourlyTime = strings(hourlyIn.time);

  const daily = { time: dailyTime } as OpenMeteoForecastResponse['daily'];
  for (const key of DAILY_VARIABLES) daily[key] = series(dailyIn[key], dailyTime.length);
  const hourly = { time: hourlyTime } as OpenMeteoForecastResponse['hourly'];
  for (const key of HOURLY_VARIABLES) hourly[key] = series(hourlyIn[key], hourlyTime.length);

  const currentIn = isObj(json.current) ? json.current : null;

  return {
    latitude: numOr(json.latitude, 0),
    longitude: numOr(json.longitude, 0),
    generationtime_ms: numOr(json.generationtime_ms, 0),
    utc_offset_seconds: numOr(json.utc_offset_seconds, 0),
    timezone: str(json.timezone, 'GMT'),
    timezone_abbreviation: str(json.timezone_abbreviation, 'GMT'),
    elevation: numOr(json.elevation, 0),
    current_units: stringRecord(json.current_units),
    current: currentIn
      ? {
          time: str(currentIn.time),
          interval: numOr(currentIn.interval, 900),
          temperature_2m: num(currentIn.temperature_2m),
          relative_humidity_2m: num(currentIn.relative_humidity_2m),
          weather_code: num(currentIn.weather_code),
        }
      : undefined,
    hourly_units: stringRecord(json.hourly_units),
    hourly,
    daily_units: stringRecord(json.daily_units),
    daily,
  };
}

/* -------------------------------------------------------------------------- */
/* Fetch                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * GET JSON with a hard timeout. Rejects with `WeatherFetchError` even if the
 * injected fetch ignores the abort signal.
 */
export function fetchJson(
  url: string,
  fetchImpl: FetchLike,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new WeatherFetchError('aborted', 'Request aborted'));
      return;
    }
    const controller = new AbortController();
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => {
      controller.abort();
      finish(() => reject(new WeatherFetchError('aborted', 'Request aborted')));
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new WeatherFetchError('timeout', `Request timed out after ${timeoutMs} ms`)));
    }, timeoutMs);
    signal?.addEventListener('abort', onAbort);

    fetchImpl(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          let reason = '';
          try {
            const body = await res.json();
            if (isObj(body) && typeof body.reason === 'string') reason = `: ${body.reason}`;
          } catch {
            // ignore unreadable error bodies
          }
          throw new WeatherFetchError('http', `HTTP ${res.status}${reason}`, res.status);
        }
        try {
          return await res.json();
        } catch {
          throw new WeatherFetchError('invalid', 'Response is not valid JSON');
        }
      })
      .then(
        (body) => finish(() => resolve(body)),
        (err: unknown) =>
          finish(() =>
            reject(
              err instanceof WeatherFetchError
                ? err
                : new WeatherFetchError('network', err instanceof Error ? err.message : 'Network error'),
            ),
          ),
      );
  });
}

export async function fetchForecast(
  lat: number,
  lon: number,
  fetchImpl: FetchLike,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<OpenMeteoForecastResponse> {
  const json = await fetchJson(buildForecastUrl(lat, lon), fetchImpl, signal, timeoutMs);
  return parseForecastResponse(json);
}
