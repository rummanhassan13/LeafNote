import { computeWeatherFactor } from '../weather';
import { makeDay, makeWeather, placement, TODAY } from '../../__tests__/fixtures';
import { addDaysToDate } from '../../dates';
import type { Setting, WeatherDay } from '../../types';

const et0 = (mm: number) => ({ [-3]: { et0Mm: mm }, [-2]: { et0Mm: mm }, [-1]: { et0Mm: mm } });

describe('computeWeatherFactor', () => {
  it('is neutral without weather', () => {
    expect(computeWeatherFactor(null, placement('outdoor_ground'))).toEqual({
      factor: 1,
      et0Factor: 1,
      avgEt0: null,
      heatSpike: false,
    });
  });

  it('is 1 at the reference ET0 of 3.5 mm', () => {
    const r = computeWeatherFactor(makeWeather(), placement('outdoor_ground'));
    expect(r.factor).toBeCloseTo(1);
    expect(r.avgEt0).toBeCloseTo(3.5);
  });

  const hot: [Setting, number][] = [
    ['outdoor_ground', 0.6], // 0.5^1 → clamped to 0.6
    ['outdoor_pot', 0.6],
    ['balcony', 0.5 ** 0.6],
    ['indoor_window', 0.5 ** 0.2],
    ['indoor', 0.5 ** 0.1],
  ];
  it.each(hot)('hot week (ET0 7) on %s → %d', (setting, expected) => {
    expect(computeWeatherFactor(makeWeather({}, et0(7)), placement(setting)).factor).toBeCloseTo(expected);
  });

  const cool: [Setting, number][] = [
    ['outdoor_ground', 1.5], // 2^1 → clamped to 1.5
    ['outdoor_pot', 1.5],
    ['balcony', 1.5], // 2^0.6 = 1.516 → clamped
    ['indoor_window', 2 ** 0.2],
    ['indoor', 2 ** 0.1],
  ];
  it.each(cool)('cool week (ET0 1.75) on %s → %d', (setting, expected) => {
    expect(computeWeatherFactor(makeWeather({}, et0(1.75)), placement(setting)).factor).toBeCloseTo(expected);
  });

  it('floors ET0 at 0.1 and clamps to 1.5', () => {
    expect(computeWeatherFactor(makeWeather({}, et0(0)), placement('indoor')).factor).toBeCloseTo(
      Math.min(1.5, 35 ** 0.1),
    );
    expect(computeWeatherFactor(makeWeather({}, et0(0)), placement('outdoor_pot')).factor).toBe(1.5);
  });

  it('averages the 3 days before today only', () => {
    const w = makeWeather(
      {},
      { [-3]: { et0Mm: 3 }, [-2]: { et0Mm: 4 }, [-1]: { et0Mm: 5 }, 0: { et0Mm: 100 } },
    );
    w.daily.unshift(makeDay(addDaysToDate(TODAY, -4), { et0Mm: 100 }));
    expect(computeWeatherFactor(w, placement('outdoor_ground')).avgEt0).toBeCloseTo(4);
  });

  it('falls back to fewer past days, then today, then neutral', () => {
    const w = makeWeather({}, { [-1]: { et0Mm: 7 }, 0: { et0Mm: 2 } });
    const onePast = { ...w, daily: w.daily.filter((d) => d.date >= addDaysToDate(TODAY, -1)) };
    expect(computeWeatherFactor(onePast, placement('outdoor_ground')).avgEt0).toBe(7);
    const noPast = { ...w, daily: w.daily.filter((d) => d.date >= TODAY) };
    expect(computeWeatherFactor(noPast, placement('outdoor_ground')).avgEt0).toBe(2);
    const empty = { ...w, daily: [] };
    const r = computeWeatherFactor(empty, placement('outdoor_ground'));
    expect(r.avgEt0).toBe(3.5);
    expect(r.factor).toBe(1);
  });

  describe('heat spike', () => {
    it.each([0, 1, 2])('applies ×0.85 for 35 °C on day +%d outdoors', (offset) => {
      const r = computeWeatherFactor(makeWeather({}, { [offset]: { tempMaxC: 35 } }), placement('balcony'));
      expect(r.heatSpike).toBe(true);
      expect(r.factor).toBeCloseTo(0.85);
      expect(r.et0Factor).toBeCloseTo(1);
    });

    it('ignores day +3, past days and 34.9 °C', () => {
      for (const days of [
        { 3: { tempMaxC: 40 } },
        { [-1]: { tempMaxC: 40 } },
        { 0: { tempMaxC: 34.9 } },
      ] as Record<number, Partial<WeatherDay>>[]) {
        expect(computeWeatherFactor(makeWeather({}, days), placement('outdoor_ground')).heatSpike).toBe(
          false,
        );
      }
    });

    it.each(['outdoor_ground', 'outdoor_pot', 'balcony'] as Setting[])('applies on %s', (setting) => {
      expect(
        computeWeatherFactor(makeWeather({}, { 1: { tempMaxC: 38 } }), placement(setting)).heatSpike,
      ).toBe(true);
    });

    it.each(['indoor', 'indoor_window'] as Setting[])('never applies on %s', (setting) => {
      const r = computeWeatherFactor(makeWeather({}, { 1: { tempMaxC: 38 } }), placement(setting));
      expect(r.heatSpike).toBe(false);
      expect(r.factor).toBeCloseTo(1);
    });

    it('stacks with the clamped ET0 factor (can go below 0.6)', () => {
      const w = makeWeather({}, { ...et0(7), 1: { tempMaxC: 38 } });
      expect(computeWeatherFactor(w, placement('outdoor_pot')).factor).toBeCloseTo(0.51);
    });
  });
});
