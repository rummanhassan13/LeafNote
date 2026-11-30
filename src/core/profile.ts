import type { Id, PlantProfile } from './types';

/** The profile fields the engine reads. */
export type EngineProfile = Pick<
  PlantProfile,
  'baseWaterIntervalDays' | 'lightNeed' | 'idealTempC' | 'humidityNeed' | 'droughtTolerance' | 'rotRisk'
>;

/** Defaults used when a plant has no profile yet. */
export function fallbackProfileValues(): EngineProfile {
  return {
    baseWaterIntervalDays: { spring: 7, summer: 5, autumn: 9, winter: 14 },
    lightNeed: 'medium',
    idealTempC: { min: 5, max: 30 },
    humidityNeed: 'medium',
    droughtTolerance: 'medium',
    rotRisk: 'medium',
  };
}

/** Highest-version profile per plant. */
export function latestProfiles(profiles: PlantProfile[]): Record<Id, PlantProfile> {
  const out: Record<Id, PlantProfile> = {};
  for (const p of profiles) {
    const current = out[p.plantId];
    if (!current || p.version > current.version) out[p.plantId] = p;
  }
  return out;
}
