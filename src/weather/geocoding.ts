/**
 * City search via the Open-Meteo geocoding API and GPS → `Location`.
 */
import type { Location } from '@/core/types';

import { hemisphereFor, roundCoord } from './geo';
import { DEFAULT_TIMEOUT_MS, fetchJson, WeatherFetchError, type FetchLike } from './openMeteo';

export { roundCoord } from './geo';

export const GEOCODING_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
export const MIN_QUERY_LENGTH = 2;

/** One entry of `results[]` in the geocoding response. */
export interface OpenMeteoGeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  feature_code?: string;
  country_code?: string;
  timezone?: string;
  population?: number;
  country?: string;
  admin1?: string;
  admin2?: string;
}

export interface OpenMeteoGeocodingResponse {
  results?: OpenMeteoGeocodingResult[];
  generationtime_ms?: number;
}

export function buildGeocodingUrl(query: string): string {
  return `${GEOCODING_ENDPOINT}?name=${encodeURIComponent(query.trim())}&count=8&language=en&format=json`;
}

const norm = (s: string) => s.trim().toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "City, Admin1, Country", dropping parts that repeat ("Lisbon, Lisbon, Portugal" → "Lisbon, Portugal"). */
export function formatCityLabel(name: string, admin1?: string, country?: string): string {
  const parts = [name.trim()];
  const n = norm(name);
  if (admin1 && admin1.trim()) {
    const a = norm(admin1);
    // "Lisbon"/"Lisbon", "Berlin"/"State of Berlin" are redundant; "Kansas City"/"Kansas" is not.
    const containsName = new RegExp(`(^|\\s)${escapeRe(n)}(\\s|$)`).test(a);
    const redundant = containsName || (country !== undefined && a === norm(country));
    if (!redundant) parts.push(admin1.trim());
  }
  if (country && country.trim() && norm(country) !== n) parts.push(country.trim());
  return parts.join(', ');
}

function defaultTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function toLocation(r: unknown): Location | null {
  if (typeof r !== 'object' || r === null) return null;
  const o = r as Partial<Record<keyof OpenMeteoGeocodingResult, unknown>>;
  if (typeof o.name !== 'string' || !o.name.trim()) return null;
  if (typeof o.latitude !== 'number' || typeof o.longitude !== 'number') return null;
  if (!Number.isFinite(o.latitude) || !Number.isFinite(o.longitude)) return null;
  const country = typeof o.country === 'string' && o.country ? o.country : undefined;
  const admin1 = typeof o.admin1 === 'string' ? o.admin1 : undefined;
  const lat = roundCoord(o.latitude);
  const lon = roundCoord(o.longitude);
  const location: Location = {
    id: typeof o.id === 'number' || typeof o.id === 'string' ? `geo:${o.id}` : `geo:${lat},${lon}`,
    label: formatCityLabel(o.name, admin1, country),
    lat,
    lon,
    timezone: typeof o.timezone === 'string' && o.timezone ? o.timezone : defaultTimezone(),
    hemisphere: hemisphereFor(lat),
  };
  if (country) location.country = country;
  return location;
}

/** Map a raw geocoding response; drops invalid rows and duplicates (same label + rounded coords). */
export function mapGeocodingResponse(json: unknown): Location[] {
  if (typeof json !== 'object' || json === null) return [];
  const results = (json as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const seen = new Set<string>();
  const out: Location[] = [];
  for (const r of results) {
    const loc = toLocation(r);
    if (!loc) continue;
    const key = `${loc.label}|${loc.lat},${loc.lon}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(loc);
  }
  return out;
}

/**
 * Search cities by name. Queries shorter than 2 characters resolve to `[]`
 * without a request. Rejects with `WeatherFetchError` on network/HTTP/API errors.
 */
export async function searchCities(
  query: string,
  fetchImpl: FetchLike,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Location[]> {
  if (typeof query !== 'string' || query.trim().length < MIN_QUERY_LENGTH) return [];
  const json = await fetchJson(buildGeocodingUrl(query), fetchImpl, signal, timeoutMs);
  // Rate limiting can arrive as HTTP 200 with `{ error: true, reason }`.
  if (typeof json === 'object' && json !== null && (json as { error?: unknown }).error === true) {
    const reason = (json as { reason?: unknown }).reason;
    throw new WeatherFetchError(
      'invalid',
      `Open-Meteo error: ${typeof reason === 'string' ? reason : 'unknown'}`,
    );
  }
  return mapGeocodingResponse(json);
}

/** Build a rounded `Location` from a one-time GPS fix (exact coordinates are discarded). */
export function locationFromCoords(
  lat: number,
  lon: number,
  opts: { label?: string; timezone?: string; country?: string } = {},
): Location {
  const rLat = roundCoord(lat);
  const rLon = roundCoord(lon);
  const location: Location = {
    id: `gps:${rLat.toFixed(1)},${rLon.toFixed(1)}`,
    label: opts.label?.trim() || 'Current location',
    lat: rLat,
    lon: rLon,
    timezone: opts.timezone || defaultTimezone(),
    hemisphere: hemisphereFor(rLat),
  };
  if (opts.country) location.country = opts.country;
  return location;
}
