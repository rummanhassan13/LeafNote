import { computeLearnedFactor, SOIL_MULTIPLIER } from '../learned';
import { makeEvent } from '../../__tests__/fixtures';
import type { SoilReading } from '../../types';

const reading = (soilReading: SoilReading, day: number, type: 'checked' | 'watered' = 'checked') =>
  makeEvent({ type, soilReading, at: `2026-07-${String(day).padStart(2, '0')}T08:00:00.000Z` });

describe('computeLearnedFactor', () => {
  it('starts at 1 with no readings', () => {
    expect(computeLearnedFactor([])).toBe(1);
    expect(computeLearnedFactor([makeEvent()])).toBe(1);
  });

  it.each(Object.entries(SOIL_MULTIPLIER) as [SoilReading, number][])('%s multiplies by %d', (r, m) => {
    expect(computeLearnedFactor([reading(r, 1)])).toBeCloseTo(m);
  });

  it('counts readings on watered events too', () => {
    expect(computeLearnedFactor([reading('dry', 1, 'watered')])).toBeCloseTo(0.92);
  });

  it('clamps at 0.5 after each step', () => {
    const three = [1, 2, 3].map((d) => reading('bone_dry', d));
    expect(computeLearnedFactor(three)).toBeCloseTo(0.512);
    const four = [1, 2, 3, 4].map((d) => reading('bone_dry', d));
    expect(computeLearnedFactor(four)).toBe(0.5);
    // clamped before the next multiply: 0.5 × 1.15, not 0.4096 × 1.15
    expect(computeLearnedFactor([...four, reading('still_wet', 5)])).toBeCloseTo(0.575);
  });

  it('clamps at 2.0 after each step', () => {
    const five = [1, 2, 3, 4, 5].map((d) => reading('still_wet', d));
    expect(computeLearnedFactor(five)).toBe(2);
    expect(computeLearnedFactor([...five, reading('bone_dry', 6)])).toBeCloseTo(1.6);
  });

  it('folds in chronological order regardless of input order', () => {
    const events = [reading('bone_dry', 5), ...[1, 2, 3, 4].map((d) => reading('still_wet', d))];
    const sorted = [...[1, 2, 3, 4].map((d) => reading('still_wet', d)), reading('bone_dry', 5)];
    expect(computeLearnedFactor(events)).toBeCloseTo(computeLearnedFactor(sorted));
    expect(computeLearnedFactor(events)).toBeCloseTo(1.15 ** 4 * 0.8);
  });
});
