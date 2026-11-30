/**
 * Service container. Production wiring uses AsyncStorage (localStorage on web)
 * and the real network; tests call `setServices` with in-memory fakes.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AIClient } from '@/ai';
import { getAIClient } from '@/ai/fetch';
import { createLocalRepo, type KVStorage, type SeedFn } from '@/data/localRepo';
import type { Repo } from '@/data/repo';
import { createWeatherService, type WeatherService } from '@/weather';

export interface Services {
  repo: Repo;
  weather: WeatherService;
  /** AI client for this device (falls back to the local mock when the server is unreachable). */
  ai(deviceId: string): AIClient;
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
  return {
    repo: createLocalRepo(storage, { seed: (now, settings) => requireSeed()(now, settings) }),
    weather: createWeatherService({ fetchImpl: (input, init) => fetch(input, init), storage }),
    ai: getAIClient,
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
