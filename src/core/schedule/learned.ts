import type { CareEvent, SoilReading } from '../types';
import { clamp, sortByAt } from '../util';

export const SOIL_MULTIPLIER: Record<SoilReading, number> = {
  bone_dry: 0.8,
  dry: 0.92,
  slightly_damp: 1.0,
  still_wet: 1.15,
};

export const LEARNED_MIN = 0.5;
export const LEARNED_MAX = 2.0;

/**
 * Folds soil readings (chronological) into an interval multiplier, starting at 1.0
 * and clamping to [0.5, 2.0] after each step. Pass a single plant's events.
 */
export function computeLearnedFactor(events: CareEvent[]): number {
  let factor = 1;
  for (const e of sortByAt(events)) {
    if (e.soilReading == null) continue;
    factor = clamp(factor * SOIL_MULTIPLIER[e.soilReading], LEARNED_MIN, LEARNED_MAX);
  }
  return factor;
}
