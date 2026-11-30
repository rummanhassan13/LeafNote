import {
  addDays,
  addDaysToDate,
  diffLocalDays,
  isISODate,
  localDate,
  monthOf,
  onDay,
  relativeDay,
  shortDate,
  weekdayName,
} from '../dates';

describe('localDate', () => {
  it('formats the calendar date in the given timezone', () => {
    const at = new Date('2026-07-15T23:30:00Z');
    expect(localDate(at, 'UTC')).toBe('2026-07-15');
    expect(localDate(at, 'Europe/Lisbon')).toBe('2026-07-16');
    expect(localDate(at, 'America/Los_Angeles')).toBe('2026-07-15');
    expect(localDate(new Date('2026-07-15T02:00:00Z'), 'America/Los_Angeles')).toBe('2026-07-14');
  });

  it('handles positive offsets across a year boundary', () => {
    expect(localDate(new Date('2026-12-31T20:00:00Z'), 'Pacific/Auckland')).toBe('2027-01-01');
  });

  it('falls back to UTC for an invalid timezone (and caches it)', () => {
    const at = new Date('2026-07-15T23:30:00Z');
    expect(localDate(at, 'Not/AZone')).toBe('2026-07-15');
    expect(localDate(at, 'Not/AZone')).toBe('2026-07-15');
  });
});

describe('date arithmetic', () => {
  it('addDays adds whole and fractional days to a timestamp', () => {
    expect(addDays('2026-07-15T08:00:00.000Z', 2)).toBe('2026-07-17T08:00:00.000Z');
    expect(addDays('2026-07-15T08:00:00.000Z', -1)).toBe('2026-07-14T08:00:00.000Z');
    expect(addDays('2026-07-15T08:00:00.000Z', 0.5)).toBe('2026-07-15T20:00:00.000Z');
  });

  it('addDaysToDate crosses month and year boundaries', () => {
    expect(addDaysToDate('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysToDate('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDaysToDate('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('diffLocalDays counts calendar days, not 24h periods', () => {
    expect(diffLocalDays('2026-07-15', '2026-07-18', 'UTC')).toBe(3);
    expect(diffLocalDays('2026-07-18', '2026-07-15', 'UTC')).toBe(-3);
    expect(diffLocalDays('2026-07-15T23:00:00Z', '2026-07-16T01:00:00Z', 'UTC')).toBe(1);
    expect(diffLocalDays(new Date('2026-07-15T23:00:00Z'), '2026-07-16T22:00:00Z', 'Europe/Lisbon')).toBe(0);
    expect(diffLocalDays('2026-03-28', '2026-03-30T12:00:00Z', 'Europe/Lisbon')).toBe(2);
  });

  it('isISODate and monthOf', () => {
    expect(isISODate('2026-07-15')).toBe(true);
    expect(isISODate('2026-07-15T00:00:00Z')).toBe(false);
    expect(monthOf('2026-07-15')).toBe(7);
  });
});

describe('day labels', () => {
  const today = '2026-07-15'; // Wednesday
  it('weekdayName and shortDate', () => {
    expect(weekdayName(today)).toBe('Wednesday');
    expect(weekdayName('2026-07-19')).toBe('Sunday');
    expect(shortDate('2026-11-02')).toBe('Nov 2');
  });

  it('relativeDay', () => {
    expect(relativeDay(today, today)).toBe('today');
    expect(relativeDay('2026-07-16', today)).toBe('tomorrow');
    expect(relativeDay('2026-07-14', today)).toBe('yesterday');
    expect(relativeDay('2026-07-17', today)).toBe('Friday');
    expect(relativeDay('2026-07-09', today)).toBe('Thursday');
    expect(relativeDay('2026-07-30', today)).toBe('Jul 30');
  });

  it('onDay adds "on" only to named days', () => {
    expect(onDay(today, today)).toBe('today');
    expect(onDay('2026-07-16', today)).toBe('tomorrow');
    expect(onDay('2026-07-14', today)).toBe('yesterday');
    expect(onDay('2026-07-17', today)).toBe('on Friday');
    expect(onDay('2026-08-17', today)).toBe('on Aug 17');
  });
});
