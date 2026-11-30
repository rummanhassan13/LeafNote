import type { AppData, Plant, Zone } from '@/core/types';
import {
  finalizeOperation,
  logCareOp,
  mergePlacement,
  movePlantOp,
  proposedActionOp,
  setSoilReadingOp,
  guessZoneSetting,
} from '../actions';
import { emptyAppData } from '../defaults';
import { createLocalRepo, createMemoryStorage, latestProfile } from '../localRepo';
import { applyPatchToData, invertPatch } from '../patch';

const NOW = new Date('2026-07-10T08:00:00Z');

function fixture(): AppData {
  const d = emptyAppData();
  const zones: Zone[] = [
    { id: 'z1', name: 'Living room', defaultSetting: 'indoor', createdAt: NOW.toISOString() },
    { id: 'z2', name: 'Balcony', defaultSetting: 'balcony', createdAt: NOW.toISOString() },
  ];
  const base: Omit<Plant, 'id' | 'nickname' | 'zoneId'> = {
    species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
    placement: {
      setting: 'indoor_window',
      window: { direction: 'S', distance: 'sill' },
      sunHours: '3_6',
      nearby: 'none',
      pot: { size: 'M', material: 'terracotta', drainage: true },
    },
    photoUris: [],
    createdAt: NOW.toISOString(),
    status: 'active',
  };
  return {
    ...d,
    zones,
    plants: [
      { ...base, id: 'p1', nickname: 'Monstera', zoneId: 'z1' },
      {
        ...base,
        id: 'p2',
        nickname: 'Basil',
        zoneId: 'z2',
        placement: { ...base.placement, setting: 'balcony', window: null },
      },
    ],
  };
}

describe('patch', () => {
  it('applies and inverts upserts and deletes', () => {
    const before = fixture();
    const patch = {
      upsertPlants: [{ ...before.plants[0], nickname: 'Monty' }],
      deletePlantIds: ['p2'],
      addEvents: [
        {
          id: 'e1',
          plantId: 'p1',
          type: 'watered' as const,
          soilReading: null,
          note: null,
          at: NOW.toISOString(),
          source: 'user' as const,
        },
      ],
    };
    const after = applyPatchToData(before, patch);
    expect(after.plants.map((p) => p.nickname)).toEqual(['Monty']);
    expect(after.events).toHaveLength(1);
    const undone = applyPatchToData(after, invertPatch(before, patch));
    expect(undone.plants.map((p) => p.nickname).sort()).toEqual(['Basil', 'Monstera']);
    expect(undone.events).toHaveLength(0);
  });
});

describe('actions', () => {
  it('logs care for several plants with a readable label and undo', () => {
    const d = fixture();
    const op = logCareOp(d, { plantIds: ['p1', 'p2'], type: 'watered', source: 'user' }, NOW);
    expect(op.label).toBe('Watered Monstera and Basil');
    expect(op.events).toHaveLength(2);
    const log = finalizeOperation(d, op, NOW);
    const after = applyPatchToData(d, op.patch);
    expect(applyPatchToData(after, log.undo).events).toHaveLength(0);
  });

  it('sets a soil reading on an existing event', () => {
    const d = fixture();
    const op = logCareOp(d, { plantIds: ['p1'], type: 'watered', source: 'user' }, NOW);
    const d2 = applyPatchToData(d, op.patch);
    const r = setSoilReadingOp(d2, op.events[0].id, 'bone_dry')!;
    const d3 = applyPatchToData(d2, r.patch);
    expect(d3.events[0].soilReading).toBe('bone_dry');
    expect(d3.events).toHaveLength(1);
  });

  it('moves a plant to a new zone, creating it, and flags regeneration', () => {
    const d = fixture();
    const op = movePlantOp(d, { plantId: 'p1', toZoneName: 'bedroom' }, NOW)!;
    expect(op.label).toBe('Moved Monstera to Bedroom');
    expect(op.regeneratePlantId).toBe('p1');
    const after = applyPatchToData(d, op.patch);
    const zone = after.zones.find((z) => z.name === 'Bedroom')!;
    expect(after.plants.find((p) => p.id === 'p1')!.zoneId).toBe(zone.id);
    const undone = applyPatchToData(after, finalizeOperation(d, op, NOW).undo);
    expect(undone.zones).toHaveLength(2);
    expect(undone.plants.find((p) => p.id === 'p1')!.zoneId).toBe('z1');
    expect(undone.events).toHaveLength(0);
  });

  it('adopts the zone default setting when moving indoor → balcony', () => {
    const d = fixture();
    const op = movePlantOp(d, { plantId: 'p1', toZoneId: 'z2' }, NOW)!;
    const after = applyPatchToData(d, op.patch);
    const p = after.plants.find((x) => x.id === 'p1')!;
    expect(p.placement.setting).toBe('balcony');
    expect(p.placement.window).toBeNull();
  });

  it('translates proposed assistant actions and ignores unknown plants', () => {
    const d = fixture();
    expect(
      proposedActionOp(d, { kind: 'logCare', plantIds: ['nope'], eventType: 'watered' }, NOW),
    ).toBeNull();
    const snooze = proposedActionOp(d, { kind: 'snooze', plantIds: ['p2'], days: 2 }, NOW)!;
    expect(snooze.label).toBe('Snoozed Basil for 2 days');
    const regen = proposedActionOp(d, { kind: 'regenerateProfile', plantId: 'p2' }, NOW)!;
    expect(regen.regeneratePlantId).toBe('p2');
    const place = proposedActionOp(
      d,
      { kind: 'updatePlacement', plantId: 'p2', placement: { sunHours: '6_plus' } },
      NOW,
    )!;
    expect(applyPatchToData(d, place.patch).plants[1].placement.sunHours).toBe('6_plus');
  });

  it('merges placement sensibly', () => {
    const p = fixture().plants[0].placement;
    expect(mergePlacement(p, { setting: 'outdoor_ground' }).pot).toBeNull();
    expect(mergePlacement(p, { setting: 'outdoor_pot' }).window).toBeNull();
    expect(guessZoneSetting('Back garden')).toBe('outdoor_ground');
    expect(guessZoneSetting('Patio')).toBe('balcony');
    expect(guessZoneSetting('Kitchen')).toBe('indoor');
  });
});

describe('localRepo', () => {
  it('persists across instances and notifies subscribers', async () => {
    const storage = createMemoryStorage();
    const repo = createLocalRepo(storage, { now: () => NOW });
    await repo.init();
    const seen: number[] = [];
    repo.subscribe((d) => seen.push(d.zones.length));
    await repo.upsertZone({
      id: 'z',
      name: 'Kitchen',
      defaultSetting: 'indoor',
      createdAt: NOW.toISOString(),
    });
    await repo.updateSettings({ units: 'F' });
    expect(seen).toEqual([1, 1]);
    const repo2 = createLocalRepo(storage);
    const d = await repo2.init();
    expect(d.zones[0].name).toBe('Kitchen');
    expect(d.settings.units).toBe('F');
  });

  it('keeps dismissedAt when alerts are recomputed', async () => {
    const repo = createLocalRepo(createMemoryStorage(), { now: () => NOW });
    await repo.init();
    const alert = {
      id: 'heatwave:z2:2026-07-10',
      type: 'heatwave' as const,
      severity: 'warning' as const,
      zoneIds: ['z2'],
      plantIds: ['p2'],
      validFor: '2026-07-10',
      title: 'Heatwave',
      message: 'Hot',
      advice: [],
      perPlantAdvice: {},
      metric: { label: 'High', value: 37, unit: '°C' },
      copySource: 'template' as const,
      dismissedAt: null,
    };
    await repo.saveAlerts([alert], ['2026-07-10']);
    await repo.dismissAlert(alert.id);
    await repo.saveAlerts([alert], ['2026-07-10']);
    const alerts = await repo.listAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].dismissedAt).toBe(NOW.toISOString());
  });

  it('imports keeping the device id, resets, and survives corrupt storage', async () => {
    const storage = createMemoryStorage({ 'leafnote.v1.plants': '{not json' });
    const repo = createLocalRepo(storage);
    const d = await repo.init();
    expect(d.plants).toEqual([]);
    const deviceId = d.settings.deviceId;
    await repo.importAll({ ...fixture(), settings: { ...fixture().settings, deviceId: 'other' } });
    const after = await repo.snapshot();
    expect(after.plants).toHaveLength(2);
    expect(after.settings.deviceId).toBe(deviceId);
    await repo.reset();
    expect((await repo.snapshot()).plants).toHaveLength(0);
  });

  it('returns the latest profile version', () => {
    const mk = (v: number) => ({ id: `pr${v}`, plantId: 'p1', version: v }) as never;
    expect(latestProfile([mk(1), mk(3), mk(2)], 'p1')).toMatchObject({ version: 3 });
    expect(latestProfile([], 'p1')).toBeNull();
  });
});
