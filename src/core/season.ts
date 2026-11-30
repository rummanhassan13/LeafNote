import { localDate, monthOf } from './dates';
import type { Hemisphere, Season } from './types';

const NORTH_BY_MONTH: Season[] = [
  'winter', // Jan
  'winter', // Feb
  'spring', // Mar
  'spring', // Apr
  'spring', // May
  'summer', // Jun
  'summer', // Jul
  'summer', // Aug
  'autumn', // Sep
  'autumn', // Oct
  'autumn', // Nov
  'winter', // Dec
];

const OPPOSITE: Record<Season, Season> = {
  spring: 'autumn',
  summer: 'winter',
  autumn: 'spring',
  winter: 'summer',
};

/** Latitude band treated as tropical (always `summer` pace). */
export const TROPICS_LAT = 23;

/**
 * Meteorological season for a date. North: Mar–May spring, Jun–Aug summer,
 * Sep–Nov autumn, Dec–Feb winter; south is shifted six months.
 * Within |lat| < 23 the plant grows all year, so it is always `summer`.
 */
export function getSeason(lat: number, hemisphere: Hemisphere, at: Date, timezone = 'UTC'): Season {
  if (Math.abs(lat) < TROPICS_LAT) return 'summer';
  const north = NORTH_BY_MONTH[monthOf(localDate(at, timezone)) - 1];
  return hemisphere === 'north' ? north : OPPOSITE[north];
}

/** "Summer" */
export function seasonLabel(season: Season): string {
  return season.charAt(0).toUpperCase() + season.slice(1);
}
