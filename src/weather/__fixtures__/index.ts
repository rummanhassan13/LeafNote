/* Test helpers for fixtures. Not a test file (Jest only runs __tests__). */
import { parseForecastResponse, type OpenMeteoForecastResponse } from '../openMeteo';

import rateLimited from './rate-limited.json';
import recordedBerlin from './recorded-forecast-berlin.json';
import recordedLisbon from './recorded-forecast-lisbon.json';
import recordedMumbai from './recorded-forecast-mumbai.json';
import geocodingLisbon from './recorded-geocoding-lisbon.json';
import geocodingSpringfield from './recorded-geocoding-springfield.json';
import syntheticBerlin from './synthetic-berlin-winter.json';
import syntheticMumbai from './synthetic-mumbai-monsoon.json';

/** Real responses recorded 2026-11-30 ~22:50 UTC (see record-fixtures.js). */
export const RECORDED_AT = new Date('2026-11-30T22:50:19Z');

export const rawForecasts = {
  recordedLisbon,
  recordedBerlin,
  recordedMumbai,
  syntheticBerlin,
  syntheticMumbai,
} as const;
export type ForecastFixture = keyof typeof rawForecasts;

export function loadForecast(name: ForecastFixture): OpenMeteoForecastResponse {
  // Deep clone so tests can mutate freely.
  return parseForecastResponse(JSON.parse(JSON.stringify(rawForecasts[name])));
}

export const rawGeocoding = { lisbon: geocodingLisbon, springfield: geocodingSpringfield } as const;
export const rateLimitedBody = rateLimited;
