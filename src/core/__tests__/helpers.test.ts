import { EXPOSURE, isOutdoorish, isRainExposed, settingPhrase } from '../placement';
import { fallbackProfileValues, latestProfiles } from '../profile';
import type { Setting } from '../types';
import { capitalize, clamp, joinNames, numberWord, pluralDays, sortByAt } from '../util';
import { makeProfile } from './fixtures';

describe('util', () => {
  it('clamp', () => {
    expect(clamp(5, 1, 3)).toBe(3);
    expect(clamp(-1, 1, 3)).toBe(1);
    expect(clamp(2, 1, 3)).toBe(2);
  });
  it('pluralDays / capitalize / numberWord', () => {
    expect(pluralDays(1)).toBe('1 day');
    expect(pluralDays(2)).toBe('2 days');
    expect(capitalize('hello')).toBe('Hello');
    expect(capitalize('')).toBe('');
    expect(numberWord(2)).toBe('two');
    expect(numberWord(11)).toBe('11');
  });
  it('joinNames', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Basil'])).toBe('Basil');
    expect(joinNames(['Basil', 'Mint'])).toBe('Basil and Mint');
    expect(joinNames(['Basil', 'Mint', 'Fern'])).toBe('Basil, Mint and Fern');
    expect(joinNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 others');
  });
  it('sortByAt sorts a copy chronologically', () => {
    const items = [{ at: '2026-07-02T00:00:00Z' }, { at: '2026-07-01T00:00:00Z' }];
    const sorted = sortByAt(items);
    expect(sorted.map((i) => i.at)).toEqual(['2026-07-01T00:00:00Z', '2026-07-02T00:00:00Z']);
    expect(items[0].at).toBe('2026-07-02T00:00:00Z');
  });
});

describe('placement', () => {
  const settings: Setting[] = ['indoor', 'indoor_window', 'balcony', 'outdoor_ground', 'outdoor_pot'];
  it('classifies settings', () => {
    expect(settings.filter(isOutdoorish)).toEqual(['balcony', 'outdoor_ground', 'outdoor_pot']);
    expect(settings.filter(isRainExposed)).toEqual(['outdoor_ground', 'outdoor_pot']);
    expect(EXPOSURE).toEqual({
      outdoor_ground: 1,
      outdoor_pot: 1,
      balcony: 0.6,
      indoor_window: 0.2,
      indoor: 0.1,
    });
  });
  it('settingPhrase', () => {
    expect(settings.map(settingPhrase)).toEqual([
      'indoors',
      'by the window',
      'on the balcony',
      'in the garden',
      'outside',
    ]);
  });
});

describe('profile helpers', () => {
  it('fallback values', () => {
    const f = fallbackProfileValues();
    expect(f.baseWaterIntervalDays).toEqual({ spring: 7, summer: 5, autumn: 9, winter: 14 });
    expect([f.humidityNeed, f.droughtTolerance, f.rotRisk]).toEqual(['medium', 'medium', 'medium']);
  });
  it('latestProfiles keeps the highest version per plant', () => {
    const out = latestProfiles([
      makeProfile({ id: 'a2', version: 2 }),
      makeProfile({ id: 'a1', version: 1 }),
      makeProfile({ id: 'a3', version: 3 }),
      makeProfile({ id: 'b1', plantId: 'p2', version: 1 }),
    ]);
    expect(out.p1.id).toBe('a3');
    expect(out.p2.id).toBe('b1');
  });
});
