/**
 * Validation for imported Leafnote exports.
 *
 * Core records (zones, plants, profiles, care events) must be well-formed and
 * linked, otherwise the whole import is refused: a single plant without a
 * `placement` used to be stored as-is and crashed every screen on every launch.
 * Derived or ephemeral records (alerts, action log, inbox, brief) are kept when
 * valid and silently dropped when not — the engine recomputes them.
 *
 * Schemas check types and enums, not copy lengths, so older or hand-edited
 * exports still load.
 */
import { z } from 'zod';

import {
  AlertSeveritySchema,
  AlertTypeSchema,
  CareEventTypeSchema,
  HemisphereSchema,
  LevelSchema,
  LightNeedSchema,
  PlacementSchema,
  SettingSchema,
  SoilReadingSchema,
} from '@/ai/schemas';
import type { AppData, Settings } from '@/core/types';

import { emptyAppData } from './defaults';

const Id = z.string().min(1);
const DateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Expected a date');
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Num = z.number().finite();

const ZoneSchema = z.object({
  id: Id,
  name: z.string().min(1),
  defaultSetting: SettingSchema,
  createdAt: DateTime,
});

const PlantSchema = z.object({
  id: Id,
  nickname: z.string().min(1),
  species: z.object({
    commonName: z.string(),
    scientificName: z.string(),
    source: z.enum(['ai', 'user']),
  }),
  zoneId: Id,
  placement: PlacementSchema,
  photoUris: z.array(z.string()),
  createdAt: DateTime,
  status: z.enum(['active', 'archived']),
});

const ProfileSchema = z.object({
  id: Id,
  plantId: Id,
  version: z.number().int().min(1),
  commonName: z.string(),
  scientificName: z.string(),
  confidence: Num,
  summary: z.string(),
  lightNeed: LightNeedSchema,
  idealTempC: z.object({ min: Num, max: Num }),
  humidityNeed: LevelSchema,
  droughtTolerance: LevelSchema,
  rotRisk: LevelSchema,
  baseWaterIntervalDays: z.object({
    spring: z.number().positive(),
    summer: z.number().positive(),
    autumn: z.number().positive(),
    winter: z.number().positive(),
  }),
  checkMethod: z.string(),
  waterAmountHint: z.string(),
  fertilizeEveryDays: Num,
  growingSeasonMonths: z.array(z.number().int().min(1).max(12)),
  repotEveryMonths: Num,
  rotateEveryDays: Num,
  toxicToPets: z.boolean(),
  placementTips: z.array(z.string()),
  commonProblems: z.array(z.object({ symptom: z.string(), likelyCause: z.string(), fix: z.string() })),
  generatedAt: DateTime,
  model: z.string(),
});

const EventSchema = z.object({
  id: Id,
  plantId: Id,
  type: CareEventTypeSchema,
  soilReading: SoilReadingSchema.nullable(),
  note: z.string().nullable(),
  at: DateTime,
  source: z.enum(['user', 'assistant', 'auto']),
  days: Num.optional(),
});

const AlertSchema = z.object({
  id: Id,
  type: AlertTypeSchema,
  severity: AlertSeveritySchema,
  zoneIds: z.array(Id),
  plantIds: z.array(Id),
  validFor: Day,
  title: z.string(),
  message: z.string(),
  advice: z.array(z.string()),
  perPlantAdvice: z.record(z.string(), z.string()),
  metric: z.object({ label: z.string(), value: Num, unit: z.string() }),
  copySource: z.enum(['ai', 'template']),
  dismissedAt: DateTime.nullable(),
});

const PatchSchema = z.object({
  upsertPlants: z.array(PlantSchema).optional(),
  deletePlantIds: z.array(Id).optional(),
  upsertZones: z.array(ZoneSchema).optional(),
  deleteZoneIds: z.array(Id).optional(),
  addEvents: z.array(EventSchema).optional(),
  deleteEventIds: z.array(Id).optional(),
  upsertProfiles: z.array(ProfileSchema).optional(),
  deleteProfileIds: z.array(Id).optional(),
});

const ActionLogSchema = z.object({
  id: Id,
  action: z.string(),
  label: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  undo: PatchSchema,
  at: DateTime,
  undoneAt: DateTime.nullable(),
});

const InboxSchema = z.object({
  id: Id,
  kind: z.enum(['brief', 'reminder', 'alert']),
  title: z.string(),
  body: z.string(),
  plantIds: z.array(Id),
  at: DateTime,
  readAt: DateTime.nullable(),
});

const BriefSchema = z.object({
  date: Day,
  headline: z.string(),
  sentences: z.array(z.string()),
  items: z.array(
    z.object({ plantId: Id, kind: z.enum(['water', 'check', 'recheck', 'skip']), reason: z.string() }),
  ),
  generatedBy: z.enum(['ai', 'template']),
  generatedAt: DateTime,
});

const LocationSchema = z.object({
  id: Id,
  label: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  timezone: z.string().min(1),
  hemisphere: HemisphereSchema,
  country: z.string().optional(),
});

/** Each known setting is taken from the file when valid, else kept from `fallback`. */
const SETTING_FIELDS: { [K in keyof Settings]?: z.ZodType<Settings[K]> } = {
  onboarded: z.boolean(),
  location: LocationSchema.nullable(),
  briefTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  units: z.enum(['C', 'F']),
  notificationsEnabled: z.boolean(),
  weatherScenario: z.enum(['live', 'normal', 'heatwave', 'storm', 'cold_snap', 'dry_air']),
  theme: z.enum(['system', 'light', 'dark']),
};

export class ImportError extends Error {
  constructor(detail?: string) {
    super(`That file doesn’t look like a Leafnote export${detail ? ` (${detail})` : ''}.`);
    this.name = 'ImportError';
  }
}

function strictList<T>(raw: unknown, schema: z.ZodType<T>, what: string): T[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new ImportError(`${what}s is not a list`);
  return raw.map((item, i) => {
    const r = schema.safeParse(item);
    if (!r.success) throw new ImportError(`${what} ${i + 1} is incomplete`);
    return r.data;
  });
}

function lenientList<T>(raw: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const r = schema.safeParse(item);
    return r.success ? [r.data] : [];
  });
}

function settingsFrom(raw: unknown, fallback: Settings): Settings {
  const out: Settings = { ...fallback };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(SETTING_FIELDS) as (keyof Settings)[]) {
    const parsed = SETTING_FIELDS[key]!.safeParse(r[key]);
    if (parsed.success) (out as unknown as Record<string, unknown>)[key] = parsed.data;
  }
  return out;
}

/**
 * Parses an export file into AppData, or throws `ImportError` with a short,
 * user-facing reason. `fallback` supplies settings the file lacks (and the
 * device id, which is never imported).
 */
export function parseImport(raw: unknown, fallback: Settings): AppData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ImportError();
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.plants)) throw new ImportError();
  if (r.schemaVersion != null && r.schemaVersion !== 1) throw new ImportError('unknown version');

  const zones = strictList(r.zones, ZoneSchema, 'spot');
  const plants = strictList(r.plants, PlantSchema, 'plant');
  const profiles = strictList(r.profiles, ProfileSchema, 'care plan');
  const events = strictList(r.events, EventSchema, 'care event');

  const zoneIds = new Set(zones.map((z) => z.id));
  const plantIds = new Set(plants.map((p) => p.id));
  const orphan = plants.find((p) => !zoneIds.has(p.zoneId));
  if (orphan) throw new ImportError(`${orphan.nickname} has no spot`);
  if (new Set(plants.map((p) => p.id)).size !== plants.length) throw new ImportError('duplicate plants');

  const base = emptyAppData(settingsFrom(r.settings, fallback));
  return {
    ...base,
    settings: { ...base.settings, deviceId: fallback.deviceId },
    zones,
    plants,
    // History for plants that aren't in the file is dropped rather than refused.
    profiles: profiles.filter((p) => plantIds.has(p.plantId)),
    events: events.filter((e) => plantIds.has(e.plantId)),
    alerts: lenientList(r.alerts, AlertSchema),
    actionLog: lenientList(r.actionLog, ActionLogSchema) as AppData['actionLog'],
    inbox: lenientList(r.inbox, InboxSchema),
    brief: BriefSchema.safeParse(r.brief).success ? (r.brief as AppData['brief']) : null,
  };
}
