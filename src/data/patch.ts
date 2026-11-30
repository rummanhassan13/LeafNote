/**
 * Pure helpers for applying and inverting `RepoPatch`es. Used by the local
 * repository, assistant actions and Undo.
 */
import type { AppData, CareEvent, Id, Plant, PlantProfile, RepoPatch, Zone } from '@/core/types';

function upsertById<T extends { id: Id }>(list: T[], items: T[] | undefined): T[] {
  if (!items?.length) return list;
  const byId = new Map(list.map((x) => [x.id, x] as const));
  for (const item of items) byId.set(item.id, item);
  // Preserve original order, append new ones.
  const seen = new Set<Id>();
  const out: T[] = [];
  for (const x of list) {
    out.push(byId.get(x.id)!);
    seen.add(x.id);
  }
  for (const item of items) {
    if (seen.has(item.id)) continue;
    out.push(item);
    seen.add(item.id);
  }
  return out;
}

function removeIds<T extends { id: Id }>(list: T[], ids: Id[] | undefined): T[] {
  if (!ids?.length) return list;
  const drop = new Set(ids);
  return list.filter((x) => !drop.has(x.id));
}

export function applyPatchToData(data: AppData, patch: RepoPatch): AppData {
  return {
    ...data,
    plants: upsertById(removeIds(data.plants, patch.deletePlantIds), patch.upsertPlants),
    zones: upsertById(removeIds(data.zones, patch.deleteZoneIds), patch.upsertZones),
    events: upsertById(removeIds(data.events, patch.deleteEventIds), patch.addEvents),
    profiles: upsertById(removeIds(data.profiles, patch.deleteProfileIds), patch.upsertProfiles),
  };
}

/**
 * Build the patch that reverts `patch` when applied after it, given the data
 * as it was BEFORE `patch` was applied.
 */
export function invertPatch(before: AppData, patch: RepoPatch): RepoPatch {
  const inv: Required<RepoPatch> = {
    upsertPlants: [],
    deletePlantIds: [],
    upsertZones: [],
    deleteZoneIds: [],
    addEvents: [],
    deleteEventIds: [],
    upsertProfiles: [],
    deleteProfileIds: [],
  };
  const plantsById = new Map(before.plants.map((p) => [p.id, p] as const));
  const zonesById = new Map(before.zones.map((z) => [z.id, z] as const));
  const eventsById = new Map(before.events.map((e) => [e.id, e] as const));
  const profilesById = new Map(before.profiles.map((p) => [p.id, p] as const));

  const invUpsert = <T extends { id: Id }>(
    items: T[] | undefined,
    existing: Map<Id, T>,
    restore: T[],
    remove: Id[],
  ) => {
    for (const item of items ?? []) {
      const prev = existing.get(item.id);
      if (prev) restore.push(prev);
      else remove.push(item.id);
    }
  };
  const invDelete = <T extends { id: Id }>(ids: Id[] | undefined, existing: Map<Id, T>, restore: T[]) => {
    for (const id of ids ?? []) {
      const prev = existing.get(id);
      if (prev) restore.push(prev);
    }
  };

  invUpsert<Plant>(patch.upsertPlants, plantsById, inv.upsertPlants, inv.deletePlantIds);
  invDelete<Plant>(patch.deletePlantIds, plantsById, inv.upsertPlants);
  invUpsert<Zone>(patch.upsertZones, zonesById, inv.upsertZones, inv.deleteZoneIds);
  invDelete<Zone>(patch.deleteZoneIds, zonesById, inv.upsertZones);
  invUpsert<CareEvent>(patch.addEvents, eventsById, inv.addEvents, inv.deleteEventIds);
  invDelete<CareEvent>(patch.deleteEventIds, eventsById, inv.addEvents);
  invUpsert<PlantProfile>(patch.upsertProfiles, profilesById, inv.upsertProfiles, inv.deleteProfileIds);
  invDelete<PlantProfile>(patch.deleteProfileIds, profilesById, inv.upsertProfiles);

  return compactPatch(inv);
}

export function compactPatch(p: RepoPatch): RepoPatch {
  const out: RepoPatch = {};
  (Object.keys(p) as (keyof RepoPatch)[]).forEach((k) => {
    const v = p[k];
    if (Array.isArray(v) && v.length) (out as Record<string, unknown>)[k] = v;
  });
  return out;
}

export function isEmptyPatch(p: RepoPatch): boolean {
  return Object.keys(compactPatch(p)).length === 0;
}
