import { createAIClient } from '@/ai';
import { computeDashboard } from '@/core';
import { createLocalRepo, createMemoryStorage } from '@/data/localRepo';
import { buildScenarioSnapshot, createWeatherService } from '@/weather';

import { addPlant, movePlantAndReplan, regenerateProfile } from '../aiOps';
import { useChatStore } from '../chat';
import { setServices } from '../services';
import { useAppStore } from '../store';
import { briefKey } from '../sync';

jest.mock('@/ai/fetch', () => ({ getAIClient: jest.fn() }));

const LISBON = {
  id: 'lisbon',
  label: 'Lisbon, Portugal',
  lat: 38.7,
  lon: -9.1,
  timezone: 'Europe/Lisbon',
  hemisphere: 'north' as const,
};

const offlineFetch = (() => Promise.reject(new Error('offline'))) as never;

async function boot() {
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

const basilPlacement = {
  setting: 'balcony' as const,
  window: null,
  sunHours: '6_plus' as const,
  nearby: 'none' as const,
  pot: { size: 'S' as const, material: 'terracotta' as const, drainage: true },
};

describe('state integration (mock AI, scenario weather)', () => {
  beforeEach(boot);

  it('adds a plant with an AI profile in one undoable step', async () => {
    const { plant, profile, result } = await addPlant({
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
      placement: basilPlacement,
      newZoneName: 'Balcony',
    });
    const data = useAppStore.getState().data!;
    expect(data.plants.map((p) => p.id)).toEqual([plant.id]);
    expect(profile.version).toBe(1);
    expect(data.zones[0].name).toBe('Balcony');
    await useAppStore.getState().undo(result.log.id);
    const after = useAppStore.getState().data!;
    expect(after.plants).toHaveLength(0);
    expect(after.zones).toHaveLength(0);
    expect(after.profiles).toHaveLength(0);
  });

  it('soil feedback changes the next due date and the explanation', async () => {
    const { plant } = await addPlant({
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
      placement: basilPlacement,
      newZoneName: 'Balcony',
    });
    const store = useAppStore.getState();
    const w1 = await store.water([plant.id]);
    const weather = useAppStore.getState().weather!.snapshot;
    const before = computeDashboard(useAppStore.getState().data!, weather, new Date()).schedules[plant.id];
    await store.setSoilReading(w1.eventIds[0], 'bone_dry');
    const after = computeDashboard(useAppStore.getState().data!, weather, new Date()).schedules[plant.id];
    expect(after.learnedFactor).toBeCloseTo(0.8);
    expect(after.intervalDays).toBeLessThanOrEqual(before.intervalDays);
    expect(after.explanation.some((r) => r.code === 'learned')).toBe(true);
  });

  it('chat "watered all balcony plants" logs care with an undoable receipt', async () => {
    await addPlant({
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
      placement: basilPlacement,
      newZoneName: 'Balcony',
    });
    await useChatStore.getState().send('Watered all balcony plants');
    const reply = useChatStore.getState().messages.at(-1)!;
    expect(reply.pending).toBe(false);
    expect(reply.receipts).toHaveLength(1);
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(1);
    await useChatStore.getState().undoReceipt(reply.id, reply.receipts[0].logId);
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(0);
    expect(useChatStore.getState().messages.at(-1)!.receipts[0].undone).toBe(true);
  });

  it('moving a plant regenerates its plan; undo reverts both', async () => {
    const { plant } = await addPlant({
      nickname: 'Monty',
      species: { commonName: 'Monstera', scientificName: 'Monstera deliciosa', source: 'ai' },
      placement: { ...basilPlacement, setting: 'indoor', sunHours: '1_3' },
      newZoneName: 'Living room',
    });
    const res = (await movePlantAndReplan({ plantId: plant.id, toZoneName: 'Bedroom' }))!;
    let data = useAppStore.getState().data!;
    expect(data.zones.map((z) => z.name)).toContain('Bedroom');
    expect(data.profiles.filter((p) => p.plantId === plant.id)).toHaveLength(2);
    await useAppStore.getState().undo(res.log.id);
    data = useAppStore.getState().data!;
    expect(data.zones.map((z) => z.name)).toEqual(['Living room']);
    expect(data.profiles.filter((p) => p.plantId === plant.id)).toHaveLength(1);
    const regen = (await regenerateProfile(plant.id))!;
    expect(regen.log.label).toMatch(/care plan/);
  });

  it('scenario switch produces alerts for exposed plants', async () => {
    await addPlant({
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
      placement: basilPlacement,
      newZoneName: 'Balcony',
    });
    await useAppStore.getState().updateSettings({ weatherScenario: 'heatwave' });
    const d = computeDashboard(
      useAppStore.getState().data!,
      useAppStore.getState().weather!.snapshot,
      new Date(),
    );
    expect(d.activeAlerts.map((a) => a.type)).toContain('heatwave');
    expect(d.moods[d.activeAlerts[0].plantIds[0]]).toMatch(/stressed|thirsty/);
  });
});

describe('briefKey', () => {
  it('changes when the weather or place changes, not only the to-do list (QA)', async () => {
    await boot();
    const data = useAppStore.getState().data!;
    const now = new Date('2026-12-01T09:30:00Z');
    const key = (w: ReturnType<typeof buildScenarioSnapshot> | null, d = data) =>
      briefKey(computeDashboard(d, w, now));
    const normal = buildScenarioSnapshot('normal', LISBON, now);
    const dry = buildScenarioSnapshot('dry_air', LISBON, now);
    // Same (empty) items and alerts in all three, but different weather.
    expect(key(null)).not.toBe(key(normal));
    expect(key(normal)).not.toBe(key(dry));
    expect(key(normal)).toBe(key(buildScenarioSnapshot('normal', LISBON, now)));
    const moved = {
      ...data,
      settings: { ...data.settings, location: { ...LISBON, label: 'Porto, Portugal' } },
    };
    expect(key(normal, moved)).not.toBe(key(normal));
  });
});

describe('importData', () => {
  it('refuses a malformed export and leaves the garden untouched (QA)', async () => {
    await boot();
    await addPlant({
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
      placement: basilPlacement,
      newZoneName: 'Balcony',
    });
    const before = useAppStore.getState().data!;
    await expect(useAppStore.getState().importData({ plants: [{ id: 'x', nickname: 'X' }] })).rejects.toThrow(
      'plant 1 is incomplete',
    );
    expect(useAppStore.getState().data!.plants).toEqual(before.plants);
  });
});
