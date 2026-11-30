import { loadForecast, RECORDED_AT } from '../__fixtures__';
import { carryForward, hourlyWindows, mapForecast } from '../mapper';
import type { OpenMeteoForecastResponse } from '../openMeteo';

const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (xs: (number | null)[]) => round1(xs.reduce<number>((s, x) => s + (x ?? 0), 0));

describe('mapForecast with real recordings (2026-11-30)', () => {
  it('maps Lisbon: today index, rows, current, source', () => {
    const snap = mapForecast(loadForecast('recordedLisbon'), RECORDED_AT);
    expect(snap.today).toBe('2026-11-30');
    expect(snap.daily).toHaveLength(10);
    expect(snap.daily.findIndex((d) => d.date === snap.today)).toBe(3);
    expect(snap.source).toBe('open-meteo');
    expect(snap.scenario).toBe('live');
    expect(snap.timezone).toBe('Europe/Lisbon');
    expect(snap.fetchedAt).toBe(RECORDED_AT.toISOString());
    expect(snap.current).toEqual({ tempC: 11.9, humidityPct: 93, weatherCode: 2 });
    expect(snap.daily[3]).toEqual({
      date: '2026-11-30',
      tempMaxC: 15.8,
      tempMinC: 10.6,
      precipMm: 0,
      precipProbPct: 0,
      windGustMaxKmh: 15.8,
      uvIndexMax: 3,
      et0Mm: 1.14,
      humidityMeanPct: 83,
      weatherCode: 3,
    });
    expect(snap.rainLast24hMm).toBe(0);
  });

  it('derives locationKey from the response grid unless the requested key is given', () => {
    const json = loadForecast('recordedLisbon');
    // Open-Meteo snapped the 38.7,-9.1 request to 38.649647,-9.046072.
    expect(mapForecast(json, RECORDED_AT).locationKey).toBe('38.6,-9.0');
    expect(mapForecast(json, RECORDED_AT, 'live', '38.7,-9.1').locationKey).toBe('38.7,-9.1');
  });

  it('uses utc_offset_seconds for today (Mumbai is already on Dec 1)', () => {
    const snap = mapForecast(loadForecast('recordedMumbai'), RECORDED_AT);
    expect(snap.today).toBe('2026-12-01');
    expect(snap.daily[3].date).toBe('2026-12-01');
  });

  it('computes hourly windows in local time (Berlin, 23:50 local)', () => {
    const json = loadForecast('recordedBerlin');
    const snap = mapForecast(json, RECORDED_AT);
    expect(snap.today).toBe('2026-11-30');
    // nowHour = 2026-11-30T23:00 local = index 3*24+23 = 95
    expect(json.hourly.time[95]).toBe('2026-11-30T23:00');
    expect(snap.rainLast24hMm).toBe(sum(json.hourly.precipitation.slice(72, 96)));
    expect(snap.rainNext12h.mm).toBe(sum(json.hourly.precipitation.slice(96, 108)));
    expect(snap.rainNext12h.probabilityPct).toBe(
      Math.max(...json.hourly.precipitation_probability.slice(96, 108).map((x) => x ?? 0)),
    );
  });
});

describe('mapForecast with hand-authored edge cases', () => {
  const now = new Date('2026-01-20T07:10:00Z'); // 08:10 in Berlin (UTC+1)

  it('sums the last 24 h and next 12 h windows', () => {
    const json = loadForecast('syntheticBerlin');
    const snap = mapForecast(json, now);
    expect(snap.today).toBe('2026-01-20');
    expect(json.hourly.time[80]).toBe('2026-01-20T08:00');
    const last24 = sum(json.hourly.precipitation.slice(57, 81));
    const next12 = sum(json.hourly.precipitation.slice(81, 93));
    expect(last24).toBeGreaterThan(4); // yesterday evening + early this morning
    expect(next12).toBeGreaterThan(1); // this afternoon's rain
    expect(snap.rainLast24hMm).toBe(last24);
    expect(snap.rainNext12h.mm).toBe(next12);
    expect(snap.rainNext12h.probabilityPct).toBe(
      Math.max(...json.hourly.precipitation_probability.slice(81, 93).map((x) => x ?? 0)),
    );
    expect(snap.rainNext12h.probabilityPct).toBeGreaterThan(50);
  });

  it('carries null daily values and keeps weather codes', () => {
    const snap = mapForecast(loadForecast('syntheticBerlin'), now);
    expect(snap.daily[0].uvIndexMax).toBe(0.6); // leading null → first known value
    expect(snap.daily[9].humidityMeanPct).toBe(79); // trailing null → previous day
    expect(snap.daily[1].weatherCode).toBe(71);
  });

  it('handles heavy monsoon rain across the window boundary', () => {
    const snap = mapForecast(loadForecast('syntheticMumbai'), new Date('2026-07-08T04:00:00Z'));
    expect(snap.today).toBe('2026-07-08');
    expect(snap.rainLast24hMm).toBeGreaterThan(50);
    expect(snap.rainNext12h.mm).toBeGreaterThan(30);
    expect(snap.rainNext12h.probabilityPct).toBeGreaterThanOrEqual(85);
    expect(snap.daily[3].precipMm).toBe(84.6);
  });

  it('maps nulls to 0 / carried values and tolerates missing parts', () => {
    const json: OpenMeteoForecastResponse = {
      latitude: -33.875,
      longitude: 151.25,
      generationtime_ms: 0.1,
      utc_offset_seconds: 39600,
      timezone: 'Australia/Sydney',
      timezone_abbreviation: 'GMT+11',
      elevation: 20,
      current: {
        time: '2026-12-01T10:00',
        interval: 900,
        temperature_2m: null,
        relative_humidity_2m: 50,
        weather_code: 1,
      },
      hourly: {
        time: ['2026-12-01T09:00', '2026-12-01T10:00', '2026-12-01T11:00'],
        precipitation: [null, 1.5, null],
        precipitation_probability: [null, null, 40],
      },
      daily: {
        time: ['2026-11-30', '2026-12-01', 'garbage'],
        weather_code: [null, 3, 3],
        temperature_2m_max: [null, 24, null],
        temperature_2m_min: [15, null, 16],
        precipitation_sum: [null, 2, 0],
        precipitation_probability_max: [null, null, 0],
        wind_gusts_10m_max: [null, null, null],
        uv_index_max: [7, null, 8],
        et0_fao_evapotranspiration: [null, null, null],
        relative_humidity_2m_mean: [null, null, null],
      },
    };
    const snap = mapForecast(json, new Date('2026-11-30T23:30:00Z')); // 10:30 Sydney
    expect(snap.today).toBe('2026-12-01');
    expect(snap.locationKey).toBe('-33.9,151.3');
    expect(snap.daily).toHaveLength(2);
    expect(snap.daily[0]).toMatchObject({
      tempMaxC: 24,
      tempMinC: 15,
      precipMm: 0,
      precipProbPct: 0,
      uvIndexMax: 7,
    });
    expect(snap.daily[0].weatherCode).toBeUndefined();
    expect(snap.daily[1]).toMatchObject({ tempMaxC: 24, tempMinC: 15, precipMm: 2, uvIndexMax: 7 });
    expect(snap.daily[1]).toMatchObject({ windGustMaxKmh: 0, et0Mm: 3, humidityMeanPct: 60 });
    expect(snap.current).toBeNull();
    expect(snap.rainLast24hMm).toBe(1.5);
    expect(snap.rainNext12h).toEqual({ mm: 0, probabilityPct: 40 });
  });
});

describe('helpers', () => {
  it('carryForward', () => {
    expect(carryForward([null, 2, null, 5, null], 9)).toEqual([2, 2, 2, 5, 5]);
    expect(carryForward([null, null], 9)).toEqual([9, 9]);
  });

  it('hourlyWindows ignores unparseable times', () => {
    const json = loadForecast('syntheticBerlin');
    json.hourly.time = json.hourly.time.map(() => 'nope');
    expect(hourlyWindows(json, new Date('2026-01-20T07:10:00Z'))).toEqual({
      rainLast24hMm: 0,
      rainNext12h: { mm: 0, probabilityPct: 0 },
    });
  });
});
