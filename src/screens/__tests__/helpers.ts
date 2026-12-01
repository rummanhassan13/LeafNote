/** Shared test setup for screen tests: in-memory repo, offline weather, mock AI. */
import { createAIClient } from '@/ai';
import type { Placement } from '@/core';
import { createLocalRepo, createMemoryStorage } from '@/data/localRepo';
import { newId } from '@/data/ids';
import type { MeResponse } from '@/backend/contract';
import { SAMPLE_ME, createFakeAccountApi, createFakeSupabase } from '@/backend/client/__tests__/helpers';
import { createDemoSeed } from '@/data/seed';
import { createSyncEngine, createSyncRepo } from '@/data/syncRepo';
import { addPlant, resetAuthForTests, setServices, useAppStore, useAuthStore, useChatStore } from '@/state';
import { createWeatherService } from '@/weather';

export const LISBON = {
  id: 'lisbon',
  label: 'Lisbon, Portugal',
  lat: 38.7,
  lon: -9.1,
  timezone: 'Europe/Lisbon',
  hemisphere: 'north' as const,
};

const offlineFetch = (() => Promise.reject(new Error('offline'))) as never;

export const balcony: Placement = {
  setting: 'balcony',
  window: null,
  sunHours: '6_plus',
  nearby: 'none',
  pot: { size: 'S', material: 'terracotta', drainage: true },
};

export async function bootStore() {
  const storage = createMemoryStorage();
  const ai = createAIClient({ deviceId: 'test-device', fetchImpl: offlineFetch });
  setServices({
    repo: createLocalRepo(storage),
    weather: createWeatherService({ fetchImpl: offlineFetch, storage }),
    ai: () => ai,
  });
  useAppStore.setState({ status: 'idle', data: null, weather: null });
  useChatStore.getState().clear();
  await useAppStore.getState().init();
  await useAppStore
    .getState()
    .updateSettings({ location: LISBON, weatherScenario: 'normal', onboarded: true });
}

/** Adds a basil on the balcony last watered a month ago, so it is due today. */
export async function addThirstyBasil() {
  const { plant } = await addPlant({
    nickname: 'Basil',
    species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
    placement: balcony,
    newZoneName: 'Balcony',
  });
  await useAppStore.getState().run({
    action: 'other',
    label: 'seed history',
    before: null,
    after: null,
    patch: {
      addEvents: [
        {
          id: newId('ev'),
          plantId: plant.id,
          type: 'watered',
          soilReading: 'dry',
          note: null,
          at: new Date(Date.now() - 30 * 86_400_000).toISOString(),
          source: 'user',
        },
      ],
    },
  });
  return plant;
}

/**
 * Like `bootStore`, but with accounts configured: a fake Supabase (no network), the real sync engine and
 * a fake account API. `signedIn` restores a session for ada@example.com before auth init.
 */
export async function bootAccounts(
  opts: { signedIn?: boolean; me?: MeResponse | null; allowGuest?: boolean } = {},
) {
  const storage = createMemoryStorage();
  const sb = createFakeSupabase();
  const local = createLocalRepo(storage, { seed: createDemoSeed });
  const sync = createSyncEngine({
    local,
    storage,
    supabase: sb,
    readPhoto: async () => null,
    debounceMs: 0,
    setTimer: (fn, ms) => (ms <= 0 ? setTimeout(fn, 0) : null),
    clearTimer: (h) => h && clearTimeout(h as ReturnType<typeof setTimeout>),
    log: () => undefined,
  });
  const account = createFakeAccountApi(opts.me === undefined ? SAMPLE_ME : opts.me);
  const ai = createAIClient({ deviceId: 'test-device', fetchImpl: offlineFetch });
  setServices({
    repo: createSyncRepo(local, sync),
    weather: createWeatherService({ fetchImpl: offlineFetch, storage }),
    ai: () => ai,
    backend: {
      supabase: sb,
      sync,
      api: account.api,
      allowGuest: opts.allowGuest ?? true,
      linkBase: () => 'https://leafnote.test',
    },
  });
  resetAuthForTests();
  useAppStore.setState({ status: 'idle', data: null, weather: null });
  useChatStore.getState().clear();
  await useAppStore.getState().init();
  await useAppStore
    .getState()
    .updateSettings({ location: LISBON, weatherScenario: 'normal', onboarded: true });
  const uid = sb.addUser('ada@example.com', 'correct-horse', { display_name: 'Ada' });
  if (opts.signedIn)
    await sb.auth.signInWithPassword({ email: 'ada@example.com', password: 'correct-horse' });
  await useAuthStore.getState().init();
  await settleAccounts(sync);
  return { sb, sync, account, uid, storage };
}

/** Let deferred auth callbacks, the first pull and debounced pushes finish. */
export async function settleAccounts(sync: { whenIdle(): Promise<void> }) {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await sync.whenIdle();
  }
}
