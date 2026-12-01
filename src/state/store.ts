/**
 * App state: the single Zustand store screens read from. It mirrors the Repo
 * snapshot, holds the current weather, and exposes intent-level actions
 * (water, check, snooze, move, undo…) that build operations in `src/data`,
 * persist them through the Repo and return the ActionLog for receipts.
 */
import { create } from 'zustand';

import type {
  ActionLog,
  AppData,
  CareEvent,
  Id,
  Location,
  ProposedAction,
  Settings,
  SoilReading,
  WeatherSnapshot,
} from '@/core/types';
import {
  finalizeOperation,
  logCareOp,
  movePlantOp,
  proposedActionOp,
  setSoilReadingOp,
  type Operation,
} from '@/data/actions';
import { parseImport } from '@/data/importValidate';
import { applyPatchToData } from '@/data/patch';

import { getServices } from './services';

export interface WeatherState {
  snapshot: WeatherSnapshot;
  stale: boolean;
  error?: string;
}

export interface OperationResult {
  log: ActionLog;
  /** Ids of care events created by this operation, if any. */
  eventIds: Id[];
  regeneratePlantId?: Id;
}

export interface AppState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  data: AppData | null;
  weather: WeatherState | null;
  weatherLoading: boolean;
  /** Bumped every minute so derived "today" values stay fresh. */
  clock: number;

  init(): Promise<void>;
  tick(): void;
  refreshWeather(opts?: { force?: boolean }): Promise<void>;

  updateSettings(patch: Partial<Settings>): Promise<void>;
  setLocation(location: Location): Promise<void>;

  /** Apply an operation, persist, log it for Undo. */
  run(op: Operation, extraEventIds?: Id[]): Promise<OperationResult>;
  undo(logId: Id): Promise<boolean>;

  water(
    plantIds: Id[],
    opts?: { soilReading?: SoilReading; source?: CareEvent['source'] },
  ): Promise<OperationResult>;
  /** Soil check from a "check" reminder. still_wet logs a check; anything else logs a check that asks for water. */
  checkSoil(plantId: Id, reading: SoilReading): Promise<OperationResult>;
  setSoilReading(eventId: Id, reading: SoilReading): Promise<void>;
  snooze(plantIds: Id[], days: number): Promise<OperationResult>;
  logCare(plantIds: Id[], type: CareEvent['type'], note?: string): Promise<OperationResult>;
  movePlant(input: { plantId: Id; toZoneId?: Id; toZoneName?: string }): Promise<OperationResult | null>;
  applyProposedAction(action: ProposedAction): Promise<OperationResult | null>;
  dismissAlert(id: Id): Promise<void>;
  markInboxRead(ids: Id[]): Promise<void>;

  persistRainCredits(events: CareEvent[]): Promise<void>;

  /** Replace plant data with the demo seed; sets `fallbackLocation` if none is set yet. */
  loadDemo(fallbackLocation?: Location): Promise<void>;
  /** Wipe everything back to first run. */
  resetAll(): Promise<void>;
  exportData(): Promise<AppData>;
  /** Import a previously exported JSON bundle (validated loosely). */
  importData(raw: unknown): Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => {
  const repo = () => getServices().repo;
  const now = () => new Date();

  const sync = async () => {
    set({ data: await repo().snapshot() });
  };

  return {
    status: 'idle',
    error: null,
    data: null,
    weather: null,
    weatherLoading: false,
    clock: Date.now(),

    async init() {
      if (get().status === 'loading' || get().status === 'ready') return;
      set({ status: 'loading' });
      try {
        const data = await repo().init();
        repo().subscribe((d) => set({ data: d }));
        set({ data, status: 'ready' });
        void get().refreshWeather();
      } catch (e) {
        set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    },

    tick() {
      set({ clock: Date.now() });
    },

    async refreshWeather(opts) {
      const data = get().data;
      const location = data?.settings.location;
      if (!data || !location) {
        set({ weather: null });
        return;
      }
      set({ weatherLoading: true });
      try {
        const res = await getServices().weather.getWeather(location, data.settings.weatherScenario, opts);
        set({ weather: res });
      } finally {
        set({ weatherLoading: false });
      }
    },

    async updateSettings(patch) {
      const prev = get().data?.settings;
      await repo().updateSettings(patch);
      await sync();
      const weatherChanged =
        patch.weatherScenario !== undefined && patch.weatherScenario !== prev?.weatherScenario;
      if (weatherChanged || patch.location !== undefined) await get().refreshWeather();
    },

    async setLocation(location) {
      await get().updateSettings({ location });
    },

    async run(op, extraEventIds = []) {
      const before = await repo().snapshot();
      const log = finalizeOperation(before, op, now());
      await repo().applyPatch(op.patch);
      await repo().addActionLog(log);
      await sync();
      const eventIds = [...(op.patch.addEvents ?? []).map((e) => e.id), ...extraEventIds];
      return { log, eventIds, regeneratePlantId: op.regeneratePlantId };
    },

    async undo(logId) {
      const data = await repo().snapshot();
      const log = data.actionLog.find((l) => l.id === logId);
      if (!log || log.undoneAt) return false;
      await repo().applyPatch(log.undo);
      await repo().markUndone(logId);
      await sync();
      return true;
    },

    async water(plantIds, opts) {
      const data = await repo().snapshot();
      const op = logCareOp(
        data,
        { plantIds, type: 'watered', soilReading: opts?.soilReading ?? null, source: opts?.source ?? 'user' },
        now(),
      );
      return get().run(op);
    },

    async checkSoil(plantId, reading) {
      const data = await repo().snapshot();
      const op = logCareOp(
        data,
        { plantIds: [plantId], type: 'checked', soilReading: reading, source: 'user' },
        now(),
      );
      return get().run(op);
    },

    async setSoilReading(eventId, reading) {
      const data = await repo().snapshot();
      const op = setSoilReadingOp(data, eventId, reading);
      if (!op) return;
      // Folded into the original action's receipt: not separately undoable.
      await repo().applyPatch(op.patch);
      await sync();
    },

    async snooze(plantIds, days) {
      const data = await repo().snapshot();
      const op = logCareOp(data, { plantIds, type: 'snoozed', days, source: 'user' }, now());
      return get().run(op);
    },

    async logCare(plantIds, type, note) {
      const data = await repo().snapshot();
      const op = logCareOp(data, { plantIds, type, note: note ?? null, source: 'user' }, now());
      return get().run(op);
    },

    async movePlant(input) {
      const data = await repo().snapshot();
      const op = movePlantOp(data, input, now());
      return op ? get().run(op) : null;
    },

    async applyProposedAction(action) {
      const data = await repo().snapshot();
      const op = proposedActionOp(data, action, now());
      return op ? get().run(op) : null;
    },

    async markInboxRead(ids) {
      if (!ids.length) return;
      await repo().markInboxRead(ids);
      await sync();
    },

    async dismissAlert(id) {
      await repo().dismissAlert(id);
      await sync();
    },

    async loadDemo(fallbackLocation) {
      await repo().loadDemo();
      const settings = (await repo().snapshot()).settings;
      if (!settings.location && fallbackLocation) await repo().updateSettings({ location: fallbackLocation });
      await repo().updateSettings({ onboarded: true });
      await sync();
      await get().refreshWeather();
    },

    async resetAll() {
      await repo().reset();
      set({ weather: null });
      await sync();
    },

    async exportData() {
      return repo().exportAll();
    },

    async importData(raw) {
      // Throws ImportError (user-facing message) before anything is replaced.
      const parsed = parseImport(raw, (await repo().snapshot()).settings);
      await repo().importAll(parsed);
      await sync();
      await get().refreshWeather();
    },

    async persistRainCredits(events) {
      if (!events.length) return;
      const data = await repo().snapshot();
      const existing = new Set(data.events.map((e) => e.id));
      const fresh = events.filter((e) => !existing.has(e.id));
      if (fresh.length) await repo().addEvents(fresh);
    },
  };
});

/** Preview what data looks like after an operation without persisting it. */
export function previewOperation(data: AppData, op: Operation): AppData {
  return applyPatchToData(data, op.patch);
}
