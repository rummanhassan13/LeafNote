/**
 * Repository interface. Screens and stores talk to data ONLY through this
 * interface so Phase 2 can swap the local (AsyncStorage) implementation for
 * Supabase without touching UI code.
 *
 * All methods are async. Implementations must be safe to call before `init()`
 * resolves only after awaiting it; callers always `await repo.init()` once.
 */
import type {
  ActionLog,
  Alert,
  AppData,
  Brief,
  CareEvent,
  Id,
  InboxItem,
  ISODate,
  Plant,
  PlantProfile,
  RepoPatch,
  Settings,
  Zone,
} from '@/core/types';

export type RepoListener = (data: AppData) => void;

export interface Repo {
  /** Load persisted data (or defaults). Idempotent. */
  init(): Promise<AppData>;
  /** Current full snapshot (after init). */
  snapshot(): Promise<AppData>;
  /** Subscribe to any change. Returns an unsubscribe function. */
  subscribe(listener: RepoListener): () => void;

  // Settings
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;

  // Zones
  listZones(): Promise<Zone[]>;
  upsertZone(zone: Zone): Promise<Zone>;
  deleteZone(id: Id): Promise<void>;

  // Plants
  listPlants(opts?: { includeArchived?: boolean }): Promise<Plant[]>;
  getPlant(id: Id): Promise<Plant | null>;
  upsertPlant(plant: Plant): Promise<Plant>;
  archivePlant(id: Id): Promise<void>;

  // Profiles (versioned)
  getProfile(plantId: Id): Promise<PlantProfile | null>;
  listProfiles(plantId: Id): Promise<PlantProfile[]>;
  saveProfile(profile: PlantProfile): Promise<PlantProfile>;

  // Care events
  listEvents(opts?: { plantId?: Id; since?: string }): Promise<CareEvent[]>;
  addEvents(events: CareEvent[]): Promise<void>;
  deleteEvents(ids: Id[]): Promise<void>;

  // Alerts
  listAlerts(opts?: { validFor?: ISODate }): Promise<Alert[]>;
  /** Replace alerts for the given days with this set (keeps dismissedAt for matching ids). */
  saveAlerts(alerts: Alert[], days: ISODate[]): Promise<void>;
  dismissAlert(id: Id): Promise<void>;

  // Brief cache
  getBrief(): Promise<Brief | null>;
  saveBrief(brief: Brief): Promise<void>;

  // Undo log
  listActionLog(limit?: number): Promise<ActionLog[]>;
  addActionLog(entry: ActionLog): Promise<void>;
  markUndone(id: Id): Promise<void>;

  // Inbox (web notifications)
  listInbox(): Promise<InboxItem[]>;
  addInbox(items: InboxItem[]): Promise<void>;
  markInboxRead(ids: Id[]): Promise<void>;

  /** Apply a batch of changes atomically (used by assistant actions & undo). */
  applyPatch(patch: RepoPatch): Promise<void>;

  // Bulk
  exportAll(): Promise<AppData>;
  importAll(data: AppData): Promise<void>;
  /** Wipe everything back to first-run defaults. */
  reset(): Promise<void>;
  /** Replace all plant data with the demo seed (keeps settings.location if set). */
  loadDemo(): Promise<void>;
}
