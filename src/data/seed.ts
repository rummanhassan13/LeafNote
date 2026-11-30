/**
 * Demo seed: three zones, six plants with mock-generated care profiles and
 * ~8 weeks of believable care history, all relative to `now`.
 *
 * Deterministic for a given `now` + settings (fixed ids, no randomness). The
 * last watering of each plant is placed so that, in typical weather, the
 * dashboard shows variety: Basil overdue (thirsty), Goldie still wet (soggy),
 * Rosie due tomorrow and the rest comfortably on schedule.
 *
 * Wiring: `registerSeed(createDemoSeed)` from `@/state/services` (done by the
 * root layout); this module has no side effects.
 */
import { buildClimateSummary } from '@/ai/context';
import { mockProfile } from '@/ai/mock';
import { addDaysToDate, computeLearnedFactor, getSeason, localDate } from '@/core';
import type {
  CareEvent,
  CareEventType,
  Location,
  Placement,
  Plant,
  PlantProfile,
  SoilReading,
  Zone,
} from '@/core/types';
import { zonedTime } from '@/notifications/time';

import type { SeedFn } from './localRepo';

/** Lisbon, the demo's default city (matches the geocoder's id and label format). */
export const DEMO_LOCATION: Location = {
  id: 'geo:2267057',
  label: 'Lisbon, Portugal',
  lat: 38.7,
  lon: -9.1,
  timezone: 'Europe/Lisbon',
  hemisphere: 'north',
  country: 'Portugal',
};

/** Days of history the seed covers. */
export const SEED_HISTORY_DAYS = 56;

type ZoneKey = 'living' | 'bedroom' | 'balcony';

const ZONES: { key: ZoneKey; name: string; setting: Zone['defaultSetting'] }[] = [
  { key: 'living', name: 'Living room', setting: 'indoor' },
  { key: 'bedroom', name: 'Bedroom', setting: 'indoor' },
  { key: 'balcony', name: 'Balcony', setting: 'balcony' },
];

interface Extra {
  type: Exclude<CareEventType, 'watered'>;
  daysAgo: number;
  note?: string;
  soilReading?: SoilReading;
}

interface SeedPlant {
  key: 'monstera' | 'pothos' | 'snake_plant' | 'basil' | 'aloe' | 'rose';
  nickname: string;
  commonName: string;
  scientificName: string;
  zone: ZoneKey;
  placement: Placement;
  /** Target whole days until the next watering (negative = overdue). */
  dueIn: number;
  /** Soil readings on the most recent waterings, newest first; older waterings have none. */
  readings: SoilReading[];
  extras: Extra[];
}

const PLANTS: SeedPlant[] = [
  {
    key: 'monstera',
    nickname: 'Monty',
    commonName: 'Monstera',
    scientificName: 'Monstera deliciosa',
    zone: 'living',
    placement: {
      setting: 'indoor_window',
      window: { direction: 'E', distance: 'within_1m' },
      sunHours: '1_3',
      nearby: 'none',
      pot: { size: 'M', material: 'ceramic', drainage: true },
    },
    dueIn: 3,
    readings: ['dry', 'slightly_damp'],
    extras: [
      { type: 'fertilized', daysAgo: 20, note: 'Half-strength liquid feed' },
      { type: 'photo', daysAgo: 12, note: 'New leaf unfurling' },
      { type: 'rotated', daysAgo: 6, note: 'Quarter turn towards the window' },
    ],
  },
  {
    key: 'pothos',
    nickname: 'Goldie',
    commonName: 'Golden Pothos',
    scientificName: 'Epipremnum aureum',
    zone: 'living',
    placement: {
      setting: 'indoor',
      window: { direction: 'W', distance: 'across_room' },
      sunHours: 'none',
      nearby: 'none',
      pot: { size: 'M', material: 'plastic', drainage: true },
    },
    dueIn: 2,
    readings: ['slightly_damp'],
    extras: [
      { type: 'moved', daysAgo: 24, note: 'Bedroom → Living room' },
      { type: 'checked', daysAgo: 1, soilReading: 'still_wet', note: 'Top of the soil still dark' },
    ],
  },
  {
    key: 'snake_plant',
    nickname: 'Stanley',
    commonName: 'Snake Plant',
    scientificName: 'Dracaena trifasciata',
    zone: 'bedroom',
    placement: {
      setting: 'indoor',
      window: null,
      sunHours: 'none',
      nearby: 'none',
      pot: { size: 'M', material: 'plastic', drainage: true },
    },
    dueIn: 9,
    readings: ['bone_dry'],
    extras: [],
  },
  {
    key: 'basil',
    nickname: 'Basil',
    commonName: 'Basil',
    scientificName: 'Ocimum basilicum',
    zone: 'balcony',
    placement: {
      setting: 'balcony',
      window: null,
      sunHours: '6_plus',
      nearby: 'none',
      pot: { size: 'S', material: 'terracotta', drainage: true },
    },
    dueIn: -1,
    readings: ['dry', 'slightly_damp'],
    extras: [],
  },
  {
    key: 'aloe',
    nickname: 'Vera',
    commonName: 'Aloe Vera',
    scientificName: 'Aloe vera',
    zone: 'bedroom',
    placement: {
      setting: 'indoor_window',
      window: { direction: 'S', distance: 'sill' },
      sunHours: '3_6',
      nearby: 'none',
      pot: { size: 'S', material: 'terracotta', drainage: true },
    },
    dueIn: 6,
    readings: ['dry'],
    extras: [{ type: 'repotted', daysAgo: 35, note: 'Into terracotta with a gritty cactus mix' }],
  },
  {
    key: 'rose',
    nickname: 'Rosie',
    commonName: 'Rose',
    scientificName: 'Rosa spp.',
    zone: 'balcony',
    placement: {
      setting: 'outdoor_pot',
      window: null,
      sunHours: '6_plus',
      nearby: 'none',
      pot: { size: 'L', material: 'grow_bag', drainage: true },
    },
    dueIn: 1,
    readings: ['dry', 'slightly_damp'],
    extras: [{ type: 'fertilized', daysAgo: 16, note: 'Rose feed, one capful' }],
  },
];

/** Small deterministic wobble so waterings don't land on a perfect grid. */
const JITTER = [0, 1, 0, -1, 1, 0];
/** Local times (hour, minute) cycled through for waterings. */
const TIMES: [number, number][] = [
  [8, 20],
  [19, 10],
  [8, 45],
  [18, 30],
];

export const createDemoSeed: SeedFn = (now, settings) => {
  const loc = settings.location;
  // Mirror computeDashboard's defaults so the seeded schedule lines up with it.
  const timezone = loc?.timezone ?? 'UTC';
  const season = getSeason(loc?.lat ?? 45, loc?.hemisphere ?? 'north', now, timezone);
  const today = localDate(now, timezone);
  const climate = buildClimateSummary(loc ?? DEMO_LOCATION, null, season);

  /** ISO timestamp for `daysAgo` local days before today at hh:mm, never after `now`. */
  const at = (daysAgo: number, hour: number, minute: number): string => {
    const date = addDaysToDate(today, -daysAgo);
    let t = zonedTime(date, hour, minute, timezone).getTime();
    if (daysAgo <= 0) {
      const startOfDay = zonedTime(today, 0, 1, timezone).getTime();
      t = Math.max(startOfDay, Math.min(t, now.getTime() - 30 * 60_000));
    }
    return new Date(t).toISOString();
  };

  const createdAt = at(70, 10, 0);
  const zones: Zone[] = ZONES.map((z) => ({
    id: `seed_zone_${z.key}`,
    name: z.name,
    defaultSetting: z.setting,
    createdAt: at(72, 9, 30),
  }));
  const zoneName = (key: ZoneKey) => ZONES.find((z) => z.key === key)!.name;

  const plants: Plant[] = [];
  const profiles: PlantProfile[] = [];
  const events: CareEvent[] = [];

  for (const spec of PLANTS) {
    const plantId = `seed_plant_${spec.key}`;
    plants.push({
      id: plantId,
      nickname: spec.nickname,
      species: { commonName: spec.commonName, scientificName: spec.scientificName, source: 'ai' },
      zoneId: `seed_zone_${spec.zone}`,
      placement: spec.placement,
      photoUris: [`seed:${spec.key}`],
      createdAt,
      status: 'active',
    });

    const output = mockProfile({
      species: { commonName: spec.commonName, scientificName: spec.scientificName },
      placement: spec.placement,
      zoneName: zoneName(spec.zone),
      climate,
    });
    profiles.push({
      ...output,
      id: `seed_profile_${spec.key}`,
      plantId,
      version: 1,
      generatedAt: createdAt,
      model: 'mock',
    });

    // Interval the engine will use (neutral weather): base × learned, rounded.
    const readingEvents = [
      ...spec.readings.map((r) => ({ soilReading: r, at: '' })),
      ...spec.extras.filter((x) => x.soilReading).map((x) => ({ soilReading: x.soilReading!, at: '' })),
    ] as CareEvent[];
    const learned = computeLearnedFactor(readingEvents);
    const interval = Math.max(1, Math.min(60, Math.round(output.baseWaterIntervalDays[season] * learned)));

    // Waterings, newest first, walking back from the last one.
    const lastDaysAgo = Math.max(0, interval - spec.dueIn);
    let daysAgo = lastDaysAgo;
    for (let i = 0; daysAgo <= SEED_HISTORY_DAYS; i++) {
      const [hour, minute] = TIMES[i % TIMES.length];
      events.push({
        id: `seed_ev_${spec.key}_w${i + 1}`,
        plantId,
        type: 'watered',
        soilReading: spec.readings[i] ?? null,
        note: null,
        at: i === 0 ? at(daysAgo, 8, 30) : at(daysAgo, hour, minute),
        source: 'user',
      });
      daysAgo += Math.max(1, interval + (interval >= 4 ? JITTER[i % JITTER.length] : 0));
    }

    spec.extras.forEach((x, i) => {
      events.push({
        id: `seed_ev_${spec.key}_${x.type}${i + 1}`,
        plantId,
        type: x.type,
        soilReading: x.soilReading ?? null,
        note: x.note ?? null,
        at: at(x.daysAgo, 18, 40),
        source: 'user',
      });
    });
  }

  events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id.localeCompare(b.id)));
  return { zones, plants, profiles, events };
};
