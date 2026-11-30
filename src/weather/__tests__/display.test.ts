import type { Location, WeatherSnapshot } from '@/core/types';

import { loadForecast, RECORDED_AT } from '../__fixtures__';
import {
  dayLabel,
  describeDay,
  forecastStrip,
  formatTemp,
  summarizeWeather,
  weatherCodeInfo,
} from '../display';
import { mapForecast } from '../mapper';
import { buildScenarioSnapshot } from '../scenarios';

// Auckland is UTC+13 in December: 2026-11-30T12:00Z is Tue 2026-12-01 01:00 there.
const auckland: Location = {
  id: 'x',
  label: 'Auckland, New Zealand',
  lat: -36.85,
  lon: 174.76,
  timezone: 'Pacific/Auckland',
  hemisphere: 'south',
};
const NOW = new Date('2026-11-30T12:00:00Z');
const scenario = (s: Parameters<typeof buildScenarioSnapshot>[0]) => buildScenarioSnapshot(s, auckland, NOW);

describe('weatherCodeInfo', () => {
  it.each([
    [0, 'Clear sky', 'sun'],
    [1, 'Mainly clear', 'sun'],
    [2, 'Partly cloudy', 'partly'],
    [3, 'Overcast', 'cloud'],
    [45, 'Fog', 'fog'],
    [53, 'Drizzle', 'drizzle'],
    [63, 'Rain', 'rain'],
    [81, 'Showers', 'rain'],
    [75, 'Heavy snow', 'snow'],
    [95, 'Thunderstorm', 'storm'],
    [99, 'Thunderstorm with heavy hail', 'storm'],
  ])('%i → %s (%s)', (code, label, icon) => {
    expect(weatherCodeInfo(code)).toEqual({ label, icon });
  });

  it('falls back for unknown codes', () => {
    expect(weatherCodeInfo(42)).toEqual({ label: 'Unknown', icon: 'cloud' });
    expect(weatherCodeInfo(undefined).icon).toBe('cloud');
    expect(weatherCodeInfo(null).icon).toBe('cloud');
  });
});

describe('formatTemp', () => {
  it('converts and rounds', () => {
    expect(formatTemp(31.4, 'C')).toBe('31°');
    expect(formatTemp(0, 'F')).toBe('32°');
    expect(formatTemp(-0.4, 'C')).toBe('0°');
    expect(formatTemp(39.2, 'F')).toBe('103°');
  });
});

describe('summarizeWeather', () => {
  it.each([
    ['heatwave', 'C', '39°/25°, dry, UV 10'],
    ['heatwave', 'F', '103°/77°, dry, UV 10'],
    ['storm', 'C', '17°/12°, heavy rain 26 mm, gusts 76 km/h'],
    ['normal', 'C', '22°/13°, partly cloudy, UV 5'],
    ['cold_snap', 'C', '5°/-2°, clear sky'],
    ['cold_snap', 'F', '41°/28°, clear sky'],
    ['dry_air', 'C', '27°/14°, dry, UV 6'],
  ] as const)('%s in °%s → %s', (name, units, expected) => {
    expect(summarizeWeather(scenario(name), units)).toBe(expected);
  });

  it('summarises a real recording', () => {
    const snap = mapForecast(loadForecast('recordedLisbon'), RECORDED_AT);
    expect(summarizeWeather(snap, 'C')).toBe('16°/11°, humid, UV 3');
  });

  it('degrades when today is missing', () => {
    const s: WeatherSnapshot = { ...scenario('normal'), daily: [] };
    expect(summarizeWeather(s, 'C')).toBe('20° now');
    expect(summarizeWeather({ ...s, current: null }, 'C')).toBe('Forecast unavailable');
  });
});

describe('forecastStrip', () => {
  it('starts today with location-timezone weekday labels', () => {
    const strip = forecastStrip(scenario('storm'));
    expect(strip.map((d) => [d.date, d.label])).toEqual([
      ['2026-12-01', 'Today'],
      ['2026-12-02', 'Wed'],
      ['2026-12-03', 'Thu'],
    ]);
    expect(strip[0]).toEqual({
      date: '2026-12-01',
      label: 'Today',
      maxC: 16.8,
      minC: 11.8,
      precipProbPct: 95,
      precipMm: 26.4,
      icon: 'storm',
    });
  });

  it('respects N and caps at the end of the forecast', () => {
    expect(forecastStrip(scenario('normal'), 5)).toHaveLength(5);
    expect(forecastStrip(scenario('normal'), 30)).toHaveLength(7);
    expect(forecastStrip(scenario('normal'), 0)).toEqual([]);
  });

  it('uses the response-local today for real data (Mumbai is on Dec 1)', () => {
    const strip = forecastStrip(mapForecast(loadForecast('recordedMumbai'), RECORDED_AT), 3);
    expect(strip.map((d) => d.label)).toEqual(['Today', 'Wed', 'Thu']);
    expect(strip[0].date).toBe('2026-12-01');
  });

  it('infers an icon when the weather code is missing', () => {
    const s = scenario('normal');
    const days = s.daily.map(({ weatherCode: _ignored, ...d }) => ({ ...d, precipMm: 3 }));
    expect(forecastStrip({ ...s, daily: days }, 1)[0].icon).toBe('rain');
  });
});

describe('dayLabel / describeDay', () => {
  it('labels relative to today', () => {
    expect(dayLabel('2026-12-01', '2026-12-01')).toBe('Today');
    expect(dayLabel('2026-12-02', '2026-12-01')).toBe('Wed');
    expect(dayLabel('2026-12-02', '2026-12-01', { tomorrow: true })).toBe('Tomorrow');
    expect(dayLabel('2026-11-30', '2026-12-01', { tomorrow: true })).toBe('Yesterday');
    expect(dayLabel('2027-01-01', '2026-12-31')).toBe('Fri');
  });

  it('describes a day', () => {
    const s = scenario('storm');
    const today = s.daily[3];
    expect(describeDay(today, s.today, 'C')).toBe('Today · 17°/12° · Thunderstorm · 26 mm rain');
    expect(describeDay(s.daily[4], s.today, 'F')).toBe('Tomorrow · 63°/53° · Rain · 7.8 mm rain');
    expect(describeDay(scenario('heatwave').daily[5], s.today, 'C')).toBe('Thu · 38°/25° · Clear sky');
  });
});
