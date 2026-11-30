/**
 * Local-first Repo implementation. Persists each collection under its own key
 * in an AsyncStorage-compatible store (AsyncStorage on native, localStorage on
 * web). Keeps an in-memory snapshot and notifies subscribers on every change.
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
import { defaultSettings, emptyAppData, normalizeAppData } from './defaults';
import { applyPatchToData } from './patch';
import type { Repo, RepoListener } from './repo';

export interface KVStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type SeedFn = (
  now: Date,
  settings: Settings,
) => Pick<AppData, 'zones' | 'plants' | 'profiles' | 'events'>;

const PREFIX = 'leafnote.v1.';
type Collection = Exclude<keyof AppData, 'schemaVersion'>;
const COLLECTIONS: Collection[] = [
  'settings',
  'zones',
  'plants',
  'profiles',
  'events',
  'alerts',
  'actionLog',
  'inbox',
  'brief',
];
const MAX_ACTION_LOG = 100;
const MAX_INBOX = 100;

export function createLocalRepo(storage: KVStorage, opts: { seed?: SeedFn; now?: () => Date } = {}): Repo {
  let data: AppData | null = null;
  let initPromise: Promise<AppData> | null = null;
  const listeners = new Set<RepoListener>();
  const now = opts.now ?? (() => new Date());
  // Serialise writes so rapid updates never interleave.
  let writeChain: Promise<void> = Promise.resolve();

  async function load(): Promise<AppData> {
    const entries = await Promise.all(
      COLLECTIONS.map(async (c) => [c, await storage.getItem(PREFIX + c)] as const),
    );
    const raw: Record<string, unknown> = {};
    for (const [c, v] of entries) {
      if (v == null) continue;
      try {
        raw[c] = JSON.parse(v);
      } catch {
        // Corrupt entry: ignore and fall back to defaults for that collection.
      }
    }
    const hasSettings = raw.settings != null;
    const d = normalizeAppData(raw, defaultSettings());
    if (!hasSettings) await storage.setItem(PREFIX + 'settings', JSON.stringify(d.settings));
    return d;
  }

  function current(): AppData {
    if (!data) throw new Error('Repo used before init()');
    return data;
  }

  async function commit(next: AppData, changed: Collection[]): Promise<void> {
    data = next;
    const snapshot = next;
    listeners.forEach((l) => l(snapshot));
    writeChain = writeChain
      .then(() =>
        Promise.all(changed.map((c) => storage.setItem(PREFIX + c, JSON.stringify(snapshot[c])))).then(
          () => undefined,
        ),
      )
      .catch((e) => {
        console.warn('[leafnote] failed to persist', e);
      });
    await writeChain;
  }

  const repo: Repo = {
    init() {
      if (!initPromise) initPromise = load().then((d) => (data = d));
      return initPromise;
    },
    async snapshot() {
      return current();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async getSettings() {
      return current().settings;
    },
    async updateSettings(patch) {
      const d = current();
      const settings = { ...d.settings, ...patch };
      await commit({ ...d, settings }, ['settings']);
      return settings;
    },

    async listZones() {
      return current().zones;
    },
    async upsertZone(zone: Zone) {
      const d = current();
      await commit(applyPatchToData(d, { upsertZones: [zone] }), ['zones']);
      return zone;
    },
    async deleteZone(id: Id) {
      const d = current();
      await commit(applyPatchToData(d, { deleteZoneIds: [id] }), ['zones']);
    },

    async listPlants(o) {
      const plants = current().plants;
      return o?.includeArchived ? plants : plants.filter((p) => p.status === 'active');
    },
    async getPlant(id) {
      return current().plants.find((p) => p.id === id) ?? null;
    },
    async upsertPlant(plant: Plant) {
      await commit(applyPatchToData(current(), { upsertPlants: [plant] }), ['plants']);
      return plant;
    },
    async archivePlant(id) {
      const d = current();
      const plant = d.plants.find((p) => p.id === id);
      if (!plant) return;
      await commit(applyPatchToData(d, { upsertPlants: [{ ...plant, status: 'archived' }] }), ['plants']);
    },

    async getProfile(plantId) {
      return latestProfile(current().profiles, plantId);
    },
    async listProfiles(plantId) {
      return current()
        .profiles.filter((p) => p.plantId === plantId)
        .sort((a, b) => b.version - a.version);
    },
    async saveProfile(profile: PlantProfile) {
      await commit(applyPatchToData(current(), { upsertProfiles: [profile] }), ['profiles']);
      return profile;
    },

    async listEvents(o) {
      let events = current().events;
      if (o?.plantId) events = events.filter((e) => e.plantId === o.plantId);
      if (o?.since) events = events.filter((e) => e.at >= o.since!);
      return [...events].sort((a, b) => (a.at < b.at ? 1 : -1));
    },
    async addEvents(events: CareEvent[]) {
      if (!events.length) return;
      await commit(applyPatchToData(current(), { addEvents: events }), ['events']);
    },
    async deleteEvents(ids: Id[]) {
      if (!ids.length) return;
      await commit(applyPatchToData(current(), { deleteEventIds: ids }), ['events']);
    },

    async listAlerts(o) {
      const alerts = current().alerts;
      return o?.validFor ? alerts.filter((a) => a.validFor === o.validFor) : alerts;
    },
    async saveAlerts(alerts: Alert[], days: ISODate[]) {
      const d = current();
      const daySet = new Set(days);
      const prevById = new Map(d.alerts.map((a) => [a.id, a] as const));
      const merged = alerts.map((a) => ({
        ...a,
        dismissedAt: a.dismissedAt ?? prevById.get(a.id)?.dismissedAt ?? null,
      }));
      const kept = d.alerts.filter((a) => !daySet.has(a.validFor) && !merged.some((m) => m.id === a.id));
      await commit({ ...d, alerts: [...kept, ...merged] }, ['alerts']);
    },
    async dismissAlert(id) {
      const d = current();
      const at = now().toISOString();
      await commit({ ...d, alerts: d.alerts.map((a) => (a.id === id ? { ...a, dismissedAt: at } : a)) }, [
        'alerts',
      ]);
    },

    async getBrief() {
      return current().brief;
    },
    async saveBrief(brief: Brief) {
      await commit({ ...current(), brief }, ['brief']);
    },

    async listActionLog(limit = 20) {
      return [...current().actionLog].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
    },
    async addActionLog(entry: ActionLog) {
      const d = current();
      const actionLog = [...d.actionLog, entry].slice(-MAX_ACTION_LOG);
      await commit({ ...d, actionLog }, ['actionLog']);
    },
    async markUndone(id) {
      const d = current();
      const at = now().toISOString();
      await commit({ ...d, actionLog: d.actionLog.map((l) => (l.id === id ? { ...l, undoneAt: at } : l)) }, [
        'actionLog',
      ]);
    },

    async listInbox() {
      return [...current().inbox].sort((a, b) => (a.at < b.at ? 1 : -1));
    },
    async addInbox(items: InboxItem[]) {
      if (!items.length) return;
      const d = current();
      const ids = new Set(items.map((i) => i.id));
      const inbox = [...d.inbox.filter((i) => !ids.has(i.id)), ...items].slice(-MAX_INBOX);
      await commit({ ...d, inbox }, ['inbox']);
    },
    async markInboxRead(ids) {
      const d = current();
      const set = new Set(ids);
      const at = now().toISOString();
      await commit(
        { ...d, inbox: d.inbox.map((i) => (set.has(i.id) && !i.readAt ? { ...i, readAt: at } : i)) },
        ['inbox'],
      );
    },

    async applyPatch(patch: RepoPatch) {
      const changed: Collection[] = [];
      if (patch.upsertPlants?.length || patch.deletePlantIds?.length) changed.push('plants');
      if (patch.upsertZones?.length || patch.deleteZoneIds?.length) changed.push('zones');
      if (patch.addEvents?.length || patch.deleteEventIds?.length) changed.push('events');
      if (patch.upsertProfiles?.length || patch.deleteProfileIds?.length) changed.push('profiles');
      if (!changed.length) return;
      await commit(applyPatchToData(current(), patch), changed);
    },

    async exportAll() {
      return current();
    },
    async importAll(raw: AppData) {
      const d = current();
      // Keep this device's id; everything else comes from the file.
      const next = normalizeAppData(raw, d.settings);
      next.settings = { ...next.settings, deviceId: d.settings.deviceId };
      await commit(next, COLLECTIONS);
    },
    async reset() {
      const d = current();
      await commit(emptyAppData(defaultSettings(d.settings.deviceId)), COLLECTIONS);
    },
    async loadDemo() {
      const d = current();
      if (!opts.seed) throw new Error('No demo seed configured');
      const seeded = opts.seed(now(), d.settings);
      await commit(
        {
          ...d,
          ...seeded,
          alerts: [],
          actionLog: [],
          inbox: [],
          brief: null,
        },
        COLLECTIONS,
      );
    },
  };
  return repo;
}

export function latestProfile(profiles: PlantProfile[], plantId: Id): PlantProfile | null {
  let best: PlantProfile | null = null;
  for (const p of profiles) if (p.plantId === plantId && (!best || p.version > best.version)) best = p;
  return best;
}

/** In-memory KV store for tests and SSR. */
export function createMemoryStorage(initial: Record<string, string> = {}): KVStorage & {
  dump(): Record<string, string>;
} {
  const m = new Map(Object.entries(initial));
  return {
    async getItem(k) {
      return m.has(k) ? m.get(k)! : null;
    },
    async setItem(k, v) {
      m.set(k, v);
    },
    async removeItem(k) {
      m.delete(k);
    },
    dump() {
      return Object.fromEntries(m);
    },
  };
}
