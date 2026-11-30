import type { AppData, Settings } from '@/core/types';
import { newId } from './ids';

export const SCHEMA_VERSION = 1 as const;

export function defaultSettings(deviceId: string = newId('dev')): Settings {
  return {
    onboarded: false,
    location: null,
    briefTime: '08:00',
    units: 'C',
    notificationsEnabled: false,
    weatherScenario: 'live',
    deviceId,
    theme: 'system',
  };
}

export function emptyAppData(settings: Settings = defaultSettings()): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings,
    zones: [],
    plants: [],
    profiles: [],
    events: [],
    alerts: [],
    actionLog: [],
    inbox: [],
    brief: null,
  };
}

/** Defensive normalisation for imported / persisted data from older or hand-edited files. */
export function normalizeAppData(raw: unknown, fallbackSettings?: Settings): AppData {
  const base = emptyAppData(fallbackSettings);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AppData>;
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { ...base.settings, ...(r.settings ?? {}) },
    zones: arr(r.zones),
    plants: arr(r.plants),
    profiles: arr(r.profiles),
    events: arr(r.events),
    alerts: arr(r.alerts),
    actionLog: arr(r.actionLog),
    inbox: arr(r.inbox),
    brief: r.brief ?? null,
  };
}
