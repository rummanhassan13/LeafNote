import type { Hemisphere } from '@/core/types';

/** Round a coordinate to 1 decimal (~11 km) — we never keep exact positions. */
export function roundCoord(n: number): number {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

export function hemisphereFor(lat: number): Hemisphere {
  return lat < 0 ? 'south' : 'north';
}

/** Cache / snapshot key, e.g. "38.7,-9.1" (always 1 decimal). */
export function locationKeyFor(lat: number, lon: number): string {
  return `${roundCoord(lat).toFixed(1)},${roundCoord(lon).toFixed(1)}`;
}
