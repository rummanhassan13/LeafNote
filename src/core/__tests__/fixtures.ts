import type {
  Alert,
  AppData,
  CareEvent,
  Placement,
  Plant,
  PlantProfile,
  Setting,
  WeatherDay,
  WeatherSnapshot,
  Zone,
} from '../types';
import { addDaysToDate } from '../dates';

/** Wednesday 15 July 2026, 08:00 UTC. */
export const NOW = new Date('2026-07-15T08:00:00.000Z');
export const TODAY = '2026-07-15';

export function placement(setting: Setting, overrides: Partial<Placement> = {}): Placement {
  return {
    setting,
    window: setting === 'indoor_window' ? { direction: 'S', distance: 'sill' } : null,
    sunHours: '3_6',
    nearby: 'none',
    pot: setting === 'outdoor_ground' ? null : { size: 'M', material: 'terracotta', drainage: true },
    ...overrides,
  };
}

export function makePlant(overrides: Partial<Plant> & { setting?: Setting } = {}): Plant {
  const { setting = 'balcony', ...rest } = overrides;
  return {
    id: 'p1',
    nickname: 'Basil',
    species: { commonName: 'Sweet basil', scientificName: 'Ocimum basilicum', source: 'ai' },
    zoneId: 'z-balcony',
    placement: placement(setting),
    photoUris: [],
    createdAt: '2026-06-01T09:00:00.000Z',
    status: 'active',
    ...rest,
  };
}

export function makeProfile(overrides: Partial<PlantProfile> = {}): PlantProfile {
  return {
    id: 'prof-p1-1',
    plantId: 'p1',
    version: 1,
    commonName: 'Sweet basil',
    scientificName: 'Ocimum basilicum',
    confidence: 0.9,
    summary: 'Loves sun on the balcony.',
    lightNeed: 'full_sun',
    idealTempC: { min: 10, max: 30 },
    humidityNeed: 'medium',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 4, summer: 7, autumn: 6, winter: 10 },
    checkMethod: 'Finger test.',
    waterAmountHint: 'Until it drains.',
    fertilizeEveryDays: 14,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9],
    repotEveryMonths: 12,
    rotateEveryDays: 7,
    toxicToPets: false,
    placementTips: ['Pinch the tips.'],
    commonProblems: [],
    generatedAt: '2026-06-01T09:00:00.000Z',
    model: 'mock',
    ...overrides,
  };
}

let eventSeq = 0;
export function makeEvent(overrides: Partial<CareEvent> = {}): CareEvent {
  eventSeq += 1;
  return {
    id: `e${eventSeq}`,
    plantId: 'p1',
    type: 'watered',
    soilReading: null,
    note: null,
    at: '2026-07-10T08:00:00.000Z',
    source: 'user',
    ...overrides,
  };
}

/** Neutral day: ET0 3.5 → weather factor 1, no alerts. */
export function makeDay(date: string, overrides: Partial<WeatherDay> = {}): WeatherDay {
  return {
    date,
    tempMaxC: 25,
    tempMinC: 15,
    precipMm: 0,
    precipProbPct: 0,
    windGustMaxKmh: 20,
    uvIndexMax: 5,
    et0Mm: 3.5,
    humidityMeanPct: 55,
    ...overrides,
  };
}

/**
 * Snapshot with 3 past days, today and 6 forecast days around `today`.
 * `days` overrides rows by offset from today (-3..6).
 */
export function makeWeather(
  overrides: Partial<WeatherSnapshot> = {},
  days: Record<number, Partial<WeatherDay>> = {},
): WeatherSnapshot {
  const today = overrides.today ?? TODAY;
  const daily: WeatherDay[] = [];
  for (let i = -3; i <= 6; i++) daily.push(makeDay(addDaysToDate(today, i), days[i]));
  return {
    locationKey: '38.7,-9.1',
    fetchedAt: NOW.toISOString(),
    source: 'fixture',
    scenario: 'normal',
    timezone: 'UTC',
    today,
    daily,
    rainLast24hMm: 0,
    rainNext12h: { mm: 0, probabilityPct: 0 },
    current: { tempC: 22, humidityPct: 55 },
    ...overrides,
  };
}

export function makeZone(overrides: Partial<Zone> = {}): Zone {
  return {
    id: 'z-balcony',
    name: 'Balcony',
    defaultSetting: 'balcony',
    createdAt: '2026-06-01T09:00:00.000Z',
    ...overrides,
  };
}

export function makeAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'heatwave:z-balcony:2026-07-15',
    type: 'heatwave',
    severity: 'warning',
    zoneIds: ['z-balcony'],
    plantIds: ['p1'],
    validFor: TODAY,
    title: 'Heatwave on the balcony',
    message: '37° today.',
    advice: [],
    perPlantAdvice: {},
    metric: { label: 'High', value: 37, unit: '°C' },
    copySource: 'template',
    dismissedAt: null,
    ...overrides,
  };
}

export function makeAppData(overrides: Partial<AppData> = {}): AppData {
  return {
    schemaVersion: 1,
    settings: {
      onboarded: true,
      location: {
        id: 'loc1',
        label: 'Lisbon, Portugal',
        lat: 38.7,
        lon: -9.1,
        timezone: 'Europe/Lisbon',
        hemisphere: 'north',
      },
      briefTime: '08:00',
      units: 'C',
      notificationsEnabled: true,
      weatherScenario: 'normal',
      deviceId: 'dev1',
      theme: 'system',
    },
    zones: [],
    plants: [],
    profiles: [],
    events: [],
    alerts: [],
    actionLog: [],
    inbox: [],
    brief: null,
    ...overrides,
  };
}

/**
 * Small realistic garden in Lisbon on a hot July morning:
 * - Basil (balcony, watered 6 days ago, hot week) → due
 * - Rose (garden ground, rained 8 mm overnight) → rain credit, skip
 * - Tomato (garden pot, overdue, but also rained on) → rain credit, skip
 * - Fern (indoor window, still wet 2 days ago) → re-check today
 * - Snake plant (indoor, high rot risk, watered yesterday) → ok, check type
 * - Old cactus (archived) → ignored
 */
export function gardenFixture(): { data: AppData; weather: WeatherSnapshot; now: Date } {
  const zones = [
    makeZone(),
    makeZone({ id: 'z-garden', name: 'Garden', defaultSetting: 'outdoor_ground' }),
    makeZone({ id: 'z-living', name: 'Living room', defaultSetting: 'indoor' }),
  ];
  const plants = [
    makePlant({ id: 'basil', nickname: 'Basil' }),
    makePlant({ id: 'rose', nickname: 'Rose', zoneId: 'z-garden', setting: 'outdoor_ground' }),
    makePlant({ id: 'tomato', nickname: 'Tomato', zoneId: 'z-garden', setting: 'outdoor_pot' }),
    makePlant({ id: 'fern', nickname: 'Fern', zoneId: 'z-living', setting: 'indoor_window' }),
    makePlant({ id: 'snake', nickname: 'Snake plant', zoneId: 'z-living', setting: 'indoor' }),
    makePlant({
      id: 'cactus',
      nickname: 'Old cactus',
      zoneId: 'z-living',
      setting: 'indoor',
      status: 'archived',
    }),
  ];
  const profiles = [
    makeProfile({ id: 'pb', plantId: 'basil', lightNeed: 'bright_indirect' }),
    makeProfile({ id: 'pr', plantId: 'rose' }),
    makeProfile({ id: 'pt', plantId: 'tomato' }),
    makeProfile({
      id: 'pf',
      plantId: 'fern',
      humidityNeed: 'high',
      lightNeed: 'medium',
      baseWaterIntervalDays: { spring: 4, summer: 4, autumn: 6, winter: 8 },
    }),
    makeProfile({ id: 'ps', plantId: 'snake', rotRisk: 'high', droughtTolerance: 'high' }),
  ];
  const events = [
    makeEvent({ id: 'w-basil', plantId: 'basil', at: '2026-07-09T07:00:00.000Z' }),
    makeEvent({ id: 'w-rose', plantId: 'rose', at: '2026-07-12T07:00:00.000Z' }),
    makeEvent({ id: 'w-tomato', plantId: 'tomato', at: '2026-07-01T07:00:00.000Z' }),
    makeEvent({ id: 'w-fern', plantId: 'fern', at: '2026-07-11T07:00:00.000Z' }),
    makeEvent({
      id: 'c-fern',
      plantId: 'fern',
      type: 'checked',
      soilReading: 'still_wet',
      at: '2026-07-13T07:00:00.000Z',
    }),
    makeEvent({ id: 'w-snake', plantId: 'snake', at: '2026-07-14T07:00:00.000Z' }),
  ];
  const weather = makeWeather(
    {
      timezone: 'Europe/Lisbon',
      rainLast24hMm: 8,
      rainNext12h: { mm: 0, probabilityPct: 0 },
    },
    {
      [-3]: { et0Mm: 6 },
      [-2]: { et0Mm: 6 },
      [-1]: { et0Mm: 6 },
      0: { tempMaxC: 31, tempMinC: 22, uvIndexMax: 9, humidityMeanPct: 25 },
      2: { tempMaxC: 38 },
    },
  );
  const data = makeAppData({
    zones,
    plants,
    profiles,
    events,
    alerts: [
      makeAlert({
        id: 'dry_air:z-living:2026-07-15',
        type: 'dry_air',
        dismissedAt: '2026-07-15T07:00:00.000Z',
      }),
    ],
  });
  return { data, weather, now: NOW };
}

/*
 * Jest's default testMatch treats every file under __tests__ as a suite, so this
 * module carries its own sanity check. It only registers when Jest runs this
 * file directly, not when other suites import the fixtures.
 */
if (typeof expect !== 'undefined' && /fixtures\.ts$/.test(expect.getState().testPath ?? '')) {
  test('garden fixture is self-consistent', () => {
    const { data, weather } = gardenFixture();
    expect(weather.daily).toHaveLength(10);
    expect(new Set(data.plants.map((p) => p.id)).size).toBe(data.plants.length);
    expect(data.plants.every((p) => data.zones.some((z) => z.id === p.zoneId))).toBe(true);
  });
}
