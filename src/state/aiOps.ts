/**
 * AI-backed operations. The AI runs only on events: identify, add, move,
 * regenerate, brief, alert copy, chat. Every call degrades to the local mock.
 */
import { buildClimateSummary, type IdentifyResponse, type ProfileAIOutput } from '@/ai';
import {
  getSeason,
  latestProfiles,
  type AppData,
  type Id,
  type Placement,
  type Plant,
  type PlantProfile,
  type RepoPatch,
  type SpeciesRef,
  type Zone,
} from '@/core';
import { findZoneByName, movePlantOp, newZone, type Operation } from '@/data/actions';
import { newId } from '@/data/ids';
import { applyPatchToData } from '@/data/patch';

import { getServices } from './services';
import { useAppStore, type OperationResult } from './store';

const DEFAULT_LOCATION = {
  id: 'default',
  label: 'your area',
  lat: 45,
  lon: 0,
  timezone: 'UTC',
  hemisphere: 'north' as const,
};

function ai(data: AppData) {
  return getServices().ai(data.settings.deviceId);
}

function snapshot(): AppData {
  const data = useAppStore.getState().data;
  if (!data) throw new Error('App data not loaded');
  return data;
}

export async function identifyPhoto(input: {
  base64: string;
  mimeType?: string;
  hint?: string;
  signal?: AbortSignal;
}): Promise<IdentifyResponse> {
  const data = snapshot();
  return ai(data).identify(
    { imageBase64: input.base64, mimeType: input.mimeType, hint: input.hint },
    { signal: input.signal },
  );
}

/** Ask the AI for a care profile for this species in this spot. */
export async function requestProfile(
  data: AppData,
  input: {
    species: Pick<SpeciesRef, 'commonName' | 'scientificName'>;
    placement: Placement;
    zoneName: string;
  },
): Promise<{ profile: ProfileAIOutput; model: string; source: 'ai' | 'mock' }> {
  const location = data.settings.location ?? DEFAULT_LOCATION;
  const weather = useAppStore.getState().weather?.snapshot ?? null;
  const season = getSeason(location.lat, location.hemisphere, new Date(), location.timezone);
  const climate = buildClimateSummary(location, weather, season);
  return ai(data).profile({
    species: { commonName: input.species.commonName, scientificName: input.species.scientificName },
    placement: input.placement,
    zoneName: input.zoneName,
    climate,
  });
}

function toProfile(plantId: Id, version: number, out: ProfileAIOutput, model: string): PlantProfile {
  return {
    ...out,
    id: newId('prof'),
    plantId,
    version,
    generatedAt: new Date().toISOString(),
    model,
  };
}

export interface NewPlantInput {
  nickname: string;
  species: SpeciesRef;
  placement: Placement;
  zoneId?: Id;
  newZoneName?: string;
  photoUri?: string | null;
}

/**
 * Create a plant, its zone (if new) and its first AI profile in one undoable
 * operation. Returns the new plant and profile.
 */
export async function addPlant(input: NewPlantInput): Promise<{
  plant: Plant;
  profile: PlantProfile;
  result: OperationResult;
}> {
  const data = snapshot();
  const now = new Date();
  let zone: Zone | undefined = input.zoneId ? data.zones.find((z) => z.id === input.zoneId) : undefined;
  const patch: RepoPatch = {};
  if (!zone && input.newZoneName?.trim()) {
    zone =
      findZoneByName(data, input.newZoneName) ?? newZone(input.newZoneName, now, input.placement.setting);
    if (!data.zones.some((z) => z.id === zone!.id)) patch.upsertZones = [zone];
  }
  if (!zone) zone = data.zones[0] ?? newZone('Home', now, input.placement.setting);
  if (!data.zones.some((z) => z.id === zone!.id) && !patch.upsertZones) patch.upsertZones = [zone];

  const plant: Plant = {
    id: newId('plant'),
    nickname: input.nickname.trim() || input.species.commonName,
    species: input.species,
    zoneId: zone.id,
    placement: input.placement,
    photoUris: input.photoUri ? [input.photoUri] : [],
    createdAt: now.toISOString(),
    status: 'active',
  };
  const res = await requestProfile(data, {
    species: input.species,
    placement: input.placement,
    zoneName: zone.name,
  });
  const profile = toProfile(plant.id, 1, res.profile, res.model);
  patch.upsertPlants = [plant];
  patch.upsertProfiles = [profile];
  const op: Operation = {
    action: 'other',
    label: `Added ${plant.nickname} to ${zone.name}`,
    before: null,
    after: null,
    patch,
  };
  const result = await useAppStore.getState().run(op);
  return { plant, profile, result };
}

/** Build a new profile version for a plant as it is in `data`. */
async function nextProfilePatch(
  data: AppData,
  plantId: Id,
): Promise<{ profile: PlantProfile; patch: RepoPatch } | null> {
  const plant = data.plants.find((p) => p.id === plantId);
  if (!plant) return null;
  const zone = data.zones.find((z) => z.id === plant.zoneId);
  const current = latestProfiles(data.profiles)[plantId];
  const res = await requestProfile(data, {
    species: plant.species,
    placement: plant.placement,
    zoneName: zone?.name ?? 'Home',
  });
  const profile = toProfile(plantId, (current?.version ?? 0) + 1, res.profile, res.model);
  return { profile, patch: { upsertProfiles: [profile] } };
}

export async function regenerateProfile(plantId: Id): Promise<OperationResult | null> {
  const data = snapshot();
  const next = await nextProfilePatch(data, plantId);
  if (!next) return null;
  const plant = data.plants.find((p) => p.id === plantId)!;
  return useAppStore.getState().run({
    action: 'regenerateProfile',
    label: `New care plan for ${plant.nickname}`,
    before: null,
    after: null,
    patch: next.patch,
  });
}

/** Run an operation that changes placement and regenerate the plan in the same undoable step. */
export async function runWithReplan(op: Operation): Promise<OperationResult> {
  const data = snapshot();
  if (!op.regeneratePlantId) return useAppStore.getState().run(op);
  const preview = applyPatchToData(data, op.patch);
  let patch = op.patch;
  try {
    const next = await nextProfilePatch(preview, op.regeneratePlantId);
    if (next)
      patch = {
        ...op.patch,
        upsertProfiles: [...(op.patch.upsertProfiles ?? []), ...next.patch.upsertProfiles!],
      };
  } catch {
    // Keep the move even if the plan can't be refreshed.
  }
  return useAppStore.getState().run({ ...op, patch, regeneratePlantId: undefined });
}

export async function movePlantAndReplan(input: {
  plantId: Id;
  toZoneId?: Id;
  toZoneName?: string;
  placement?: Partial<Placement>;
}): Promise<OperationResult | null> {
  const op = movePlantOp(snapshot(), input, new Date());
  return op ? runWithReplan(op) : null;
}
