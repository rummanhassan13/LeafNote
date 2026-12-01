import { baselineMin, evaluateAlerts, evaluateRule, severityRank } from '../rules';
import { makeDay, makePlant, makeProfile, makeWeather, placement, TODAY } from '../../__tests__/fixtures';
import { fallbackProfileValues } from '../../profile';
import type { AlertType, Plant, PlantProfile, Setting, WeatherDay } from '../../types';

const day = (o: Partial<WeatherDay>) => makeDay(TODAY, o);
const rule = (
  type: AlertType,
  setting: Setting,
  o: Partial<WeatherDay>,
  profile: Partial<PlantProfile> = {},
) => evaluateRule(type, makePlant({ setting }), { ...makeProfile(), ...profile }, day(o));

const OPEN: Setting[] = ['outdoor_ground', 'outdoor_pot', 'balcony'];
const INSIDE: Setting[] = ['indoor', 'indoor_window'];
const RAIN_EXPOSED: Setting[] = ['outdoor_ground', 'outdoor_pot'];

describe('evaluateRule — heatwave', () => {
  it.each(OPEN)('triggers at 35 °C on %s', (s) => {
    expect(rule('heatwave', s, { tempMaxC: 35 })).toEqual({
      severity: 'warning',
      metric: { label: 'High', value: 35, unit: '°C' },
    });
    expect(rule('heatwave', s, { tempMaxC: 34.9 })).toBeNull();
  });
  it('is severe 4° over the threshold', () => {
    expect(rule('heatwave', 'balcony', { tempMaxC: 38.9 })?.severity).toBe('warning');
    expect(rule('heatwave', 'balcony', { tempMaxC: 39 })?.severity).toBe('severe');
  });
  it('raises the threshold for heat-loving plants (ideal max + 5)', () => {
    const hot = { idealTempC: { min: 10, max: 33 } };
    expect(rule('heatwave', 'balcony', { tempMaxC: 37.9 }, hot)).toBeNull();
    expect(rule('heatwave', 'balcony', { tempMaxC: 38 }, hot)?.severity).toBe('warning');
  });
  it.each(INSIDE)('never triggers on %s', (s) => {
    expect(rule('heatwave', s, { tempMaxC: 45 })).toBeNull();
  });
});

describe('evaluateRule — heavy rain', () => {
  it('never triggers on a covered balcony (consistent with no rain credit there)', () => {
    expect(rule('heavy_rain', 'balcony', { precipMm: 80 })).toBeNull();
  });
  it.each(RAIN_EXPOSED)('triggers at 10 mm on %s', (s) => {
    expect(rule('heavy_rain', s, { precipMm: 10 })).toEqual({
      severity: 'warning',
      metric: { label: 'Rain', value: 10, unit: 'mm' },
    });
    expect(rule('heavy_rain', s, { precipMm: 9.9 })).toBeNull();
  });
  it('is severe from 25 mm', () => {
    expect(rule('heavy_rain', 'outdoor_pot', { precipMm: 24.9 })?.severity).toBe('warning');
    expect(rule('heavy_rain', 'outdoor_pot', { precipMm: 25 })?.severity).toBe('severe');
  });
  it.each(INSIDE)('never triggers on %s', (s) => {
    expect(rule('heavy_rain', s, { precipMm: 80 })).toBeNull();
  });
});

describe('evaluateRule — strong wind', () => {
  it.each(OPEN)('triggers at 50 km/h gusts on %s', (s) => {
    expect(rule('strong_wind', s, { windGustMaxKmh: 50 })).toEqual({
      severity: 'warning',
      metric: { label: 'Gusts', value: 50, unit: 'km/h' },
    });
    expect(rule('strong_wind', s, { windGustMaxKmh: 49.9 })).toBeNull();
  });
  it('is severe from 75 km/h', () => {
    expect(rule('strong_wind', 'balcony', { windGustMaxKmh: 74 })?.severity).toBe('warning');
    expect(rule('strong_wind', 'balcony', { windGustMaxKmh: 75 })?.severity).toBe('severe');
  });
  it.each(INSIDE)('never triggers on %s', (s) => {
    expect(rule('strong_wind', s, { windGustMaxKmh: 120 })).toBeNull();
  });
});

describe('evaluateRule — cold snap', () => {
  const cold = (s: Setting, tempMinC: number, baseline: number | null) =>
    evaluateRule('cold_snap', makePlant({ setting: s }), makeProfile(), day({ tempMinC }), baseline);
  it.each(OPEN)('triggers at the ideal minimum on %s after a 3° drop', (s) => {
    expect(cold(s, 10, 13)).toEqual({ severity: 'warning', metric: { label: 'Low', value: 10, unit: '°C' } });
    expect(cold(s, 10.1, 14)).toBeNull();
  });
  it.each(OPEN)('ignores chronic coolness without a drop on %s', (s) => {
    expect(cold(s, 9, 10)).toBeNull();
    expect(cold(s, 9, null)).toBeNull();
  });
  it.each(OPEN)('always triggers on a genuinely cold night (≤ 5 °C) on %s', (s) => {
    expect(cold(s, 5, 5)?.severity).toBe('warning');
    expect(cold(s, 5, null)?.severity).toBe('warning');
  });
  it('computes the baseline from the 3 previous nights', () => {
    const w = makeWeather({}, { [-3]: { tempMinC: 12 }, [-2]: { tempMinC: 13 }, [-1]: { tempMinC: 14 } });
    expect(baselineMin(w.daily, TODAY)).toBeCloseTo(13);
    expect(baselineMin(w.daily.slice(0, 1), w.daily[1].date)).toBeNull();
  });
  it('defaults to 5 °C without a profile and is severe at 0 °C', () => {
    const f = fallbackProfileValues();
    const p = makePlant({ setting: 'outdoor_ground' });
    expect(evaluateRule('cold_snap', p, f, day({ tempMinC: 5.1 }))).toBeNull();
    expect(evaluateRule('cold_snap', p, f, day({ tempMinC: 5 }))?.severity).toBe('warning');
    expect(evaluateRule('cold_snap', p, f, day({ tempMinC: 0.1 }))?.severity).toBe('warning');
    expect(evaluateRule('cold_snap', p, f, day({ tempMinC: 0 }))?.severity).toBe('severe');
  });
  it.each(['sill', 'within_1m'] as const)('warns about cold glass for window plants (%s)', (distance) => {
    const plant = makePlant({
      setting: 'indoor_window',
      placement: placement('indoor_window', { window: { direction: 'N', distance } }),
    });
    expect(evaluateRule('cold_snap', plant, makeProfile(), day({ tempMinC: 3 }))?.severity).toBe('warning');
    expect(evaluateRule('cold_snap', plant, makeProfile(), day({ tempMinC: -8 }))?.severity).toBe('warning');
    expect(evaluateRule('cold_snap', plant, makeProfile(), day({ tempMinC: 3.1 }))).toBeNull();
  });
  it('ignores window plants across the room, without window info, and plain indoor plants', () => {
    const across = makePlant({
      placement: placement('indoor_window', { window: { direction: 'N', distance: 'across_room' } }),
    });
    const noWindow = makePlant({ placement: placement('indoor_window', { window: null }) });
    for (const p of [across, noWindow, makePlant({ setting: 'indoor' })]) {
      expect(evaluateRule('cold_snap', p, makeProfile(), day({ tempMinC: -5 }))).toBeNull();
    }
  });
});

describe('evaluateRule — dry air', () => {
  const humid = { humidityNeed: 'high' as const };
  it.each([...OPEN, ...INSIDE])('triggers below 30%% for humidity lovers on %s', (s) => {
    expect(rule('dry_air', s, { humidityMeanPct: 29.9 }, humid)).toEqual({
      severity: 'info',
      metric: { label: 'Humidity', value: 29.9, unit: '%' },
    });
    expect(rule('dry_air', s, { humidityMeanPct: 30 }, humid)).toBeNull();
  });
  it.each(['heater', 'ac'] as const)('uses 40%% next to a %s', (nearby) => {
    const plant = makePlant({ placement: placement('indoor', { nearby }) });
    const profile = makeProfile(humid);
    expect(evaluateRule('dry_air', plant, profile, day({ humidityMeanPct: 39 }))).not.toBeNull();
    expect(evaluateRule('dry_air', plant, profile, day({ humidityMeanPct: 40 }))).toBeNull();
  });
  it('is a warning when extreme (< 20%)', () => {
    expect(rule('dry_air', 'indoor', { humidityMeanPct: 20 }, humid)?.severity).toBe('info');
    expect(rule('dry_air', 'indoor', { humidityMeanPct: 19 }, humid)?.severity).toBe('warning');
  });
  it('ignores plants without a high humidity need', () => {
    expect(rule('dry_air', 'indoor', { humidityMeanPct: 10 }, { humidityNeed: 'medium' })).toBeNull();
  });
});

describe('evaluateRule — high UV', () => {
  const shady = { lightNeed: 'bright_indirect' as const };
  it.each(OPEN)('triggers at UV 8 for sun-sensitive plants on %s', (s) => {
    expect(rule('high_uv', s, { uvIndexMax: 8 }, shady)).toEqual({
      severity: 'info',
      metric: { label: 'UV', value: 8, unit: '' },
    });
    expect(rule('high_uv', s, { uvIndexMax: 7.9 }, shady)).toBeNull();
  });
  it('is a warning when extreme (≥ 11)', () => {
    expect(rule('high_uv', 'balcony', { uvIndexMax: 11 }, shady)?.severity).toBe('warning');
  });
  it('ignores full-sun plants and indoor plants', () => {
    expect(rule('high_uv', 'balcony', { uvIndexMax: 11 }, { lightNeed: 'full_sun' })).toBeNull();
    for (const s of INSIDE) expect(rule('high_uv', s, { uvIndexMax: 11 }, shady)).toBeNull();
  });
});

describe('evaluateAlerts', () => {
  const extreme = {
    tempMaxC: 45,
    tempMinC: -5,
    precipMm: 60,
    windGustMaxKmh: 110,
    uvIndexMax: 12,
    humidityMeanPct: 10,
  };
  const humidShady = (plantId: string) =>
    makeProfile({ id: `prof-${plantId}`, plantId, humidityNeed: 'high', lightNeed: 'medium' });

  it('returns nothing without weather', () => {
    expect(evaluateAlerts({ plants: [makePlant()], profiles: [], zones: [], weather: null })).toEqual([]);
  });

  it('indoor plants only ever get dry air; window plants also cold glass', () => {
    const plants = [
      makePlant({ id: 'in', zoneId: 'z1', setting: 'indoor' }),
      makePlant({ id: 'win', zoneId: 'z2', setting: 'indoor_window' }),
    ];
    const hits = evaluateAlerts({
      plants,
      profiles: [humidShady('in'), humidShady('win')],
      zones: [],
      weather: makeWeather({}, { 0: extreme }),
    });
    expect(hits.filter((h) => h.zoneId === 'z1').map((h) => h.type)).toEqual(['dry_air']);
    expect(hits.filter((h) => h.zoneId === 'z2').map((h) => h.type)).toEqual(['cold_snap', 'dry_air']);
  });

  it('open-air plants get every type in extreme weather', () => {
    const hits = evaluateAlerts({
      plants: [makePlant({ id: 'b', setting: 'outdoor_pot' })],
      profiles: [humidShady('b')],
      zones: [],
      weather: makeWeather({}, { 0: extreme }),
    });
    expect(hits.map((h) => h.type).sort()).toEqual(
      ['cold_snap', 'dry_air', 'heatwave', 'heavy_rain', 'high_uv', 'strong_wind'].sort(),
    );
    expect(hits.every((h) => h.validFor === TODAY)).toBe(true);
  });

  it('dedupes per type per zone: first triggering day, plants affected that day', () => {
    const plants = [
      makePlant({ id: 'a', nickname: 'A' }),
      makePlant({ id: 'b', nickname: 'B' }),
      makePlant({ id: 'c', nickname: 'C', zoneId: 'z-garden', setting: 'outdoor_ground' }),
    ];
    const profiles = [makeProfile({ id: 'pb', plantId: 'b', idealTempC: { min: 10, max: 33 } })];
    const weather = makeWeather({}, { 1: { tempMaxC: 36 }, 2: { tempMaxC: 40 } });
    const hits = evaluateAlerts({ plants, profiles, zones: [], weather });
    expect(hits).toEqual([
      {
        type: 'heatwave',
        severity: 'warning',
        zoneId: 'z-balcony',
        plantIds: ['a'],
        validFor: '2026-07-16',
        metric: { label: 'High', value: 36, unit: '°C' },
      },
      {
        type: 'heatwave',
        severity: 'warning',
        zoneId: 'z-garden',
        plantIds: ['c'],
        validFor: '2026-07-16',
        metric: { label: 'High', value: 36, unit: '°C' },
      },
    ]);
  });

  it('takes the union of affected plants and the worst severity on the day', () => {
    const plants: Plant[] = [
      makePlant({ id: 'out', setting: 'balcony' }),
      makePlant({ id: 'win', setting: 'indoor_window' }),
      makePlant({ id: 'in', setting: 'indoor' }),
    ];
    const [hit] = evaluateAlerts({
      plants,
      profiles: [],
      zones: [],
      weather: makeWeather({}, { 0: { tempMinC: -1 } }),
    });
    expect(hit).toMatchObject({ type: 'cold_snap', severity: 'severe', plantIds: ['out', 'win'] });
  });

  it('only looks at today..today+windowDays-1', () => {
    const weather = makeWeather({}, { 3: { windGustMaxKmh: 80 }, [-1]: { windGustMaxKmh: 80 } });
    const args = { plants: [makePlant()], profiles: [], zones: [], weather };
    expect(evaluateAlerts(args)).toEqual([]);
    expect(evaluateAlerts({ ...args, windowDays: 4 })).toMatchObject([
      { type: 'strong_wind', validFor: '2026-07-18', severity: 'severe' },
    ]);
  });

  it('skips archived plants and uses the latest profile version', () => {
    const weather = makeWeather({}, { 0: { tempMaxC: 37 } });
    const profiles = [
      makeProfile({ id: 'v1', version: 1, idealTempC: { min: 10, max: 30 } }),
      makeProfile({ id: 'v2', version: 2, idealTempC: { min: 10, max: 34 } }),
    ];
    expect(evaluateAlerts({ plants: [makePlant()], profiles, zones: [], weather })).toEqual([]);
    expect(
      evaluateAlerts({ plants: [makePlant({ status: 'archived' })], profiles: [], zones: [], weather }),
    ).toEqual([]);
  });

  it('sorts by date then type', () => {
    const weather = makeWeather({}, { 0: { precipMm: 12 }, 1: { tempMaxC: 36, windGustMaxKmh: 60 } });
    const hits = evaluateAlerts({
      plants: [makePlant({ setting: 'outdoor_pot' })],
      profiles: [],
      zones: [],
      weather,
    });
    expect(hits.map((h) => `${h.validFor}:${h.type}`)).toEqual([
      '2026-07-15:heavy_rain',
      '2026-07-16:heatwave',
      '2026-07-16:strong_wind',
    ]);
  });

  it('ranks severities', () => {
    expect(severityRank('severe')).toBeGreaterThan(severityRank('warning'));
    expect(severityRank('warning')).toBeGreaterThan(severityRank('info'));
  });
});
