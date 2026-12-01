import type { CareEvent, Plant, Zone } from '@/core/types';
import { createFakeSupabase, type FakeSupabase } from '@/backend/client/__tests__/helpers';
import { hashString } from '@/backend/client/rows';

import { createLocalRepo, createMemoryStorage, type KVStorage } from '../localRepo';
import type { Repo } from '../repo';
import { createDemoSeed } from '../seed';
import { SYNC_STORAGE_KEY, createSyncEngine, type PhotoReader, type SyncEngine } from '../syncRepo';

const placement = {
  setting: 'balcony' as const,
  window: null,
  sunHours: '6_plus' as const,
  nearby: 'none' as const,
  pot: { size: 'S' as const, material: 'terracotta' as const, drainage: true },
};
const zone = (id: string, name = 'Balcony'): Zone => ({
  id,
  name,
  defaultSetting: 'balcony',
  createdAt: '2026-11-01T09:00:00.000Z',
});
const plant = (id: string, zoneId: string, extra: Partial<Plant> = {}): Plant => ({
  id,
  nickname: 'Basil',
  species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
  zoneId,
  placement,
  photoUris: [],
  createdAt: '2026-11-02T10:00:00.000Z',
  status: 'active',
  ...extra,
});
const event = (id: string, plantId: string): CareEvent => ({
  id,
  plantId,
  type: 'watered',
  soilReading: 'dry',
  note: null,
  at: '2026-11-30T08:30:00.000Z',
  source: 'user',
});

interface Device {
  storage: KVStorage & { dump(): Record<string, string> };
  local: Repo;
  engine: SyncEngine;
  uploads: string[];
}

let clock = Date.parse('2026-12-01T09:30:00Z');

function device(sb: FakeSupabase, storage = createMemoryStorage(), readPhoto?: PhotoReader): Device {
  const local = createLocalRepo(storage, { seed: createDemoSeed, now: () => new Date(clock) });
  const uploads: string[] = [];
  const engine = createSyncEngine({
    local,
    storage,
    supabase: sb,
    readPhoto:
      readPhoto ??
      (async (uri) => {
        uploads.push(uri);
        return { bytes: new Uint8Array([0xff, 0xd8, 0xff]), contentType: 'image/jpeg' };
      }),
    now: () => clock,
    debounceMs: 0,
    // Only the debounce runs for real; retry timers are driven by the tests (flushNow / clock).
    setTimer: (fn, ms) => (ms <= 0 ? setTimeout(fn, 0) : null),
    clearTimer: (h) => h && clearTimeout(h as ReturnType<typeof setTimeout>),
    log: () => undefined,
  });
  return { storage, local, engine, uploads };
}

async function settle(d: Device) {
  await d.engine.whenIdle();
  await d.engine.whenIdle();
}

const count = (sb: FakeSupabase, op: string, table?: string) =>
  sb.calls.filter((c) => c.op === op && (!table || c.table === table)).length;

describe('sync engine', () => {
  let sb: FakeSupabase;
  let uid: string;

  beforeEach(async () => {
    clock = Date.parse('2026-12-01T09:30:00Z');
    sb = createFakeSupabase();
    uid = sb.addUser('ada@example.com', 'secret-pass');
    await sb.auth.signInWithPassword({ email: 'ada@example.com', password: 'secret-pass' });
  });

  it('pushes upserts and deletes from local changes (namespaced ids), and nothing for local-only data', async () => {
    const d = device(sb);
    await d.engine.start(uid);
    expect(d.engine.getStatus().phase).toBe('idle');

    await d.local.applyPatch({
      upsertZones: [zone('z1')],
      upsertPlants: [plant('p1', 'z1')],
      addEvents: [event('e1', 'p1'), event('e2', 'p1')],
    });
    await settle(d);
    expect(sb.rowsOf('plants', uid).map((r) => r.id)).toEqual([`${uid}:p1`]);
    expect(sb.rowsOf('plants', uid)[0].zone_id).toBe(`${uid}:z1`);
    expect(sb.rowsOf('care_events', uid)).toHaveLength(2);
    expect(d.engine.getStatus()).toMatchObject({ phase: 'idle', pending: 0 });
    expect(d.engine.getStatus().lastSyncedAt).toBe('2026-12-01T09:30:00.000Z');

    // Edit + delete.
    await d.local.upsertPlant(plant('p1', 'z1', { nickname: 'Sweet basil' }));
    await d.local.deleteEvents(['e2']);
    await settle(d);
    expect(sb.rowsOf('plants', uid)[0].nickname).toBe('Sweet basil');
    expect(sb.rowsOf('care_events', uid).map((r) => r.id)).toEqual([`${uid}:e1`]);

    // Alerts, brief and inbox stay on the device: no further network writes.
    const writes = count(sb, 'upsert') + count(sb, 'delete') + count(sb, 'update');
    await d.local.saveBrief({
      date: '2026-12-01',
      headline: 'Hi',
      sentences: [],
      items: [],
      generatedBy: 'template',
      generatedAt: '2026-12-01T09:30:00.000Z',
    });
    await d.local.updateSettings({ weatherScenario: 'storm' });
    await settle(d);
    expect(count(sb, 'upsert') + count(sb, 'delete') + count(sb, 'update')).toBe(writes);

    // Synced settings go to profiles.settings.
    await d.local.updateSettings({ units: 'F', briefTime: '07:30' });
    await settle(d);
    expect(sb.tables.profiles.get(uid)!.settings).toMatchObject({ units: 'F', briefTime: '07:30' });
  });

  it('keeps failed changes in a persisted outbox, backs off, and pushes them after a restart', async () => {
    const storage = createMemoryStorage();
    const a = device(sb, storage);
    await a.engine.start(uid);
    sb.offline = true;
    await a.local.applyPatch({ upsertZones: [zone('z1')], upsertPlants: [plant('p1', 'z1')] });
    await settle(a);
    expect(a.engine.getStatus()).toMatchObject({ phase: 'offline', pending: 2 });
    const persisted = JSON.parse(storage.dump()[SYNC_STORAGE_KEY]);
    expect(Object.keys(persisted.outbox).sort()).toEqual(['plants|p1', 'zones|z1']);
    expect(persisted.outbox['plants|p1'].attempts).toBe(1);

    // Still inside the backoff window: no new attempt.
    const before = count(sb, 'upsert');
    await a.engine.flushNow();
    expect(count(sb, 'upsert')).toBe(before);
    // After the window: retried (and fails again, attempts grow).
    clock += 2_500;
    await a.engine.flushNow();
    expect(count(sb, 'upsert')).toBeGreaterThan(before);
    expect(JSON.parse(storage.dump()[SYNC_STORAGE_KEY]).outbox['plants|p1'].attempts).toBe(2);

    // App restarts (new repo + engine on the same storage) and the network is back.
    a.engine.stop();
    sb.offline = false;
    const b = device(sb, storage);
    await b.engine.start(uid);
    await settle(b);
    expect(sb.rowsOf('plants', uid)).toHaveLength(1);
    expect(sb.rowsOf('zones', uid)).toHaveLength(1);
    expect(b.engine.getStatus()).toMatchObject({ phase: 'idle', pending: 0 });
  });

  it('isolates a rejected row so the rest of the batch still syncs', async () => {
    const d = device(sb);
    await d.engine.start(uid);
    // Another account already owns this remote id (RLS rejects it).
    sb.insertAs('someone-else', 'plants', [{ id: `${uid}:p2`, nickname: 'Not yours' }]);
    await d.local.applyPatch({
      upsertZones: [zone('z1')],
      upsertPlants: [plant('p1', 'z1'), plant('p2', 'z1')],
    });
    await settle(d);
    expect(sb.rowsOf('plants', uid).map((r) => r.id)).toEqual([`${uid}:p1`]);
    expect(d.engine.getStatus()).toMatchObject({ phase: 'error', pending: 1 });
  });

  it('uploads local photos first, swaps in the public URL without an undo entry, and never loops', async () => {
    const d = device(sb);
    await d.engine.start(uid);
    const dataUri = 'data:image/jpeg;base64,/9j/AAAA';
    await d.local.applyPatch({
      upsertZones: [zone('z1')],
      upsertPlants: [plant('p1', 'z1', { photoUris: [dataUri, 'seed:basil'] })],
    });
    await settle(d);

    const url = `https://fake.supabase.co/storage/v1/object/public/plant-photos/${uid}/p1/${hashString(dataUri)}.jpg`;
    expect([...sb.objects.keys()]).toEqual([`plant-photos/${uid}/p1/${hashString(dataUri)}.jpg`]);
    const snap = await d.local.snapshot();
    expect(snap.plants[0].photoUris).toEqual([url, 'seed:basil']);
    expect(snap.actionLog).toHaveLength(0);
    expect(sb.rowsOf('plants', uid)[0].photo_uris).toEqual([url, 'seed:basil']);
    // The remote row never carried the data: uri.
    expect(JSON.stringify(sb.rowsOf('plants', uid))).not.toContain('data:');

    const upserts = count(sb, 'upsert', 'plants');
    await settle(d);
    await d.engine.flushNow();
    expect(count(sb, 'upsert', 'plants')).toBe(upserts);

    // An undo that restores the old data: uri maps to the uploaded URL without a second upload.
    await d.local.upsertPlant(plant('p1', 'z1', { photoUris: [dataUri, 'seed:basil'] }));
    await settle(d);
    expect(d.uploads).toEqual([dataUri]);
    expect((await d.local.snapshot()).plants[0].photoUris[0]).toBe(url);
    expect(count(sb, 'upsert', 'plants')).toBe(upserts);
  });

  it('syncs the plant row without a photo that cannot be uploaded yet, then adds it on retry', async () => {
    let fail = true;
    const d = device(sb, undefined, async () => {
      if (fail) throw new Error('read failed');
      return { bytes: new Uint8Array([1]), contentType: 'image/jpeg' };
    });
    await d.engine.start(uid);
    await d.local.applyPatch({
      upsertZones: [zone('z1')],
      upsertPlants: [plant('p1', 'z1', { photoUris: ['file:///photos/a.jpg'] })],
    });
    await settle(d);
    expect(sb.rowsOf('plants', uid)[0].photo_uris).toEqual([]);
    expect(d.engine.getStatus().pending).toBe(1);
    fail = false;
    clock += 3_000;
    await d.engine.flushNow();
    await settle(d);
    expect(sb.rowsOf('plants', uid)[0].photo_uris).toEqual([
      expect.stringMatching(/^https:\/\/fake\.supabase\.co\/.*\.jpg$/),
    ]);
    expect(d.engine.getStatus().pending).toBe(0);
  });

  describe('first sign-in with plants on the device', () => {
    async function remoteHasOnePlant() {
      const other = device(sb);
      await other.engine.start(uid);
      await other.local.applyPatch({
        upsertZones: [zone('rz', 'Kitchen')],
        upsertPlants: [plant('rp', 'rz')],
      });
      await settle(other);
      other.engine.stop();
    }

    it('asks first, then "Keep" moves the device plants into the account (union by id)', async () => {
      await remoteHasOnePlant();
      const d = device(sb);
      await d.local.init();
      await d.local.loadDemo();
      await d.engine.start(uid);
      expect(d.engine.getStatus()).toMatchObject({
        phase: 'needsChoice',
        choice: { localPlants: 6, remotePlants: 1 },
      });
      expect(sb.rowsOf('plants', uid)).toHaveLength(1); // Nothing uploaded before the answer.

      await d.engine.resolveChoice('keep');
      await settle(d);
      const local = await d.local.snapshot();
      expect(local.plants.map((p) => p.id).sort()).toContain('rp');
      expect(local.plants).toHaveLength(7);
      expect(sb.rowsOf('plants', uid)).toHaveLength(7);
      expect(sb.rowsOf('plants', uid).map((r) => r.id)).toContain(`${uid}:seed_plant_basil`);
      expect(d.engine.getStatus().choice).toBeNull();
    });

    it('"Start fresh" replaces the device data with the account and uploads nothing', async () => {
      await remoteHasOnePlant();
      const d = device(sb);
      await d.local.init();
      await d.local.loadDemo();
      await d.local.addActionLog({
        id: 'log1',
        action: 'other',
        label: 'x',
        before: null,
        after: null,
        undo: {},
        at: '2026-12-01T09:00:00.000Z',
        undoneAt: null,
      } as never);
      await d.engine.start(uid);
      await d.engine.resolveChoice('fresh');
      await settle(d);
      const local = await d.local.snapshot();
      expect(local.plants.map((p) => p.id)).toEqual(['rp']);
      expect(local.actionLog).toEqual([]);
      expect(local.settings.onboarded).toBe(true);
      expect(sb.rowsOf('plants', uid)).toHaveLength(1);
    });

    it('takes the account without asking when the device is empty', async () => {
      await remoteHasOnePlant();
      const d = device(sb);
      await d.engine.start(uid);
      expect(d.engine.getStatus().phase).toBe('idle');
      expect((await d.local.snapshot()).plants.map((p) => p.id)).toEqual(['rp']);
    });
  });

  it('three-way merge on resume: remote edits and deletes arrive, local edits win and are pushed', async () => {
    const a = device(sb);
    const b = device(sb);
    await a.engine.start(uid);
    await a.local.applyPatch({
      upsertZones: [zone('z1')],
      upsertPlants: [plant('p1', 'z1'), plant('p2', 'z1')],
      addEvents: [event('e1', 'p1')],
    });
    await settle(a);

    await b.engine.start(uid);
    await settle(b);
    expect((await b.local.snapshot()).plants).toHaveLength(2);

    // B renames p1 and deletes e1; A edits p2 at the same time.
    await b.local.upsertPlant(plant('p1', 'z1', { nickname: 'From B' }));
    await b.local.deleteEvents(['e1']);
    await settle(b);
    sb.offline = true;
    await a.local.upsertPlant(plant('p2', 'z1', { nickname: 'From A' }));
    await settle(a);
    sb.offline = false;

    await a.engine.syncNow();
    await settle(a);
    const snapA = await a.local.snapshot();
    expect(snapA.plants.find((p) => p.id === 'p1')!.nickname).toBe('From B');
    expect(snapA.events).toHaveLength(0);
    expect(snapA.plants.find((p) => p.id === 'p2')!.nickname).toBe('From A');
    expect(sb.rowsOf('plants', uid).find((r) => r.id === `${uid}:p2`)!.nickname).toBe('From A');
  });

  it('an undo after sync is just another change that syncs', async () => {
    const d = device(sb);
    await d.engine.start(uid);
    await d.local.applyPatch({ upsertZones: [zone('z1')], upsertPlants: [plant('p1', 'z1')] });
    await d.local.addEvents([event('e1', 'p1')]);
    await settle(d);
    expect(sb.rowsOf('care_events', uid)).toHaveLength(1);
    await d.local.applyPatch({ deleteEventIds: ['e1'] }); // the inverse patch of "watered"
    await settle(d);
    expect(sb.rowsOf('care_events', uid)).toHaveLength(0);
  });

  it('sign-out wipe clears plant data and sync state, keeps device preferences, leaves the account intact', async () => {
    const d = device(sb);
    await d.engine.start(uid);
    await d.local.applyPatch({ upsertZones: [zone('z1')], upsertPlants: [plant('p1', 'z1')] });
    await d.local.updateSettings({
      theme: 'dark',
      onboarded: true,
      location: {
        id: 'l',
        label: 'Lisbon',
        lat: 38.7,
        lon: -9.1,
        timezone: 'Europe/Lisbon',
        hemisphere: 'north',
      },
    });
    await settle(d);
    const deviceId = (await d.local.snapshot()).settings.deviceId;

    await d.engine.signOutWipe();
    const snap = await d.local.snapshot();
    expect(snap.plants).toEqual([]);
    expect(snap.zones).toEqual([]);
    expect(snap.settings).toMatchObject({ theme: 'dark', onboarded: false, location: null, deviceId });
    expect(d.storage.dump()[SYNC_STORAGE_KEY]).toBeUndefined();
    expect(sb.rowsOf('plants', uid)).toHaveLength(1);
    expect(d.engine.getStatus().phase).toBe('stopped');

    // No sync after sign-out.
    const writes = count(sb, 'upsert');
    await d.local.applyPatch({ upsertZones: [zone('z9')] });
    await settle(d);
    expect(count(sb, 'upsert')).toBe(writes);
  });

  it('replaces another account’s leftover data without asking', async () => {
    const storage = createMemoryStorage();
    const a = device(sb, storage);
    await a.engine.start(uid);
    await a.local.applyPatch({ upsertZones: [zone('z1')], upsertPlants: [plant('p1', 'z1')] });
    await settle(a);
    a.engine.stop(); // session expired: data and sync state stay

    const bob = sb.addUser('bob@example.com', 'bob-secret');
    await sb.auth.signInWithPassword({ email: 'bob@example.com', password: 'bob-secret' });
    const b = device(sb, storage);
    await b.engine.start(bob);
    await settle(b);
    expect(b.engine.getStatus().choice).toBeNull();
    expect((await b.local.snapshot()).plants).toEqual([]);
    expect(sb.rowsOf('plants', bob)).toEqual([]);
  });

  it('waits for the first pull when offline, then merges once it succeeds', async () => {
    sb.offline = true;
    const d = device(sb);
    await d.local.init();
    await d.local.loadDemo();
    await d.engine.start(uid);
    expect(d.engine.getStatus().phase).toBe('offline');
    expect(count(sb, 'upsert')).toBe(0);
    sb.offline = false;
    await d.engine.syncNow();
    expect(d.engine.getStatus().phase).toBe('needsChoice');
  });
});
