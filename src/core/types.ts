/**
 * Leafnote shared domain contracts.
 *
 * This file is the single source of truth for data shapes shared between the
 * care engine, AI services, weather, data layer, notifications and UI.
 * It must stay free of React / React Native imports so `src/core` can run in
 * Node, Deno or an Edge runtime (Phase 2).
 *
 * Conventions
 * - `ISODateTime` is a full ISO-8601 timestamp (`new Date().toISOString()`).
 * - `ISODate` is a calendar date `YYYY-MM-DD` in the user's location timezone.
 * - Temperatures are always stored in °C, wind in km/h, rain in mm.
 *   Unit conversion happens only at display time.
 */

export type ISODate = string;
export type ISODateTime = string;
export type Id = string;

/* -------------------------------------------------------------------------- */
/* Location & settings                                                         */
/* -------------------------------------------------------------------------- */

export type Hemisphere = 'north' | 'south';

export interface Location {
  id: Id;
  /** City label shown to the user, e.g. "Lisbon, Portugal". */
  label: string;
  /** Rounded to 1 decimal (~11 km). Never store exact coordinates. */
  lat: number;
  lon: number;
  /** IANA timezone, e.g. "Europe/Lisbon". */
  timezone: string;
  hemisphere: Hemisphere;
  country?: string;
}

export type TemperatureUnit = 'C' | 'F';

/** Weather scenario switcher (developer menu). `live` = real Open-Meteo data. */
export type WeatherScenario = 'live' | 'normal' | 'heatwave' | 'storm' | 'cold_snap' | 'dry_air';

export interface Settings {
  onboarded: boolean;
  location: Location | null;
  /** Local time of the morning brief, "HH:mm" 24h. */
  briefTime: string;
  units: TemperatureUnit;
  notificationsEnabled: boolean;
  weatherScenario: WeatherScenario;
  /** Random per-install id; used for server rate limiting only. */
  deviceId: Id;
  /** Colour scheme preference. */
  theme: 'system' | 'light' | 'dark';
}

/* -------------------------------------------------------------------------- */
/* Zones & placement                                                           */
/* -------------------------------------------------------------------------- */

export type Setting = 'indoor' | 'indoor_window' | 'balcony' | 'outdoor_ground' | 'outdoor_pot';

export type WindowDirection = 'N' | 'E' | 'S' | 'W' | 'unsure';
export type WindowDistance = 'sill' | 'within_1m' | 'across_room';
export type SunHours = 'none' | '1_3' | '3_6' | '6_plus';
export type NearbySource = 'ac' | 'heater' | 'none';
export type PotSize = 'S' | 'M' | 'L';
export type PotMaterial = 'plastic' | 'terracotta' | 'ceramic' | 'grow_bag';

export interface PotInfo {
  size: PotSize;
  material: PotMaterial;
  drainage: boolean;
}

/** Answers from the placement quiz. */
export interface Placement {
  setting: Setting;
  /** Only meaningful for `indoor_window` (and optionally `indoor`). */
  window: { direction: WindowDirection; distance: WindowDistance } | null;
  sunHours: SunHours;
  nearby: NearbySource;
  /** `null` for plants in the ground. */
  pot: PotInfo | null;
}

export interface Zone {
  id: Id;
  name: string;
  defaultSetting: Setting;
  createdAt: ISODateTime;
}

/* -------------------------------------------------------------------------- */
/* Plants & profiles                                                           */
/* -------------------------------------------------------------------------- */

export interface SpeciesRef {
  commonName: string;
  scientificName: string;
  /** Where the species name came from. */
  source: 'ai' | 'user';
}

/**
 * Photo URIs may be:
 * - `seed:<key>` → bundled demo photo resolved by the UI layer
 * - `file://…`   → native document directory
 * - `data:image/jpeg;base64,…` → web (stored inline)
 */
export type PhotoUri = string;

export interface Plant {
  id: Id;
  nickname: string;
  species: SpeciesRef;
  zoneId: Id;
  placement: Placement;
  photoUris: PhotoUri[];
  createdAt: ISODateTime;
  status: 'active' | 'archived';
}

export type LightNeed = 'low' | 'medium' | 'bright_indirect' | 'full_sun';
export type Level = 'low' | 'medium' | 'high';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface CommonProblem {
  symptom: string;
  likelyCause: string;
  fix: string;
}

/** AI-generated care profile for a plant in its spot. Versioned: regenerate → new version. */
export interface PlantProfile {
  id: Id;
  plantId: Id;
  /** 1-based, increments on regenerate. The highest version is current. */
  version: number;
  commonName: string;
  scientificName: string;
  /** 0..1 */
  confidence: number;
  /** One or two sentences about this plant in this exact spot. */
  summary: string;
  lightNeed: LightNeed;
  idealTempC: { min: number; max: number };
  humidityNeed: Level;
  droughtTolerance: Level;
  rotRisk: Level;
  baseWaterIntervalDays: Record<Season, number>;
  /** e.g. "Finger test: water when the top 2 cm are dry." */
  checkMethod: string;
  /** e.g. "Water slowly until it drains from the bottom; empty the saucer." */
  waterAmountHint: string;
  fertilizeEveryDays: number;
  /** Months (1–12) of the growing season in the user's hemisphere. */
  growingSeasonMonths: number[];
  repotEveryMonths: number;
  rotateEveryDays: number;
  toxicToPets: boolean;
  /** 3–5 tips specific to this placement. */
  placementTips: string[];
  commonProblems: CommonProblem[];
  generatedAt: ISODateTime;
  /** Model id or "mock". */
  model: string;
}

/* -------------------------------------------------------------------------- */
/* Care events                                                                 */
/* -------------------------------------------------------------------------- */

export type CareEventType =
  | 'watered'
  | 'checked'
  | 'fertilized'
  | 'rotated'
  | 'repotted'
  | 'moved'
  | 'photo'
  | 'rain_credit'
  | 'snoozed';

export type SoilReading = 'bone_dry' | 'dry' | 'slightly_damp' | 'still_wet';

export interface CareEvent {
  id: Id;
  plantId: Id;
  type: CareEventType;
  soilReading: SoilReading | null;
  note: string | null;
  at: ISODateTime;
  source: 'user' | 'assistant' | 'auto';
  /** For `snoozed`: number of days snoozed. For `moved`: unused. */
  days?: number;
}

/* -------------------------------------------------------------------------- */
/* Weather (engine input)                                                      */
/* -------------------------------------------------------------------------- */

export interface WeatherDay {
  date: ISODate;
  tempMaxC: number;
  tempMinC: number;
  precipMm: number;
  /** 0..100 */
  precipProbPct: number;
  windGustMaxKmh: number;
  uvIndexMax: number;
  /** FAO reference evapotranspiration, mm/day. */
  et0Mm: number;
  /** 0..100 */
  humidityMeanPct: number;
  /** WMO weather code, used only for display icons. */
  weatherCode?: number;
}

export interface WeatherSnapshot {
  /** Rounded "lat,lon" key, e.g. "38.7,-9.1". */
  locationKey: string;
  fetchedAt: ISODateTime;
  source: 'open-meteo' | 'scenario' | 'fixture';
  scenario: WeatherScenario;
  timezone: string;
  /** "Today" in the location timezone. */
  today: ISODate;
  /**
   * Daily rows sorted ascending. Contains the 3 past days, today and at least
   * the next 3 days (Open-Meteo `past_days=3&forecast_days=7`).
   */
  daily: WeatherDay[];
  /** Observed precipitation over the last 24 hours (mm). */
  rainLast24hMm: number;
  /** Forecast precipitation in the next 12 hours. */
  rainNext12h: { mm: number; probabilityPct: number };
  current: { tempC: number; humidityPct: number; weatherCode?: number } | null;
}

/* -------------------------------------------------------------------------- */
/* Derived schedule                                                            */
/* -------------------------------------------------------------------------- */

export type ReminderType = 'water' | 'check';

export type ScheduleStatus =
  /** Not due yet. */
  | 'ok'
  /** Due today. */
  | 'due'
  /** Past due. */
  | 'overdue'
  /** Would be due, but rain is forecast; pushed by a day. */
  | 'postponed'
  /** Last reading was still wet; re-check scheduled. */
  | 'recheck'
  /** Snoozed by the user. */
  | 'snoozed';

export interface ScheduleReason {
  code:
    | 'base_season'
    | 'learned'
    | 'weather_hot_dry'
    | 'weather_cool_humid'
    | 'heat_spike'
    | 'rain_credit'
    | 'rain_postpone'
    | 'still_wet'
    | 'snoozed'
    | 'no_history'
    | 'clamped'
    | 'check_type';
  /** Human, short, e.g. "Hot, dry week on the balcony → 2 days sooner". */
  text: string;
  effect: 'sooner' | 'later' | 'neutral';
}

/** Derived from profile + events + weather. Never edited by hand. */
export interface PlantSchedule {
  plantId: Id;
  nextWaterAt: ISODateTime;
  reminderType: ReminderType;
  status: ScheduleStatus;
  /** Whole days from today (local) to nextWaterAt; negative when overdue. */
  dueInDays: number;
  season: Season;
  baseIntervalDays: number;
  learnedFactor: number;
  weatherFactor: number;
  /** Final clamped interval in days. */
  intervalDays: number;
  /** Last `watered` or `rain_credit` event, if any. */
  lastWateredAt: ISODateTime | null;
  explanation: ScheduleReason[];
}

/* -------------------------------------------------------------------------- */
/* Alerts                                                                      */
/* -------------------------------------------------------------------------- */

export type AlertType = 'heatwave' | 'heavy_rain' | 'strong_wind' | 'cold_snap' | 'dry_air' | 'high_uv';
export type AlertSeverity = 'info' | 'warning' | 'severe';

/** Raw rule output before copywriting / persistence. One per type per zone per day. */
export interface AlertHit {
  type: AlertType;
  severity: AlertSeverity;
  zoneId: Id;
  plantIds: Id[];
  validFor: ISODate;
  /** The measured value that triggered it, e.g. { label: 'Max', value: 37, unit: '°C' }. */
  metric: { label: string; value: number; unit: string };
}

export interface Alert {
  /** Deterministic: `${type}:${zoneId}:${validFor}` so re-computation dedupes. */
  id: Id;
  type: AlertType;
  severity: AlertSeverity;
  zoneIds: Id[];
  plantIds: Id[];
  validFor: ISODate;
  /** Headline, e.g. "Heatwave on the balcony". */
  title: string;
  /** One or two sentences. */
  message: string;
  /** Short imperative advice lines. */
  advice: string[];
  /** Optional per-plant advice keyed by plantId. */
  perPlantAdvice: Record<Id, string>;
  metric: { label: string; value: number; unit: string };
  copySource: 'ai' | 'template';
  dismissedAt: ISODateTime | null;
}

/* -------------------------------------------------------------------------- */
/* Brief                                                                       */
/* -------------------------------------------------------------------------- */

export interface BriefItem {
  plantId: Id;
  /** water/check = act today; skip = deliberately not today; recheck = still wet. */
  kind: 'water' | 'check' | 'skip' | 'recheck';
  /** Human "because…" reason. */
  reason: string;
}

/** Engine output fed to the copywriter (AI or template). */
export interface BriefInput {
  date: ISODate;
  locationLabel: string;
  /** e.g. "31°/22°, dry, UV 9". */
  weatherSummary: string;
  items: BriefItem[];
  alerts: Pick<Alert, 'type' | 'severity' | 'zoneIds' | 'plantIds' | 'title'>[];
  /** plantId → nickname, zone name & species, so copy can be specific. */
  plants: Record<Id, { nickname: string; commonName: string; zoneName: string }>;
}

export interface Brief {
  date: ISODate;
  /** Short editorial headline, e.g. "A hot one on the balcony." */
  headline: string;
  /** 2–4 warm, specific sentences. */
  sentences: string[];
  items: BriefItem[];
  generatedBy: 'ai' | 'template';
  generatedAt: ISODateTime;
}

/* -------------------------------------------------------------------------- */
/* Mood                                                                        */
/* -------------------------------------------------------------------------- */

export type PlantMood = 'thriving' | 'thirsty' | 'soggy' | 'stressed';

/* -------------------------------------------------------------------------- */
/* Assistant actions, undo & inbox                                             */
/* -------------------------------------------------------------------------- */

/**
 * Actions proposed by the assistant (server) and applied by the client.
 * The server never mutates data in the prototype.
 */
export type ProposedAction =
  | {
      kind: 'logCare';
      plantIds: Id[];
      eventType: Exclude<CareEventType, 'rain_credit' | 'snoozed' | 'moved'>;
      soilReading?: SoilReading;
      note?: string;
    }
  | {
      kind: 'movePlant';
      plantId: Id;
      /** Existing zone id, or a new zone name to create. */
      toZoneId?: Id;
      toZoneName?: string;
      placement?: Partial<Placement>;
    }
  | { kind: 'updatePlacement'; plantId: Id; placement: Partial<Placement> }
  | { kind: 'snooze'; plantIds: Id[]; days: number }
  | { kind: 'regenerateProfile'; plantId: Id };

/**
 * A reversible set of changes to the local store. `ActionLog.undo` holds the
 * inverse patch so any action can be undone with `repo.applyPatch(log.undo)`.
 */
export interface RepoPatch {
  upsertPlants?: Plant[];
  deletePlantIds?: Id[];
  upsertZones?: Zone[];
  deleteZoneIds?: Id[];
  addEvents?: CareEvent[];
  deleteEventIds?: Id[];
  upsertProfiles?: PlantProfile[];
  deleteProfileIds?: Id[];
}

export interface ActionLog {
  id: Id;
  action: ProposedAction['kind'] | 'quickWater' | 'quickCheck' | 'quickSnooze' | 'import' | 'other';
  /** Receipt text, e.g. "Logged watering for 3 balcony plants". */
  label: string;
  /** Short human descriptions of state before/after (for the receipt). */
  before: string | null;
  after: string | null;
  /** Patch that reverts this action. */
  undo: RepoPatch;
  at: ISODateTime;
  undoneAt: ISODateTime | null;
}

/** In-app notification inbox (web, and a log on native). */
export interface InboxItem {
  id: Id;
  kind: 'brief' | 'reminder' | 'alert';
  title: string;
  body: string;
  plantIds: Id[];
  at: ISODateTime;
  readAt: ISODateTime | null;
}

/* -------------------------------------------------------------------------- */
/* Whole-store snapshot (export / import / in-memory state)                    */
/* -------------------------------------------------------------------------- */

export interface AppData {
  schemaVersion: 1;
  settings: Settings;
  zones: Zone[];
  plants: Plant[];
  profiles: PlantProfile[];
  events: CareEvent[];
  alerts: Alert[];
  actionLog: ActionLog[];
  inbox: InboxItem[];
  /** Last composed brief, cached per day. */
  brief: Brief | null;
}
