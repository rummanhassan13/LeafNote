/**
 * Service container. Production wiring uses AsyncStorage (localStorage on web)
 * and the real network; tests call `setServices` with in-memory fakes.
 *
 * With Supabase configured (EXPO_PUBLIC_SUPABASE_URL + key), `repo` is the sync repo (the local repo
 * followed by the cloud sync engine) and `backend` is set; otherwise `repo` is the plain local repo and
 * `backend` is null, which keeps every account surface hidden.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import type { AIClient } from '@/ai';
import { getAIClient, getApiBaseUrl } from '@/ai/fetch';
import { createAccountApi, type AccountApi } from '@/backend/client/api';
import { getSupabase, isGuestAllowed } from '@/backend/client/supabase';
import type { SupabaseLike } from '@/backend/client/types';
import { createLocalRepo, type KVStorage, type SeedFn } from '@/data/localRepo';
import { readLocalPhoto } from '@/data/photoUpload';
import type { Repo } from '@/data/repo';
import { createSyncEngine, createSyncRepo, type SyncEngine } from '@/data/syncRepo';
import { createWeatherService, type WeatherService } from '@/weather';

/** Accounts + cloud sync (present only when Supabase is configured). */
export interface Backend {
  supabase: SupabaseLike;
  sync: SyncEngine;
  api: AccountApi;
  /** False when EXPO_PUBLIC_ALLOW_GUEST is "0": an account is required. */
  allowGuest: boolean;
  /** Base URL (web origin) that email links (confirm, reset) should open, or null to use the Site URL. */
  linkBase(): string | null;
}

export interface Services {
  repo: Repo;
  weather: WeatherService;
  /** AI client for this device (falls back to the local mock when the server is unreachable). */
  ai(deviceId: string): AIClient;
  /** Null/absent = local-only app (no Supabase env). */
  backend?: Backend | null;
}

let services: Services | null = null;
let seedFn: SeedFn | undefined;

/** Register the demo seed (kept separate so the seed can import AI mocks lazily). */
export function registerSeed(fn: SeedFn): void {
  seedFn = fn;
}

function createDefaultServices(): Services {
  const storage: KVStorage = {
    getItem: (k) => AsyncStorage.getItem(k),
    setItem: (k, v) => AsyncStorage.setItem(k, v),
    removeItem: (k) => AsyncStorage.removeItem(k),
  };
  const local = createLocalRepo(storage, { seed: (now, settings) => requireSeed()(now, settings) });
  const weather = createWeatherService({ fetchImpl: (input, init) => fetch(input, init), storage });
  const supabase = getSupabase();
  if (!supabase) return { repo: local, weather, ai: getAIClient, backend: null };

  const sync = createSyncEngine({
    local,
    storage,
    supabase,
    readPhoto: readLocalPhoto,
    listenOnline: (cb) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return () => undefined;
      window.addEventListener('online', cb);
      return () => window.removeEventListener('online', cb);
    },
  });
  return {
    repo: createSyncRepo(local, sync),
    weather,
    ai: getAIClient,
    backend: {
      supabase,
      sync,
      api: createAccountApi({
        baseUrl: getApiBaseUrl,
        fetchImpl: (url, init) => globalThis.fetch(url, init),
      }),
      allowGuest: isGuestAllowed(),
      linkBase: () => {
        if (Platform.OS === 'web') return typeof window === 'undefined' ? null : window.location.origin;
        const base = getApiBaseUrl();
        return /^https:\/\//.test(base) ? base : null;
      },
    },
  };
}

function requireSeed(): SeedFn {
  if (!seedFn) throw new Error('Demo seed not registered');
  return seedFn;
}

export function getServices(): Services {
  if (!services) services = createDefaultServices();
  return services;
}

export function setServices(next: Services | null): void {
  services = next;
}
