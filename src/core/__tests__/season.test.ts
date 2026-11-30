import { getSeason, seasonLabel } from '../season';
import type { Season } from '../types';

const at = (iso: string) => new Date(iso);

describe('getSeason', () => {
  const north: [string, Season][] = [
    ['2026-01-15', 'winter'],
    ['2026-02-28', 'winter'],
    ['2026-03-01', 'spring'],
    ['2026-04-15', 'spring'],
    ['2026-05-31', 'spring'],
    ['2026-06-01', 'summer'],
    ['2026-07-15', 'summer'],
    ['2026-08-31', 'summer'],
    ['2026-09-01', 'autumn'],
    ['2026-10-15', 'autumn'],
    ['2026-11-30', 'autumn'],
    ['2026-12-01', 'winter'],
  ];
  const flip: Record<Season, Season> = {
    spring: 'autumn',
    summer: 'winter',
    autumn: 'spring',
    winter: 'summer',
  };

  it.each(north)('north %s → %s', (date, season) => {
    expect(getSeason(45, 'north', at(`${date}T12:00:00Z`))).toBe(season);
  });

  it.each(north)('south %s → opposite of north (%s)', (date, season) => {
    expect(getSeason(-35, 'south', at(`${date}T12:00:00Z`))).toBe(flip[season]);
  });

  it('is always summer in the tropics (|lat| < 23)', () => {
    for (const [date] of north) {
      expect(getSeason(10, 'north', at(`${date}T12:00:00Z`))).toBe('summer');
      expect(getSeason(-22.9, 'south', at(`${date}T12:00:00Z`))).toBe('summer');
    }
    expect(getSeason(23, 'north', at('2026-01-15T12:00:00Z'))).toBe('winter');
  });

  it('uses the local month at a boundary when a timezone is given', () => {
    const lastNightOfFeb = at('2026-02-28T23:30:00Z');
    expect(getSeason(45, 'north', lastNightOfFeb)).toBe('winter');
    expect(getSeason(45, 'north', lastNightOfFeb, 'Europe/Berlin')).toBe('spring');
    expect(getSeason(-35, 'south', at('2026-08-31T22:00:00Z'), 'Australia/Sydney')).toBe('spring');
  });

  it('seasonLabel capitalises', () => {
    expect(seasonLabel('autumn')).toBe('Autumn');
  });
});
