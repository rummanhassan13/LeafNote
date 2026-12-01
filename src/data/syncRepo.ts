/**
 * Cloud sync for signed-in users (Supabase), layered over the local repo.
 *
 * Offline-first: screens and the store keep reading and writing the local repo instantly. The engine
 * subscribes to it and, for the synced collections (zones, plants, plant profiles, care events) plus the
 * synced settings (→ profiles.settings):
 *
 *   1. maps the current data to rows (pure mappers in `@/backend/client/rows`) and hashes each row;
 *   2. diffs those hashes against a persisted "shadow" (the hash of every row last confirmed by the
 *      server) → a persisted, coalesced outbox of upserts and deletes;
 *   3. pushes the outbox (upsert by id, delete by id) with per-entry exponential backoff, retried on a
 *      timer, when the browser comes back online, and when the app returns to the foreground.
 *
 * Because the shadow only moves after the server confirms, a crash or a restart loses nothing: the next
 * diff recomputes exactly what is still pending. Undo is just another local change, so it syncs too.
 *
 * Sign-in pulls every row of the account and merges (see `pullAndMerge`); photos with local URIs are
 * uploaded to Storage first and their URIs swapped for public URLs in the local plant (a silent repo
 * write: no undo entry, and the second diff converges because the uploaded map is persisted).
 *
 * The engine never imports React Native: platform pieces (photo reading, online events) are injected.
 */
import type { AppData, CareEvent, Plant, PlantProfile, RepoPatch, Settings, Zone } from '@/core/types';
import { PHOTO_BUCKET, SYNCED_COLLECTIONS, TABLES, type SyncedCollection } from '@/backend/contract';
import {
  TABLE_FOR,
  eventToRow,
  hashRow,
  hashString,
  parseSyncedSettings,
  pickSyncedSettings,
  plantToRow,
  profileToRow,
  rowToEvent,
  rowToPlant,
  rowToProfile,
  rowToZone,
  toRemoteId,
  zoneToRow,
  type SyncKind,
  type SyncedSettings,
} from '@/backend/client/rows';
import type { SbError, SbRow, SupabaseLike } from '@/backend/client/types';

import { defaultSettings, emptyAppData } from './defaults';
import type { KVStorage } from './localRepo';
import type { Repo } from './repo';

/* -------------------------------------------------------------------------- */
/* Public types                                                                */
/* -------------------------------------------------------------------------- */

export type SyncPhase = 'stopped' | 'idle' | 'pulling' | 'pushing' | 'offline' | 'error' | 'needsChoice';

export interface SyncStatus {
  phase: SyncPhase;
  /** Rows (and photos) changed on this device that the account doesn't have yet. */
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
  /** Set while waiting for "Keep these plants in your account?" on a first sign-in. */
  choice: { localPlants: number; remotePlants: number } | null;
}

/** keep = local plants move into the account (union by id); fresh = this device takes the account's data. */
export type MergeChoice = 'keep' | 'fresh';

export type PhotoReader = (uri: string) => Promise<{ bytes: Uint8Array; contentType: string } | null>;

export interface SyncDeps {
  local: Repo;
  storage: KVStorage;
  supabase: SupabaseLike;
  /** Reads a local photo (`data:` / `file://`). Null = unreadable for good (e.g. the file is gone). */
  readPhoto: PhotoReader;
  now?: () => number;
  /** Debounce between a local change and a push. Default 400 ms. */
  debounceMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Calls back when connectivity returns (web `online` event). Returns an unsubscribe. */
  listenOnline?: (cb: () => void) => () => void;
  pageSize?: number;
  batchSize?: number;
  log?: (message: string, ...rest: unknown[]) => void;
}

export interface SyncEngine {
  /** Start syncing for this user: pull + merge, then push. Resolves after the first pull attempt. */
  start(userId: string): Promise<void>;
  /** Stop syncing (keeps local data and the sync state, e.g. when a session expires). */
  stop(): void;
  /** Answer the first-sign-in question. */
  resolveChoice(choice: MergeChoice): Promise<void>;
  /** Pull + merge + push now. */
  syncNow(): Promise<void>;
  /** Push pending changes now (no pull). */
  flushNow(): Promise<void>;
  /** App came to the foreground: pull at most once a minute, always push. */
  foreground(): void;
  /** Explicit sign-out: stop, clear local plant data and all sync state, keep device settings. */
  signOutWipe(): Promise<void>;
  getStatus(): SyncStatus;
  subscribe(listener: (status: SyncStatus) => void): () => void;
  /** Resolves when queued work (including a debounced push) has finished. For tests. */
  whenIdle(): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* Internals                                                                   */
/* -------------------------------------------------------------------------- */

export const SYNC_STORAGE_KEY = 'leafnote.sync.v1';
const SETTINGS_KEY = 'settings|self';
const PULL_THROTTLE_MS = 60_000;
const MAX_BACKOFF_MS = 5 * 60_000;

interface OutboxEntry {
  op: 'upsert' | 'delete';
  attempts: number;
  nextAt: number;
}

interface PersistedState {
  v: 1;
  /** The account whose data this device's local repo holds (set once the first merge is done). */
  userId: string | null;
  /** key → hash of the row the server last confirmed. */
  shadow: Record<string, string>;
  outbox: Record<string, OutboxEntry>;
  /** hash(local photo uri) → public URL, so a restored `data:`/`file://` uri is never uploaded twice. */
  photos: Record<string, string>;
  lastSyncedAt: string | null;
}

interface Item {
  kind: SyncKind;
  /** Local id. */
  id: string;
  row: object;
  hash: string;
}

interface RemoteSnapshot {
  zones: Zone[];
  plants: Plant[];
  profiles: PlantProfile[];
  events: CareEvent[];
  settings: Partial<SyncedSettings>;
  hasSettings: boolean;
}

type Collections = Pick<AppData, SyncedCollection>;

const keyOf = (kind: SyncKind, id: string) => `${kind}|${id}`;
const parseKey = (key: string): { kind: SyncKind; id: string } => {
  const i = key.indexOf('|');
  return { kind: key.slice(0, i) as SyncKind, id: key.slice(i + 1) };
};

export function isLocalPhoto(uri: string): boolean {
  return uri.startsWith('data:') || uri.startsWith('file:') || uri.startsWith('content:');
}

export function hasPlantData(d: Collections): boolean {
  return d.zones.length + d.plants.length + d.profiles.length + d.events.length > 0;
}

function emptyState(): PersistedState {
  return { v: 1, userId: null, shadow: {}, outbox: {}, photos: {}, lastSyncedAt: null };
}

function isNetworkError(e: SbError | null | undefined): boolean {
  if (!e) return false;
  if (e.status === 0) return true;
  return !e.code || /fetch|network|timed? ?out|abort|load failed|offline/i.test(e.message ?? '');
}

/** Rows for every synced record. `mapPhoto` turns local photo uris into URLs (null = not uploaded yet). */
export function buildItems(
  userId: string,
  data: Collections & { settings: SyncedSettings | null },
  mapPhoto: (uri: string) => string | null = (u) => u,
): Map<string, Item> {
  const items = new Map<string, Item>();
  const add = (kind: SyncKind, id: string, row: object) =>
    items.set(keyOf(kind, id), { kind, id, row, hash: hashRow(row) });
  for (const z of data.zones) add('zones', z.id, zoneToRow(userId, z));
  for (const p of data.plants) {
    const uris = p.photoUris.map((u) => (isLocalPhoto(u) ? mapPhoto(u) : u)).filter((u): u is string => !!u);
    add('plants', p.id, plantToRow(userId, p, uris));
  }
  for (const p of data.profiles) add('profiles', p.id, profileToRow(userId, p));
  for (const e of data.events) add('events', e.id, eventToRow(userId, e));
  if (data.settings) add('settings', 'self', data.settings);
  return items;
}

function backoff(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, 2000 * 2 ** Math.max(0, attempts - 1));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/* -------------------------------------------------------------------------- */
/* Engine                                                                      */
/* -------------------------------------------------------------------------- */

export function createSyncEngine(deps: SyncDeps): SyncEngine {
  const { local, storage, supabase: sb } = deps;
  const now = deps.now ?? (() => Date.now());
  const debounceMs = deps.debounceMs ?? 400;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const pageSize = deps.pageSize ?? 1000;
  const batchSize = deps.batchSize ?? 200;
  const log = deps.log ?? ((m: string, ...r: unknown[]) => console.warn(`[leafnote sync] ${m}`, ...r));

  let userId: string | null = null;
  let generation = 0;
  let state: PersistedState | null = null;
  let pendingRemote: RemoteSnapshot | null = null;
  let lastPullAt = 0;
  let initialPullDone = false;
  let pullFailures = 0;
  let unsubscribeLocal: (() => void) | null = null;
  let unsubscribeOnline: (() => void) | null = null;
  let debounceTimer: unknown = null;
  let retryTimer: unknown = null;
  let startPromise: Promise<void> | null = null;
  const photoFailures = new Map<string, { attempts: number; nextAt: number }>();
  let lastSeen: { refs: unknown[]; settingsHash: string } | null = null;

  let status: SyncStatus = { phase: 'stopped', pending: 0, lastSyncedAt: null, error: null, choice: null };
  const listeners = new Set<(s: SyncStatus) => void>();
  const setStatus = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch };
    listeners.forEach((l) => l(status));
  };

  // All engine work runs one task at a time, so a pull never interleaves with a push.
  let chain: Promise<void> = Promise.resolve();
  const exclusive = (fn: () => Promise<void>): Promise<void> => {
    const run = chain.then(fn, fn);
    chain = run.catch((e) => log('task failed', e));
    return chain;
  };

  const merged = () => !!userId && state?.userId === userId;

  async function loadState(): Promise<PersistedState> {
    try {
      const raw = await storage.getItem(SYNC_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as PersistedState;
        if (p && p.v === 1) return { ...emptyState(), ...p };
      }
    } catch {
      // Corrupt: start over (the next merge recomputes everything from the server).
    }
    return emptyState();
  }

  async function saveState(): Promise<void> {
    if (!state) return;
    try {
      await storage.setItem(SYNC_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      log('could not persist sync state', e);
    }
  }

  const mapPhoto = (uri: string) => state?.photos[hashString(uri)] ?? null;

  function localItems(data: AppData): Map<string, Item> {
    return buildItems(userId!, { ...data, settings: pickSyncedSettings(data.settings) }, mapPhoto);
  }

  function pendingPhotoCount(data: AppData): number {
    let n = 0;
    for (const p of data.plants)
      for (const u of p.photoUris) {
        if (!isLocalPhoto(u) || mapPhoto(u)) continue;
        const f = photoFailures.get(hashString(u));
        if (!f || Number.isFinite(f.nextAt)) n++;
      }
    return n;
  }

  /** Diff local rows against the shadow → outbox (coalesced; keeps retry state of unchanged ops). */
  function reconcile(data: AppData): Map<string, Item> {
    const s = state!;
    const items = localItems(data);
    const next: Record<string, OutboxEntry> = {};
    const keep = (key: string, op: OutboxEntry['op']) => {
      const prev = s.outbox[key];
      next[key] = prev && prev.op === op ? prev : { op, attempts: 0, nextAt: 0 };
    };
    for (const [key, item] of items) if (s.shadow[key] !== item.hash) keep(key, 'upsert');
    for (const key of Object.keys(s.shadow)) if (!items.has(key) && key !== SETTINGS_KEY) keep(key, 'delete');
    s.outbox = next;
    setStatus({ pending: Object.keys(next).length + pendingPhotoCount(data) });
    return items;
  }

  /* ------------------------------ remote I/O ------------------------------ */

  async function selectAll(table: string): Promise<SbRow[]> {
    const out: SbRow[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await sb
        .from(table)
        .select('*')
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      const rows = data ?? [];
      out.push(...rows);
      if (rows.length < pageSize) return out;
    }
  }

  async function fetchRemote(uid: string): Promise<RemoteSnapshot> {
    const [zones, plants, profiles, events, profileRows] = await Promise.all([
      selectAll(TABLE_FOR.zones),
      selectAll(TABLE_FOR.plants),
      selectAll(TABLE_FOR.profiles),
      selectAll(TABLE_FOR.events),
      (async () => {
        const { data, error } = await sb.from(TABLES.profiles).select('id,settings').eq('id', uid);
        if (error) throw error;
        return data ?? [];
      })(),
    ]);
    const keepValid = <T>(list: (T | null)[]) => list.filter((x): x is T => x != null);
    const settings = parseSyncedSettings(profileRows[0]?.settings);
    return {
      zones: keepValid(zones.map((r) => rowToZone(uid, r))),
      plants: keepValid(plants.map((r) => rowToPlant(uid, r))),
      profiles: keepValid(profiles.map((r) => rowToProfile(uid, r))),
      events: keepValid(events.map((r) => rowToEvent(uid, r))),
      settings,
      hasSettings: Object.keys(settings).length > 0,
    };
  }

  /* -------------------------------- merge --------------------------------- */

  function remoteItems(uid: string, remote: RemoteSnapshot, localSettings: Settings): Map<string, Item> {
    const settings = remote.hasSettings ? { ...pickSyncedSettings(localSettings), ...remote.settings } : null;
    return buildItems(uid, { ...remote, settings });
  }

  function remoteHasData(remote: RemoteSnapshot): boolean {
    return remote.plants.length > 0 || !!remote.settings.location;
  }

  const domainIndex = new WeakMap<RemoteSnapshot, Map<string, unknown>>();
  function domainOf(remote: RemoteSnapshot, kind: SyncedCollection, id: string): unknown {
    let index = domainIndex.get(remote);
    if (!index) {
      index = new Map();
      for (const k of SYNCED_COLLECTIONS)
        for (const x of remote[k] as { id: string }[]) index.set(keyOf(k, x.id), x);
      domainIndex.set(remote, index);
    }
    return index.get(keyOf(kind, id));
  }

  function addToPatch(patch: Required<RepoPatch>, kind: SyncedCollection, value: unknown) {
    if (kind === 'zones') patch.upsertZones.push(value as Zone);
    else if (kind === 'plants') patch.upsertPlants.push(value as Plant);
    else if (kind === 'profiles') patch.upsertProfiles.push(value as PlantProfile);
    else patch.addEvents.push(value as CareEvent);
  }

  function deleteInPatch(patch: Required<RepoPatch>, kind: SyncedCollection, id: string) {
    if (kind === 'zones') patch.deleteZoneIds.push(id);
    else if (kind === 'plants') patch.deletePlantIds.push(id);
    else if (kind === 'profiles') patch.deleteProfileIds.push(id);
    else patch.deleteEventIds.push(id);
  }

  const emptyPatch = (): Required<RepoPatch> => ({
    upsertPlants: [],
    deletePlantIds: [],
    upsertZones: [],
    deleteZoneIds: [],
    addEvents: [],
    deleteEventIds: [],
    upsertProfiles: [],
    deleteProfileIds: [],
  });

  /**
   * Same account as last time: a three-way merge with the shadow as the common base.
   * - changed only remotely (another device) → take remote;
   * - changed locally since the last sync → keep local (it is pushed next);
   * - deleted remotely and unchanged locally → delete locally; deleted locally → stays deleted.
   */
  async function resumeMerge(uid: string, remote: RemoteSnapshot): Promise<void> {
    const s = state!;
    const data = await local.snapshot();
    const L = localItems(data);
    const R = remoteItems(uid, remote, data.settings);
    const patch = emptyPatch();
    for (const [key, r] of R) {
      if (r.kind === 'settings') continue;
      const l = L.get(key);
      const base = s.shadow[key];
      if (!l) {
        if (base === undefined) addToPatch(patch, r.kind, domainOf(remote, r.kind, r.id));
        // else: deleted on this device while it was offline → the pending delete wins.
      } else if (l.hash !== r.hash && l.hash === base) {
        addToPatch(patch, r.kind, domainOf(remote, r.kind, r.id));
      }
      s.shadow[key] = r.hash;
    }
    for (const key of Object.keys(s.shadow)) {
      if (key === SETTINGS_KEY || R.has(key)) continue;
      const l = L.get(key);
      if (l && l.hash === s.shadow[key]) deleteInPatch(patch, parseKey(key).kind as SyncedCollection, l.id);
      delete s.shadow[key];
    }
    let settingsPatch: Partial<Settings> | null = null;
    const rs = R.get(SETTINGS_KEY);
    const ls = L.get(SETTINGS_KEY);
    if (rs && ls) {
      if (ls.hash !== rs.hash && ls.hash === s.shadow[SETTINGS_KEY]) settingsPatch = remote.settings;
      s.shadow[SETTINGS_KEY] = rs.hash;
    }
    await saveState();
    await local.applyPatch(patch);
    if (settingsPatch) await local.updateSettings(settingsPatch);
  }

  /** First sign-in, "keep": union by id; on an id clash this device's version wins (and is pushed). */
  async function applyKeep(uid: string, remote: RemoteSnapshot): Promise<void> {
    const data = await local.snapshot();
    const L = localItems(data);
    const R = remoteItems(uid, remote, data.settings);
    const patch = emptyPatch();
    const shadow: Record<string, string> = {};
    for (const [key, r] of R) {
      shadow[key] = r.hash;
      if (r.kind !== 'settings' && !L.has(key)) addToPatch(patch, r.kind, domainOf(remote, r.kind, r.id));
    }
    // Settings: this device's choices win; fill what it hasn't set from the account.
    const settingsPatch: Partial<Settings> = {};
    if (!data.settings.location && remote.settings.location)
      settingsPatch.location = remote.settings.location;
    if (remoteHasData(remote) && !data.settings.onboarded) settingsPatch.onboarded = true;
    state = { ...state!, userId: uid, shadow, outbox: {} };
    await saveState();
    await local.applyPatch(patch);
    if (Object.keys(settingsPatch).length) await local.updateSettings(settingsPatch);
  }

  /** First sign-in, "fresh" (or the device held another account's data): take the account's data. */
  async function applyFresh(uid: string, remote: RemoteSnapshot, otherAccount: boolean): Promise<void> {
    const data = await local.snapshot();
    const R = remoteItems(uid, remote, data.settings);
    const shadow: Record<string, string> = {};
    for (const [key, r] of R) shadow[key] = r.hash;
    state = { ...emptyState(), photos: otherAccount ? {} : state!.photos, userId: uid, shadow };
    await saveState();
    await local.importAll({
      ...emptyAppData(),
      settings: {
        ...data.settings,
        ...(otherAccount ? { location: null } : null),
        ...remote.settings,
        onboarded: data.settings.onboarded || remoteHasData(remote),
      },
      zones: remote.zones,
      plants: remote.plants,
      profiles: remote.profiles,
      events: remote.events,
    });
  }

  /** Returns false when the pull failed (offline) — nothing local is touched then. */
  async function pullAndMerge(gen: number): Promise<boolean> {
    const uid = userId!;
    setStatus({ phase: 'pulling', error: null });
    let remote: RemoteSnapshot;
    try {
      remote = await fetchRemote(uid);
    } catch (e) {
      if (gen !== generation) return false;
      pullFailures++;
      const err = e as SbError;
      setStatus({ phase: isNetworkError(err) ? 'offline' : 'error', error: err?.message ?? String(e) });
      return false;
    }
    if (gen !== generation) return false;
    lastPullAt = now();
    initialPullDone = true;
    pullFailures = 0;
    const s = state!;
    const data = await local.snapshot();
    if (s.userId === uid) {
      await resumeMerge(uid, remote);
    } else if (s.userId && s.userId !== uid) {
      await applyFresh(uid, remote, true);
    } else if (hasPlantData(data)) {
      pendingRemote = remote;
      setStatus({
        phase: 'needsChoice',
        choice: {
          localPlants: data.plants.filter((p) => p.status === 'active').length,
          remotePlants: remote.plants.filter((p) => p.status === 'active').length,
        },
      });
      return true;
    } else {
      await applyFresh(uid, remote, false);
    }
    setStatus({ phase: 'idle' });
    return true;
  }

  /* ------------------------------- photos --------------------------------- */

  async function uploadPhotos(gen: number): Promise<void> {
    const uid = userId!;
    const s = state!;
    const data = await local.snapshot();
    let uploaded = false;
    for (const plant of data.plants) {
      for (const uri of plant.photoUris) {
        if (!isLocalPhoto(uri)) continue;
        const h = hashString(uri);
        if (s.photos[h]) continue;
        const failure = photoFailures.get(h);
        if (failure && failure.nextAt > now()) continue;
        try {
          const file = await deps.readPhoto(uri);
          if (!file) {
            photoFailures.set(h, { attempts: 1, nextAt: Infinity });
            continue;
          }
          const ext =
            file.contentType === 'image/png' ? 'png' : file.contentType === 'image/webp' ? 'webp' : 'jpg';
          const path = `${uid}/${plant.id}/${h}.${ext}`;
          const bucket = sb.storage.from(PHOTO_BUCKET);
          const { error } = await bucket.upload(path, toArrayBuffer(file.bytes), {
            contentType: file.contentType,
            upsert: true,
          });
          if (error) throw error;
          if (gen !== generation) return;
          s.photos[h] = bucket.getPublicUrl(path).data.publicUrl;
          photoFailures.delete(h);
          uploaded = true;
        } catch (e) {
          const attempts = (failure?.attempts ?? 0) + 1;
          photoFailures.set(h, { attempts, nextAt: now() + backoff(attempts) });
          log('photo upload failed; will retry', (e as Error)?.message ?? e);
        }
      }
    }
    if (gen !== generation) return;
    if (uploaded) await saveState();
    // Swap uploaded uris in place (latest local data; a silent write: no undo entry).
    const fresh = await local.snapshot();
    const changed: Plant[] = [];
    for (const p of fresh.plants) {
      const uris = p.photoUris.map((u) => (isLocalPhoto(u) ? (mapPhoto(u) ?? u) : u));
      if (uris.some((u, i) => u !== p.photoUris[i])) changed.push({ ...p, photoUris: uris });
    }
    if (changed.length) await local.applyPatch({ upsertPlants: changed });
  }

  /* -------------------------------- push ---------------------------------- */

  async function push(gen: number): Promise<void> {
    const uid = userId!;
    await uploadPhotos(gen);
    if (gen !== generation) return;
    const s = state!;
    const data = await local.snapshot();
    const items = reconcile(data);
    const t = now();
    const due = Object.entries(s.outbox).filter(([, e]) => e.nextAt <= t);
    if (!due.length) {
      await saveState();
      if (Object.keys(s.outbox).length && (status.phase === 'offline' || status.phase === 'error')) {
        // Everything pending is waiting out its backoff: keep saying why.
        setStatus({ pending: Object.keys(s.outbox).length + pendingPhotoCount(data) });
        scheduleRetry();
      } else finishPush(data, null);
      return;
    }
    setStatus({ phase: 'pushing' });
    let failure: SbError | null = null;

    const succeed = (key: string, hash: string | null) => {
      if (hash == null) delete s.shadow[key];
      else s.shadow[key] = hash;
      delete s.outbox[key];
    };
    const fail = (key: string, err: SbError) => {
      failure = failure ?? err;
      const prev = s.outbox[key];
      if (!prev) return;
      const attempts = prev.attempts + 1;
      s.outbox[key] = { ...prev, attempts, nextAt: now() + backoff(attempts) };
    };
    const attempt = async (run: () => PromiseLike<{ error: SbError | null }>): Promise<SbError | null> => {
      try {
        return (await run()).error;
      } catch (e) {
        return { message: e instanceof Error ? e.message : String(e), status: 0 };
      }
    };

    for (const kind of SYNCED_COLLECTIONS) {
      const table = TABLE_FOR[kind];
      const upserts = due.filter(([k, e]) => e.op === 'upsert' && parseKey(k).kind === kind).map(([k]) => k);
      for (let i = 0; i < upserts.length; i += batchSize) {
        const keys = upserts.slice(i, i + batchSize);
        const batch = keys.map((k) => items.get(k)!);
        const error = await attempt(() =>
          sb.from(table).upsert(
            batch.map((b) => b.row),
            { onConflict: 'id' },
          ),
        );
        if (gen !== generation) return;
        if (!error) batch.forEach((b) => succeed(keyOf(b.kind, b.id), b.hash));
        else if (batch.length > 1 && !isNetworkError(error)) {
          // One bad row must not block the rest: retry one by one.
          for (const b of batch) {
            const e1 = await attempt(() => sb.from(table).upsert([b.row], { onConflict: 'id' }));
            if (gen !== generation) return;
            if (e1) fail(keyOf(b.kind, b.id), e1);
            else succeed(keyOf(b.kind, b.id), b.hash);
          }
        } else keys.forEach((k) => fail(k, error));
      }
      const deletes = due.filter(([k, e]) => e.op === 'delete' && parseKey(k).kind === kind).map(([k]) => k);
      for (let i = 0; i < deletes.length; i += batchSize) {
        const keys = deletes.slice(i, i + batchSize);
        const ids = keys.map((k) => toRemoteId(uid, parseKey(k).id));
        const error = await attempt(() => sb.from(table).delete().in('id', ids));
        if (gen !== generation) return;
        if (error) keys.forEach((k) => fail(k, error));
        else keys.forEach((k) => succeed(k, null));
      }
    }
    const settingsDue = due.find(([k]) => k === SETTINGS_KEY);
    const settingsItem = items.get(SETTINGS_KEY);
    if (settingsDue && settingsItem) {
      const error = await attempt(() =>
        sb.from(TABLES.profiles).update({ settings: settingsItem.row }).eq('id', uid),
      );
      if (gen !== generation) return;
      if (error) fail(SETTINGS_KEY, error);
      else succeed(SETTINGS_KEY, settingsItem.hash);
    }
    await saveState();
    finishPush(data, failure);
  }

  function finishPush(data: AppData, failure: SbError | null) {
    const s = state!;
    const pending = Object.keys(s.outbox).length + pendingPhotoCount(data);
    if (failure) {
      const f = failure as SbError;
      setStatus({ phase: isNetworkError(f) ? 'offline' : 'error', error: f.message, pending });
    } else {
      if (!Object.keys(s.outbox).length) s.lastSyncedAt = new Date(now()).toISOString();
      setStatus({ phase: 'idle', error: null, pending, lastSyncedAt: s.lastSyncedAt });
    }
    scheduleRetry();
  }

  function scheduleRetry() {
    if (retryTimer != null) clearTimer(retryTimer);
    retryTimer = null;
    if (!userId || !state) return;
    let next = Infinity;
    if (!initialPullDone) next = now() + backoff(pullFailures + 1);
    else {
      for (const e of Object.values(state.outbox)) next = Math.min(next, e.nextAt);
      for (const f of photoFailures.values()) next = Math.min(next, f.nextAt);
    }
    if (!Number.isFinite(next)) return;
    const gen = generation;
    retryTimer = setTimer(
      () => {
        retryTimer = null;
        if (gen === generation) void run({ pull: !initialPullDone });
      },
      Math.max(1000, next - now()),
    );
  }

  /* ------------------------------- driver --------------------------------- */

  /** Explicit triggers (start, Sync now, foreground, back online) retry everything now, ignoring backoff. */
  function resetBackoff() {
    if (state) for (const e of Object.values(state.outbox)) e.nextAt = 0;
    photoFailures.forEach((f) => {
      if (Number.isFinite(f.nextAt)) f.nextAt = 0;
    });
  }

  function run(opts: { pull: boolean; force?: boolean }): Promise<void> {
    const gen = generation;
    return exclusive(async () => {
      if (gen !== generation || !userId || !state) return;
      if (opts.force) resetBackoff();
      if (opts.pull || !initialPullDone) {
        const ok = await pullAndMerge(gen);
        if (!ok) {
          scheduleRetry();
          return;
        }
      }
      if (gen !== generation || !merged()) return;
      await push(gen);
    });
  }

  function onLocalChange(data: AppData) {
    if (!merged()) return;
    const refs = [data.zones, data.plants, data.profiles, data.events];
    const settingsHash = hashRow(pickSyncedSettings(data.settings));
    if (lastSeen && lastSeen.settingsHash === settingsHash && refs.every((r, i) => r === lastSeen!.refs[i]))
      return;
    lastSeen = { refs, settingsHash };
    if (debounceTimer != null) clearTimer(debounceTimer);
    const gen = generation;
    debounceTimer = setTimer(() => {
      debounceTimer = null;
      if (gen === generation) void run({ pull: false });
    }, debounceMs);
  }

  function clearTimers() {
    if (debounceTimer != null) clearTimer(debounceTimer);
    if (retryTimer != null) clearTimer(retryTimer);
    debounceTimer = retryTimer = null;
  }

  const engine: SyncEngine = {
    start(uid) {
      if (userId === uid && startPromise) return startPromise;
      engine.stop();
      userId = uid;
      const gen = ++generation;
      initialPullDone = false;
      pullFailures = 0;
      lastSeen = null;
      setStatus({ phase: 'pulling', error: null, choice: null });
      startPromise = exclusive(async () => {
        if (gen !== generation) return;
        await local.init();
        state = await loadState();
        if (gen !== generation) return;
        setStatus({ lastSyncedAt: state.userId === uid ? state.lastSyncedAt : null });
        unsubscribeLocal = local.subscribe(onLocalChange);
        unsubscribeOnline =
          deps.listenOnline?.(() => void run({ pull: !initialPullDone, force: true })) ?? null;
      }).then(() => run({ pull: true, force: true }));
      return startPromise;
    },

    stop() {
      generation++;
      clearTimers();
      unsubscribeLocal?.();
      unsubscribeOnline?.();
      unsubscribeLocal = unsubscribeOnline = null;
      userId = null;
      startPromise = null;
      pendingRemote = null;
      setStatus({ phase: 'stopped', choice: null, error: null });
    },

    resolveChoice(choice) {
      const gen = generation;
      return exclusive(async () => {
        const remote = pendingRemote;
        if (!remote || gen !== generation || !userId) return;
        pendingRemote = null;
        if (choice === 'keep') await applyKeep(userId, remote);
        else await applyFresh(userId, remote, false);
        setStatus({ phase: 'idle', choice: null });
      }).then(() => run({ pull: false }));
    },

    syncNow: () => run({ pull: true, force: true }),
    flushNow: () => run({ pull: false }),

    foreground() {
      if (!userId) return;
      void run({ pull: now() - lastPullAt > PULL_THROTTLE_MS, force: true });
    },

    async signOutWipe() {
      engine.stop();
      await chain;
      state = null;
      photoFailures.clear();
      try {
        await storage.removeItem(SYNC_STORAGE_KEY);
      } catch {
        // Nothing to remove.
      }
      await local.init();
      const s = (await local.snapshot()).settings;
      // Device preferences stay; everything personal goes so the next person starts clean.
      await local.importAll(
        emptyAppData({
          ...defaultSettings(s.deviceId),
          theme: s.theme,
          units: s.units,
          notificationsEnabled: s.notificationsEnabled,
          weatherScenario: s.weatherScenario,
        }),
      );
      setStatus({ phase: 'stopped', pending: 0, lastSyncedAt: null, error: null, choice: null });
    },

    getStatus: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async whenIdle() {
      for (let i = 0; i < 50; i++) {
        await startPromise;
        await chain;
        if (debounceTimer == null) {
          await chain;
          return;
        }
        await new Promise((r) => setTimeout(r, Math.max(1, debounceMs)));
      }
    },
  };
  return engine;
}

/** The repo screens use when accounts are on: the local repo, with the engine following its changes. */
export function createSyncRepo(local: Repo, engine: SyncEngine): Repo & { engine: SyncEngine } {
  return { ...local, engine };
}
