/** Shared test setup for screen tests: in-memory repo, offline weather, mock AI. */
import { createAIClient } from '@/ai';
import type { Placement } from '@/core';
import { createLocalRepo, createMemoryStorage } from '@/data/localRepo';
import { newId } from '@/data/ids';
import { addPlant, setServices, useAppStore, useChatStore } from '@/state';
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
