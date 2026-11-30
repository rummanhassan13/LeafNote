import type { Location } from '@/core/types';

import { rateLimitedBody, rawForecasts, rawGeocoding, RECORDED_AT } from '../__fixtures__';
import type { FetchLike, FetchResponseLike } from '../openMeteo';
import {
  CACHE_CLEARED_KEY,
  cacheKeyFor,
  createWeatherService,
  DEFAULT_TTL_MS,
  type WeatherStorage,
} from '../service';

const jsonResponse = (body: unknown, status = 200): FetchResponseLike => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const lisbon: Location = {
  id: 'geo:2267057',
  label: 'Lisbon, Portugal',
  lat: 38.7,
  lon: -9.1,
  timezone: 'Europe/Lisbon',
  hemisphere: 'north',
  country: 'Portugal',
};
const HOUR = 3_600_000;

function memoryStorage(): WeatherStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
  };
}

function setup(opts: { body?: unknown; storage?: ReturnType<typeof memoryStorage>; ttlMs?: number } = {}) {
  let nowMs = RECORDED_AT.getTime();
  const storage = opts.storage ?? memoryStorage();
  const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async (url) =>
    jsonResponse(
      url.includes('geocoding') ? rawGeocoding.lisbon : (opts.body ?? rawForecasts.recordedLisbon),
    ),
  );
  const service = createWeatherService({
    fetchImpl,
    storage,
    now: () => new Date(nowMs),
    ttlMs: opts.ttlMs,
    timeoutMs: 50,
  });
  return {
    service,
    storage,
    fetchImpl,
    advance: (ms: number) => {
      nowMs += ms;
    },
  };
}

describe('createWeatherService', () => {
  it('returns scenario snapshots without touching the network', async () => {
    const { service, fetchImpl } = setup();
    const res = await service.getWeather(lisbon, 'heatwave');
    expect(res.stale).toBe(false);
    expect(res.snapshot.source).toBe('scenario');
    expect(res.snapshot.scenario).toBe('heatwave');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetches live data once and keys it by the rounded requested location', async () => {
    const { service, storage, fetchImpl } = setup();
    const res = await service.getWeather({ ...lisbon, lat: 38.7234, lon: -9.1388 }, 'live');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      snapshot: expect.objectContaining({ source: 'open-meteo', scenario: 'live' }),
      stale: false,
    });
    expect(res.snapshot.locationKey).toBe('38.7,-9.1'); // not the API grid point 38.6,-9.0
    expect(res.snapshot.today).toBe('2026-11-30');
    expect(cacheKeyFor(lisbon)).toBe('leafnote.weather.v1:38.7,-9.1');
    expect([...storage.data.keys()]).toEqual(['leafnote.weather.v1:38.7,-9.1']);
  });

  it('serves the cache within 3 h (also across service instances) and refetches after', async () => {
    const { service, storage, fetchImpl, advance } = setup();
    await service.getWeather(lisbon, 'live');
    advance(DEFAULT_TTL_MS - 1);
    const cached = await service.getWeather({ ...lisbon, lat: 38.66 }, 'live'); // rounds to the same key
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(cached.stale).toBe(false);
    expect(cached.snapshot.fetchedAt).toBe(RECORDED_AT.toISOString());

    // A fresh instance (app restart) reads the persisted entry.
    const other = setup({ storage });
    other.advance(2 * HOUR);
    await other.service.getWeather(lisbon, 'live');
    expect(other.fetchImpl).not.toHaveBeenCalled();

    advance(1);
    await service.getWeather(lisbon, 'live');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('re-maps cached data against the clock (today rolls over at local midnight)', async () => {
    const { service, advance, fetchImpl } = setup();
    expect((await service.getWeather(lisbon, 'live')).snapshot.today).toBe('2026-11-30');
    advance(2 * HOUR); // 00:50 in Lisbon
    expect((await service.getWeather(lisbon, 'live')).snapshot.today).toBe('2026-12-01');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('force refetches inside the TTL', async () => {
    const { service, fetchImpl } = setup();
    await service.getWeather(lisbon, 'live');
    await service.getWeather(lisbon, 'live', { force: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('dedupes concurrent requests for the same location', async () => {
    const { service, fetchImpl } = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    fetchImpl.mockImplementation(async () => {
      await gate;
      return jsonResponse(rawForecasts.recordedLisbon);
    });
    const a = service.getWeather(lisbon, 'live');
    const b = service.getWeather({ ...lisbon, lat: 38.71 }, 'live');
    const c = service.getWeather(lisbon, 'live', { force: true });
    await new Promise((r) => setTimeout(r, 0));
    release();
    const results = await Promise.all([a, b, c]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.snapshot.source === 'open-meteo' && !r.stale)).toBe(true);
  });

  it.each([
    ['rate-limit body with HTTP 200', () => jsonResponse(rateLimitedBody, 200), /Daily API request limit/],
    ['rate-limit body with HTTP 429', () => jsonResponse(rateLimitedBody, 429), /HTTP 429/],
    ['network error', () => Promise.reject(new TypeError('fetch failed')), /fetch failed/],
  ])('falls back to the stale cache on %s', async (_name, failure, message) => {
    const { service, fetchImpl, advance } = setup();
    await service.getWeather(lisbon, 'live');
    advance(DEFAULT_TTL_MS + HOUR);
    fetchImpl.mockImplementation(async () => failure());
    const res = await service.getWeather(lisbon, 'live');
    expect(res.stale).toBe(true);
    expect(res.error).toMatch(message);
    expect(res.snapshot.source).toBe('open-meteo');
    expect(res.snapshot.fetchedAt).toBe(RECORDED_AT.toISOString());
  });

  it('falls back to a normal fixture snapshot when there is no cache', async () => {
    const { service } = setup({ body: rateLimitedBody });
    const res = await service.getWeather(lisbon, 'live');
    expect(res.stale).toBe(true);
    expect(res.error).toMatch(/Daily API request limit exceeded/);
    expect(res.snapshot).toMatchObject({
      source: 'fixture',
      scenario: 'live',
      locationKey: '38.7,-9.1',
      today: '2026-11-30',
    });
    expect(res.snapshot.daily).toHaveLength(10);
  });

  it('falls back on timeout', async () => {
    const { service, fetchImpl } = setup();
    fetchImpl.mockImplementation(() => new Promise(() => {}));
    const res = await service.getWeather(lisbon, 'live');
    expect(res).toMatchObject({ stale: true, snapshot: { source: 'fixture' } });
    expect(res.error).toMatch(/timed out/);
  });

  it('does not cache failures: the next call retries', async () => {
    const { service, fetchImpl } = setup({ body: rateLimitedBody });
    await service.getWeather(lisbon, 'live');
    fetchImpl.mockImplementation(async () => jsonResponse(rawForecasts.recordedLisbon));
    const res = await service.getWeather(lisbon, 'live');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(res).toMatchObject({ stale: false, snapshot: { source: 'open-meteo' } });
  });

  it('ignores corrupt cache entries and survives a failing storage', async () => {
    const storage = memoryStorage();
    storage.data.set(cacheKeyFor(lisbon), '{not json');
    const { service, fetchImpl } = setup({ storage });
    expect((await service.getWeather(lisbon, 'live')).stale).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const broken: ReturnType<typeof memoryStorage> = {
      data: new Map(),
      getItem: () => Promise.reject(new Error('disk')),
      setItem: () => Promise.reject(new Error('disk')),
    };
    const b = setup({ storage: broken });
    expect((await b.service.getWeather(lisbon, 'live')).snapshot.source).toBe('open-meteo');
    await b.service.getWeather(lisbon, 'live');
    expect(b.fetchImpl).toHaveBeenCalledTimes(1); // memory cache still works
  });

  it('clearCache forces a refetch, also for other instances', async () => {
    const { service, storage, fetchImpl, advance } = setup();
    await service.getWeather(lisbon, 'live');
    advance(1000);
    await service.clearCache();
    expect(storage.data.get(CACHE_CLEARED_KEY)).toBeDefined();
    advance(1000);
    await service.getWeather(lisbon, 'live');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const other = setup({ storage });
    other.advance(3000);
    await other.service.getWeather(lisbon, 'live');
    expect(other.fetchImpl).not.toHaveBeenCalled(); // entry fetched after the clear is valid
  });

  it('searchCities uses the injected fetch', async () => {
    const { service, fetchImpl } = setup();
    const results = await service.searchCities('Lisbon');
    expect(results[0].label).toBe('Lisbon, Portugal');
    expect(fetchImpl.mock.calls[0][0]).toContain('geocoding-api.open-meteo.com');
    expect(await service.searchCities('L')).toEqual([]);
  });
});
