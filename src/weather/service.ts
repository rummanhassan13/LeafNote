/**
 * Weather service: scenario switch, cached live forecast, graceful fallback.
 *
 * - Scenario ≠ 'live' → synthetic snapshot, no network.
 * - Live → one fetch per rounded location per TTL (default 3 h), concurrent
 *   requests for the same location share one in-flight fetch.
 * - The raw Open-Meteo response is cached (not the mapped snapshot) and
 *   re-mapped on every read, so `today` and the rain windows follow the clock.
 * - On failure: stale cache (`stale: true`), else a `normal` synthetic snapshot
 *   with `source: 'fixture'` — `getWeather` never rejects.
 */
import type { Location, WeatherScenario, WeatherSnapshot } from '@/core/types';

import { searchCities as searchCitiesApi } from './geocoding';
import { locationKeyFor } from './geo';
import { mapForecast } from './mapper';
import {
  DEFAULT_TIMEOUT_MS,
  fetchForecast,
  parseForecastResponse,
  type FetchLike,
  type OpenMeteoForecastResponse,
} from './openMeteo';
import { buildScenarioSnapshot } from './scenarios';

export const CACHE_PREFIX = 'leafnote.weather.v1:';
/** Entries fetched at or before this instant are ignored (set by `clearCache`). */
export const CACHE_CLEARED_KEY = 'leafnote.weather.v1.clearedAt';
export const DEFAULT_TTL_MS = 3 * 60 * 60 * 1000;

export interface WeatherStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface WeatherServiceOptions {
  fetchImpl: FetchLike;
  storage: WeatherStorage;
  now?: () => Date;
  ttlMs?: number;
  timeoutMs?: number;
}

export interface WeatherResult {
  snapshot: WeatherSnapshot;
  /** True when a refresh failed and older cached (or synthetic) data is returned instead. */
  stale: boolean;
  error?: string;
}

export interface WeatherService {
  getWeather(
    location: Location,
    scenario: WeatherScenario,
    opts?: { force?: boolean },
  ): Promise<WeatherResult>;
  searchCities(query: string, signal?: AbortSignal): Promise<Location[]>;
  /** Forget every cached forecast (memory + persisted). */
  clearCache(): Promise<void>;
}

interface CacheEntry {
  v: 1;
  fetchedAt: string;
  response: OpenMeteoForecastResponse;
}

export function cacheKeyFor(location: Pick<Location, 'lat' | 'lon'>): string {
  return `${CACHE_PREFIX}${locationKeyFor(location.lat, location.lon)}`;
}

function parseEntry(raw: string | null): CacheEntry | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<CacheEntry>;
    if (obj?.v !== 1 || typeof obj.fetchedAt !== 'string' || Number.isNaN(Date.parse(obj.fetchedAt))) {
      return null;
    }
    return { v: 1, fetchedAt: obj.fetchedAt, response: parseForecastResponse(obj.response) };
  } catch {
    return null;
  }
}

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function createWeatherService({
  fetchImpl,
  storage,
  now = () => new Date(),
  ttlMs = DEFAULT_TTL_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: WeatherServiceOptions): WeatherService {
  const memory = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<CacheEntry>>();
  let clearedAtMs: number | null = null;
  let clearedAtLoad: Promise<number> | null = null;

  const loadClearedAt = (): Promise<number> => {
    if (clearedAtMs !== null) return Promise.resolve(clearedAtMs);
    clearedAtLoad ??= storage
      .getItem(CACHE_CLEARED_KEY)
      .then((raw) => (raw ? Date.parse(raw) : NaN))
      .catch(() => NaN)
      .then((ms) => {
        clearedAtMs ??= Number.isNaN(ms) ? 0 : ms;
        return clearedAtMs;
      });
    return clearedAtLoad;
  };

  async function readCache(key: string): Promise<CacheEntry | null> {
    const clearedAt = await loadClearedAt();
    let entry = memory.get(key) ?? null;
    if (!entry) {
      try {
        entry = parseEntry(await storage.getItem(key));
      } catch {
        entry = null;
      }
      if (entry) memory.set(key, entry);
    }
    if (entry && Date.parse(entry.fetchedAt) <= clearedAt) return null;
    return entry;
  }

  function fetchAndStore(location: Location, key: string): Promise<CacheEntry> {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const promise = (async () => {
      const response = await fetchForecast(location.lat, location.lon, fetchImpl, undefined, timeoutMs);
      const entry: CacheEntry = { v: 1, fetchedAt: now().toISOString(), response };
      memory.set(key, entry);
      try {
        await storage.setItem(key, JSON.stringify(entry));
      } catch {
        // Persisting is best-effort; the in-memory copy still serves this session.
      }
      return entry;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  }

  function toSnapshot(entry: CacheEntry, location: Location): WeatherSnapshot {
    const snapshot = mapForecast(entry.response, now(), 'live', locationKeyFor(location.lat, location.lon));
    return { ...snapshot, fetchedAt: entry.fetchedAt };
  }

  async function getWeather(
    location: Location,
    scenario: WeatherScenario,
    opts: { force?: boolean } = {},
  ): Promise<WeatherResult> {
    if (scenario !== 'live') {
      return { snapshot: buildScenarioSnapshot(scenario, location, now()), stale: false };
    }
    const key = cacheKeyFor(location);
    const cached = await readCache(key);
    if (cached && !opts.force) {
      const age = now().getTime() - Date.parse(cached.fetchedAt);
      if (age >= 0 && age < ttlMs) return { snapshot: toSnapshot(cached, location), stale: false };
    }
    try {
      const entry = await fetchAndStore(location, key);
      return { snapshot: toSnapshot(entry, location), stale: false };
    } catch (err) {
      const error = errorMessage(err);
      if (cached) return { snapshot: toSnapshot(cached, location), stale: true, error };
      const fallback = buildScenarioSnapshot('normal', location, now());
      return { snapshot: { ...fallback, source: 'fixture', scenario: 'live' }, stale: true, error };
    }
  }

  async function clearCache(): Promise<void> {
    memory.clear();
    const at = now();
    clearedAtMs = at.getTime();
    try {
      await storage.setItem(CACHE_CLEARED_KEY, at.toISOString());
    } catch {
      // In-memory marker still applies for this session.
    }
  }

  return {
    getWeather,
    searchCities: (query, signal) => searchCitiesApi(query, fetchImpl, signal, timeoutMs),
    clearCache,
  };
}
