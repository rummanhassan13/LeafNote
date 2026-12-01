import type { CareEvent, Plant, PlantProfile, Settings, Zone } from '@/core/types';
import { mockProfile } from '@/ai/mock';

import {
  eventToRow,
  fromRemoteId,
  hashRow,
  normalizeTimestamp,
  parseSyncedSettings,
  pickSyncedSettings,
  plantToRow,
  profileToRow,
  rowToEvent,
  rowToPlant,
  rowToProfile,
  rowToZone,
  stableStringify,
  toRemoteId,
  zoneToRow,
} from '../rows';

const UID = '0b8a1c2e-1111-4222-8333-444455556666';

const zone: Zone = {
  id: 'zone_1',
  name: 'Balcony',
  defaultSetting: 'balcony',
  createdAt: '2026-11-01T09:00:00.000Z',
};
const plant: Plant = {
  id: 'plant_1',
  nickname: 'Basil',
  species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
  zoneId: 'zone_1',
  placement: {
    setting: 'balcony',
    window: null,
    sunHours: '6_plus',
    nearby: 'none',
    pot: { size: 'S', material: 'terracotta', drainage: true },
  },
  photoUris: ['seed:basil', 'https://x.supabase.co/a.jpg'],
  createdAt: '2026-11-02T10:00:00.000Z',
  status: 'active',
};
const profile: PlantProfile = {
  ...mockProfile({
    species: { commonName: 'Basil', scientificName: 'Ocimum basilicum' },
    placement: plant.placement,
    zoneName: 'Balcony',
    climate: { city: 'Lisbon', hemisphere: 'north', season: 'autumn', today: null, next3Days: [], text: '' },
  }),
  id: 'prof_1',
  plantId: 'plant_1',
  version: 2,
  generatedAt: '2026-11-02T10:00:01.000Z',
  model: 'mock',
};
const events: CareEvent[] = [
  {
    id: 'ev_1',
    plantId: 'plant_1',
    type: 'watered',
    soilReading: 'dry',
    note: null,
    at: '2026-11-30T08:30:00.000Z',
    source: 'user',
  },
  {
    id: 'ev_2',
    plantId: 'plant_1',
    type: 'snoozed',
    soilReading: null,
    note: 'away',
    at: '2026-11-30T08:31:00.000Z',
    source: 'assistant',
    days: 2,
  },
];

/** What Postgres hands back: reordered jsonb keys, `+00:00` timestamps, user_id/updated_at added. */
function viaPostgres<T extends object>(row: T): Record<string, unknown> {
  const reorder = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(reorder)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v as object)
              .reverse()
              .map(([k, x]) => [k, reorder(x)]),
          )
        : typeof v === 'string' && /^\d{4}-\d\d-\d\dT.*Z$/.test(v)
          ? v.replace('Z', '+00:00')
          : v;
  return { ...(reorder(row) as object), user_id: UID, updated_at: '2026-12-01 09:30:00.123456+00' };
}

describe('row mappers', () => {
  it('namespaces ids per user and reverses them', () => {
    expect(toRemoteId(UID, 'seed_plant_basil')).toBe(`${UID}:seed_plant_basil`);
    expect(toRemoteId(UID, `${UID}:x`)).toBe(`${UID}:x`);
    expect(fromRemoteId(UID, `${UID}:seed_plant_basil`)).toBe('seed_plant_basil');
    expect(fromRemoteId(UID, 'legacy')).toBe('legacy');
  });

  it('round-trips zones, plants, profiles and events through Postgres-shaped rows', () => {
    expect(rowToZone(UID, viaPostgres(zoneToRow(UID, zone)))).toEqual(zone);
    expect(rowToPlant(UID, viaPostgres(plantToRow(UID, plant)))).toEqual(plant);
    expect(rowToProfile(UID, viaPostgres(profileToRow(UID, profile)))).toEqual(profile);
    for (const e of events) expect(rowToEvent(UID, viaPostgres(eventToRow(UID, e)))).toEqual(e);
  });

  it('writes references with the remote ids and nulls for absent optionals', () => {
    const row = eventToRow(UID, events[0]);
    expect(row.plant_id).toBe(`${UID}:plant_1`);
    expect(row.days).toBeNull();
    expect(plantToRow(UID, plant).zone_id).toBe(`${UID}:zone_1`);
    expect(profileToRow(UID, profile).data).not.toHaveProperty('id');
  });

  it('hashes are stable across jsonb key reordering', () => {
    const a = plantToRow(UID, plant);
    const b = plantToRow(UID, rowToPlant(UID, viaPostgres(a))!);
    expect(hashRow(a)).toBe(hashRow(b));
    expect(hashRow(a)).not.toBe(hashRow({ ...a, nickname: 'Basil 2' }));
    expect(stableStringify({ b: 1, a: [{ d: 1, c: undefined }] })).toBe('{"a":[{"d":1}],"b":1}');
  });

  it('normalises Postgres timestamps to ISO', () => {
    expect(normalizeTimestamp('2026-12-01 09:30:00+00')).toBe('2026-12-01T09:30:00.000Z');
    expect(normalizeTimestamp('2026-12-01T10:30:00.5+01:00')).toBe('2026-12-01T09:30:00.500Z');
  });

  it('rejects malformed rows instead of crashing', () => {
    expect(rowToPlant(UID, { id: 'x' })).toBeNull();
    expect(rowToEvent(UID, { id: 1 })).toBeNull();
    expect(rowToProfile(UID, { id: 'p', plant_id: 'x', data: null })).toBeNull();
    expect(rowToZone(UID, {})).toBeNull();
  });

  it('picks and validates synced settings', () => {
    const s: Settings = {
      onboarded: true,
      location: {
        id: 'l',
        label: 'Lisbon',
        lat: 38.72,
        lon: -9.14,
        timezone: 'Europe/Lisbon',
        hemisphere: 'north',
      },
      briefTime: '07:30',
      units: 'F',
      notificationsEnabled: true,
      weatherScenario: 'storm',
      deviceId: 'dev',
      theme: 'dark',
    };
    const picked = pickSyncedSettings(s);
    expect(Object.keys(picked).sort()).toEqual(['briefTime', 'location', 'theme', 'units']);
    const parsed = parseSyncedSettings(JSON.parse(JSON.stringify(picked)));
    expect(parsed.location?.lat).toBe(38.7);
    expect(parsed.units).toBe('F');
    expect(
      parseSyncedSettings({ units: 'K', briefTime: '7am', theme: 'neon', location: { lat: 1 } }),
    ).toEqual({});
    expect(parseSyncedSettings(null)).toEqual({});
  });
});
