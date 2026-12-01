/**
 * Pure mappers between Leafnote's domain objects (src/core/types.ts) and Postgres rows
 * (src/backend/contract.ts), plus the stable hashing the sync engine uses to detect changes.
 *
 * Remote ids are namespaced per user (`<userId>:<localId>`): `id` is a global primary key, and local ids
 * are not always unique across people (the demo seed's `seed_plant_basil`, an export imported by a
 * second account). Every id and id reference goes through `toRemoteId` / `fromRemoteId`.
 */
import type { CareEvent, Location, Plant, PlantProfile, Settings, Zone } from '@/core/types';

import {
  SYNCED_SETTINGS,
  TABLES,
  type CareEventRow,
  type PlantProfileRow,
  type PlantRow,
  type SyncedCollection,
  type ZoneRow,
} from '../contract';

export type SyncKind = SyncedCollection | 'settings';

export const TABLE_FOR: Record<SyncedCollection, string> = {
  zones: TABLES.zones,
  plants: TABLES.plants,
  profiles: TABLES.plantProfiles,
  events: TABLES.careEvents,
};

export type SyncedSettings = Pick<Settings, (typeof SYNCED_SETTINGS)[number]>;

/* -------------------------------------------------------------------------- */
/* Ids                                                                         */
/* -------------------------------------------------------------------------- */

export function toRemoteId(userId: string, id: string): string {
  return id.startsWith(`${userId}:`) ? id : `${userId}:${id}`;
}

export function fromRemoteId(userId: string, id: string): string {
  const prefix = `${userId}:`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

/* -------------------------------------------------------------------------- */
/* Timestamps                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Postgres returns timestamptz as `2026-12-01 09:30:00+00` / `…T09:30:00.123+00:00`; the app compares ISO
 * strings lexicographically, so everything is normalised to `toISOString()` form.
 */
export function normalizeTimestamp(value: unknown): string {
  if (typeof value !== 'string') return new Date(0).toISOString();
  const iso = value
    .trim()
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1') // microseconds → milliseconds (Hermes parses at most 3 digits)
    .replace(/([+-]\d{2})$/, '$1:00'); // "+00" → "+00:00"
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

/* -------------------------------------------------------------------------- */
/* Domain → row                                                                */
/* -------------------------------------------------------------------------- */

export function zoneToRow(userId: string, z: Zone): ZoneRow {
  return {
    id: toRemoteId(userId, z.id),
    name: z.name,
    default_setting: z.defaultSetting,
    created_at: z.createdAt,
  };
}

/** `photoUris` must already be shareable (remote URLs or `seed:` keys); see the sync engine. */
export function plantToRow(userId: string, p: Plant, photoUris: string[] = p.photoUris): PlantRow {
  return {
    id: toRemoteId(userId, p.id),
    zone_id: toRemoteId(userId, p.zoneId),
    nickname: p.nickname,
    species: p.species,
    placement: p.placement,
    photo_uris: photoUris,
    status: p.status,
    created_at: p.createdAt,
  };
}

export function profileToRow(userId: string, p: PlantProfile): PlantProfileRow {
  const { id, plantId, version, model, generatedAt, ...data } = p;
  return {
    id: toRemoteId(userId, id),
    plant_id: toRemoteId(userId, plantId),
    version,
    data,
    model,
    generated_at: generatedAt,
  };
}

export function eventToRow(userId: string, e: CareEvent): CareEventRow {
  return {
    id: toRemoteId(userId, e.id),
    plant_id: toRemoteId(userId, e.plantId),
    type: e.type,
    soil_reading: e.soilReading,
    note: e.note,
    at: e.at,
    source: e.source,
    days: typeof e.days === 'number' ? e.days : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Row → domain (defensive: rows come from the network)                        */
/* -------------------------------------------------------------------------- */

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function rowToZone(userId: string, r: Record<string, unknown>): Zone | null {
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  return {
    id: fromRemoteId(userId, r.id),
    name: r.name,
    defaultSetting: str(r.default_setting, 'indoor') as Zone['defaultSetting'],
    createdAt: normalizeTimestamp(r.created_at),
  };
}

export function rowToPlant(userId: string, r: Record<string, unknown>): Plant | null {
  const species = obj(r.species);
  const placement = obj(r.placement);
  if (typeof r.id !== 'string' || typeof r.zone_id !== 'string' || !species || !placement) return null;
  return {
    id: fromRemoteId(userId, r.id),
    nickname: str(r.nickname, 'Plant'),
    species: species as unknown as Plant['species'],
    zoneId: fromRemoteId(userId, r.zone_id),
    placement: placement as unknown as Plant['placement'],
    photoUris: Array.isArray(r.photo_uris)
      ? r.photo_uris.filter((u): u is string => typeof u === 'string')
      : [],
    createdAt: normalizeTimestamp(r.created_at),
    status: r.status === 'archived' ? 'archived' : 'active',
  };
}

export function rowToProfile(userId: string, r: Record<string, unknown>): PlantProfile | null {
  const data = obj(r.data);
  if (typeof r.id !== 'string' || typeof r.plant_id !== 'string' || !data) return null;
  return {
    ...(data as unknown as Omit<PlantProfile, 'id' | 'plantId' | 'version' | 'model' | 'generatedAt'>),
    id: fromRemoteId(userId, r.id),
    plantId: fromRemoteId(userId, r.plant_id),
    version: typeof r.version === 'number' ? r.version : 1,
    model: str(r.model, 'mock'),
    generatedAt: normalizeTimestamp(r.generated_at),
  };
}

export function rowToEvent(userId: string, r: Record<string, unknown>): CareEvent | null {
  if (typeof r.id !== 'string' || typeof r.plant_id !== 'string' || typeof r.type !== 'string') return null;
  const e: CareEvent = {
    id: fromRemoteId(userId, r.id),
    plantId: fromRemoteId(userId, r.plant_id),
    type: r.type as CareEvent['type'],
    soilReading: (typeof r.soil_reading === 'string' ? r.soil_reading : null) as CareEvent['soilReading'],
    note: typeof r.note === 'string' ? r.note : null,
    at: normalizeTimestamp(r.at),
    source: (str(r.source, 'user') as CareEvent['source']) ?? 'user',
  };
  if (typeof r.days === 'number') e.days = r.days;
  return e;
}

/* -------------------------------------------------------------------------- */
/* Settings (profiles.settings jsonb)                                          */
/* -------------------------------------------------------------------------- */

export function pickSyncedSettings(s: Settings): SyncedSettings {
  return { location: s.location, briefTime: s.briefTime, units: s.units, theme: s.theme };
}

function isLocation(v: unknown): v is Location {
  const o = obj(v);
  return (
    !!o &&
    typeof o.id === 'string' &&
    typeof o.label === 'string' &&
    typeof o.lat === 'number' &&
    typeof o.lon === 'number' &&
    typeof o.timezone === 'string' &&
    (o.hemisphere === 'north' || o.hemisphere === 'south')
  );
}

/** Valid synced fields from a `profiles.settings` value (unknown/invalid fields are dropped). */
export function parseSyncedSettings(raw: unknown): Partial<SyncedSettings> {
  const o = obj(raw);
  if (!o) return {};
  const out: Partial<SyncedSettings> = {};
  if (o.location === null) out.location = null;
  else if (isLocation(o.location)) {
    // Never keep more than ~11 km precision, whatever was stored.
    const loc = o.location;
    out.location = { ...loc, lat: Math.round(loc.lat * 10) / 10, lon: Math.round(loc.lon * 10) / 10 };
  }
  if (typeof o.briefTime === 'string' && /^\d{2}:\d{2}$/.test(o.briefTime)) out.briefTime = o.briefTime;
  if (o.units === 'C' || o.units === 'F') out.units = o.units;
  if (o.theme === 'system' || o.theme === 'light' || o.theme === 'dark') out.theme = o.theme;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Stable hashing                                                              */
/* -------------------------------------------------------------------------- */

/** JSON with sorted object keys (Postgres jsonb reorders keys) and `undefined` fields dropped. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return value === undefined ? 'null' : JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(',')}}`;
}

/** cyrb53: fast 53-bit string hash, as 14 hex chars. Not cryptographic; collisions are negligible here. */
export function hashString(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function hashRow(row: unknown): string {
  return hashString(stableStringify(row));
}
