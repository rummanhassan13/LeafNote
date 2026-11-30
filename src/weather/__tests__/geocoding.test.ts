import { rateLimitedBody, rawGeocoding } from '../__fixtures__';
import {
  buildGeocodingUrl,
  formatCityLabel,
  locationFromCoords,
  mapGeocodingResponse,
  roundCoord,
  searchCities,
} from '../geocoding';
import type { FetchLike } from '../openMeteo';

const jsonResponse = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('roundCoord', () => {
  it('rounds to 1 decimal and normalises -0', () => {
    expect(roundCoord(38.72509)).toBe(38.7);
    expect(roundCoord(-9.1498)).toBe(-9.1);
    expect(roundCoord(-33.86785)).toBe(-33.9);
    expect(Object.is(roundCoord(-0.04), 0)).toBe(true);
  });
});

describe('buildGeocodingUrl', () => {
  it('encodes the query and fixes count/language/format', () => {
    const url = new URL(buildGeocodingUrl('  São Paulo '));
    expect(url.origin + url.pathname).toBe('https://geocoding-api.open-meteo.com/v1/search');
    expect(url.searchParams.get('name')).toBe('São Paulo');
    expect(url.searchParams.get('count')).toBe('8');
    expect(url.searchParams.get('language')).toBe('en');
    expect(url.searchParams.get('format')).toBe('json');
  });
});

describe('formatCityLabel', () => {
  it.each([
    ['Lisbon', 'Lisbon District', 'Portugal', 'Lisbon, Portugal'],
    ['Lisbon', 'Lisbon', 'Portugal', 'Lisbon, Portugal'],
    ['Berlin', 'State of Berlin', 'Germany', 'Berlin, Germany'],
    ['Springfield', 'Illinois', 'United States', 'Springfield, Illinois, United States'],
    ['Kansas City', 'Kansas', 'United States', 'Kansas City, Kansas, United States'],
    ['Singapore', undefined, 'Singapore', 'Singapore'],
    ['Monaco', 'Monaco', 'Monaco', 'Monaco'],
    ['Nowhere', undefined, undefined, 'Nowhere'],
  ])('%s / %s / %s → %s', (name, admin1, country, expected) => {
    expect(formatCityLabel(name, admin1, country)).toBe(expected);
  });
});

describe('mapGeocodingResponse (real recordings)', () => {
  it('maps Lisbon with rounded coordinates and hemisphere', () => {
    const results = mapGeocodingResponse(rawGeocoding.lisbon);
    expect(results.length).toBeGreaterThan(1);
    expect(results[0]).toEqual({
      id: 'geo:2267057',
      label: 'Lisbon, Portugal',
      lat: 38.7,
      lon: -9.1,
      timezone: 'Europe/Lisbon',
      hemisphere: 'north',
      country: 'Portugal',
    });
    expect(results[1]).toMatchObject({ label: 'Lisbon, Ohio, United States', lat: 40.8, lon: -80.8 });
  });

  it('keeps ambiguous names apart by admin1', () => {
    const labels = mapGeocodingResponse(rawGeocoding.springfield).map((l) => l.label);
    expect(labels).toHaveLength(8);
    expect(new Set(labels).size).toBe(8);
    expect(labels).toContain('Springfield, Illinois, United States');
    expect(labels).toContain('Springfield, Missouri, United States');
  });

  it('drops invalid rows and duplicates; south of the equator → south', () => {
    const sydney = {
      id: 2147714,
      name: 'Sydney',
      latitude: -33.86785,
      longitude: 151.20732,
      timezone: 'Australia/Sydney',
      country: 'Australia',
      admin1: 'New South Wales',
    };
    const results = mapGeocodingResponse({
      results: [
        sydney,
        { ...sydney, id: 999, latitude: -33.87 },
        { id: 1, name: '', latitude: 1, longitude: 1 },
        { id: 2, name: 'X' },
        null,
      ],
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      label: 'Sydney, New South Wales, Australia',
      lat: -33.9,
      lon: 151.2,
      hemisphere: 'south',
    });
  });

  it('returns [] for responses without results', () => {
    expect(mapGeocodingResponse({ generationtime_ms: 0.4 })).toEqual([]);
    expect(mapGeocodingResponse(null)).toEqual([]);
  });
});

describe('searchCities', () => {
  it('does not hit the network for empty or 1-character queries', async () => {
    const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>();
    expect(await searchCities('', fetchImpl)).toEqual([]);
    expect(await searchCities('  L ', fetchImpl)).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetches and maps results', async () => {
    const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async () =>
      jsonResponse(rawGeocoding.lisbon),
    );
    const results = await searchCities('Lisbon', fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toBe(buildGeocodingUrl('Lisbon'));
    expect(results[0].label).toBe('Lisbon, Portugal');
  });

  it('rejects on rate-limit bodies (HTTP 200 or 429)', async () => {
    await expect(searchCities('Lisbon', async () => jsonResponse(rateLimitedBody))).rejects.toThrow(
      /Daily API request limit exceeded/,
    );
    await expect(
      searchCities('Lisbon', async () => jsonResponse(rateLimitedBody, 429)),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 429,
    });
  });
});

describe('locationFromCoords', () => {
  it('rounds GPS coordinates and fills defaults', () => {
    const loc = locationFromCoords(38.736946, -9.142685);
    expect(loc).toEqual({
      id: 'gps:38.7,-9.1',
      label: 'Current location',
      lat: 38.7,
      lon: -9.1,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      hemisphere: 'north',
    });
  });

  it('uses given label/timezone and detects the southern hemisphere', () => {
    const loc = locationFromCoords(-37.8136, 144.9631, {
      label: 'Melbourne, Australia',
      timezone: 'Australia/Melbourne',
    });
    expect(loc).toMatchObject({
      label: 'Melbourne, Australia',
      timezone: 'Australia/Melbourne',
      lat: -37.8,
      lon: 145,
      hemisphere: 'south',
    });
  });
});
