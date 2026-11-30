import type { TemperatureUnit } from './types';

export function cToF(c: number): number {
  return (c * 9) / 5 + 32;
}

/** Rounded temperature in the display unit, no unit letter: "31°". */
export function formatTemp(c: number, unit: TemperatureUnit = 'C'): string {
  const value = Math.round(unit === 'F' ? cToF(c) : c);
  return `${value === 0 ? 0 : value}°`;
}

/** "31°/22°" */
export function formatTempRange(maxC: number, minC: number, unit: TemperatureUnit = 'C'): string {
  return `${formatTemp(maxC, unit)}/${formatTemp(minC, unit)}`;
}

function roundSmart(n: number): number {
  return Math.abs(n) < 10 ? Math.round(n * 10) / 10 : Math.round(n);
}

/** Rain amount: "8 mm", "2.5 mm", "12 mm". */
export function formatMm(mm: number): string {
  return `${roundSmart(mm)} mm`;
}

export function kmhToMph(kmh: number): number {
  return kmh / 1.609344;
}

/** Wind speed: "50 km/h" (metric) or "31 mph" when the user prefers °F. */
export function formatKmh(kmh: number, unit: TemperatureUnit = 'C'): string {
  return unit === 'F' ? `${Math.round(kmhToMph(kmh))} mph` : `${Math.round(kmh)} km/h`;
}

/** "45%" */
export function formatPct(pct: number): string {
  return `${Math.round(pct)}%`;
}
