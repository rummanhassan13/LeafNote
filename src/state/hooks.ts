/**
 * Read hooks for screens. Everything derived (schedules, alerts, moods, brief
 * input) comes from the pure `computeDashboard` in src/core.
 */
import { useMemo } from 'react';

import {
  computeDashboard,
  latestProfiles,
  type AppData,
  type CareEvent,
  type Dashboard,
  type Id,
  type Plant,
  type PlantProfile,
  type Zone,
} from '@/core';

import { useAppStore } from './store';

export function useData(): AppData | null {
  return useAppStore((s) => s.data);
}

export function useSettings() {
  return useAppStore((s) => s.data?.settings ?? null);
}

export function useWeather() {
  return useAppStore((s) => s.weather);
}

/** Memoised dashboard for the current data + weather; recomputed each minute. */
export function useDashboard(): Dashboard | null {
  const data = useAppStore((s) => s.data);
  const weather = useAppStore((s) => s.weather?.snapshot ?? null);
  const clock = useAppStore((s) => s.clock);
  return useMemo(() => {
    if (!data) return null;
    // Minute-resolution "now" keeps memoisation stable between ticks.
    return computeDashboard(data, weather, new Date(Math.floor(clock / 60000) * 60000));
  }, [data, weather, clock]);
}

export interface PlantView {
  plant: Plant;
  zone: Zone | null;
  profile: PlantProfile | null;
  events: CareEvent[];
}

export function usePlant(id: Id | undefined): PlantView | null {
  const data = useAppStore((s) => s.data);
  return useMemo(() => {
    if (!data || !id) return null;
    const plant = data.plants.find((p) => p.id === id);
    if (!plant) return null;
    const profiles = latestProfiles(data.profiles);
    return {
      plant,
      zone: data.zones.find((z) => z.id === plant.zoneId) ?? null,
      profile: profiles[plant.id] ?? null,
      events: data.events.filter((e) => e.plantId === id).sort((a, b) => (a.at < b.at ? 1 : -1)),
    };
  }, [data, id]);
}

/** Active plants grouped by zone, zones in creation order, empty zones omitted. */
export function usePlantsByZone(): { zone: Zone; plants: Plant[] }[] {
  const data = useAppStore((s) => s.data);
  return useMemo(() => {
    if (!data) return [];
    const active = data.plants.filter((p) => p.status === 'active');
    return data.zones
      .map((zone) => ({ zone, plants: active.filter((p) => p.zoneId === zone.id) }))
      .filter((g) => g.plants.length > 0);
  }, [data]);
}
