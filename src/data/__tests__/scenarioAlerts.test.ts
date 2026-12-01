/**
 * QA: what the developer weather scenarios show on the demo garden.
 * Runs the real seed → engine path (computeDashboard) for every scenario, so
 * the scenario data can't drift from the alert rules again (the Normal, Storm
 * and Dry air scenarios used to raise a "Cold snap" for Basil: their 12–14 °C
 * lows were below Basil's 16 °C comfortable minimum).
 */
import { buildClimateSummary } from '@/ai/context';
import { mockProfile } from '@/ai/mock/profile';
import { addDaysToDate, computeDashboard, getSeason } from '@/core';
import type { AlertType, AppData, Plant, PlantProfile, Settings } from '@/core/types';
import { buildScenarioSnapshot, SYNTHETIC_SCENARIOS, type SyntheticScenario } from '@/weather';

import { defaultSettings, emptyAppData } from '../defaults';
import { createDemoSeed, DEMO_LOCATION } from '../seed';

const settings: Settings = { ...defaultSettings('dev_test'), onboarded: true, location: DEMO_LOCATION };

function demo(now: Date): AppData {
  return { ...emptyAppData(settings), ...createDemoSeed(now, settings) };
}

/** Alert types the Today screen shows (valid today or tomorrow). */
function shownAlerts(data: AppData, scenario: SyntheticScenario, now: Date) {
  const dash = computeDashboard(data, buildScenarioSnapshot(scenario, DEMO_LOCATION, now), now);
  const tomorrow = addDaysToDate(dash.today, 1);
  const shown = dash.activeAlerts.filter((a) => a.validFor >= dash.today && a.validFor <= tomorrow);
  return { dash, shown, types: [...new Set(shown.map((a) => a.type))].sort() as AlertType[] };
}

/** A Boston fern (humidity need: high) in the living room. */
function withFern(data: AppData, now: Date): AppData {
  const plant: Plant = {
    id: 'qa_fern',
    nickname: 'Fernanda',
    species: { commonName: 'Boston Fern', scientificName: 'Nephrolepis exaltata', source: 'user' },
    zoneId: 'seed_zone_living',
    placement: {
      setting: 'indoor',
      window: null,
      sunHours: 'none',
      nearby: 'none',
      pot: { size: 'M', material: 'plastic', drainage: true },
    },
    photoUris: [],
    createdAt: now.toISOString(),
    status: 'active',
  };
  const out = mockProfile({
    species: plant.species,
    placement: plant.placement,
    zoneName: 'Living room',
    climate: buildClimateSummary(DEMO_LOCATION, null, getSeason(38.7, 'north', now, 'Europe/Lisbon')),
  });
  const profile: PlantProfile = {
    ...out,
    id: 'qa_fern_profile',
    plantId: plant.id,
    version: 1,
    generatedAt: now.toISOString(),
    model: 'mock',
  };
  expect(profile.humidityNeed).toBe('high');
  return { ...data, plants: [...data.plants, plant], profiles: [...data.profiles, profile] };
}

const EXPECTED: Record<SyntheticScenario, AlertType[]> = {
  normal: [],
  heatwave: ['heatwave'],
  storm: ['heavy_rain', 'strong_wind'],
  cold_snap: ['cold_snap'],
  // No demo plant needs high humidity, so dry air raises nothing on the demo garden alone.
  dry_air: [],
};

describe.each([
  ['winter', new Date('2026-12-01T09:30:00Z')],
  ['summer', new Date('2026-07-15T08:00:00Z')],
  ['spring evening', new Date('2026-04-02T19:00:00Z')],
])('demo garden × scenarios (%s)', (_label, now) => {
  it.each(SYNTHETIC_SCENARIOS)('%s shows exactly its own alerts', (scenario) => {
    expect(shownAlerts(demo(now), scenario, now).types).toEqual(EXPECTED[scenario]);
  });

  it('dry air warns about a high-humidity plant', () => {
    const { shown } = shownAlerts(withFern(demo(now), now), 'dry_air', now);
    expect(shown.map((a) => [a.type, a.plantIds])).toEqual([['dry_air', ['qa_fern']]]);
  });

  it('the brief headline follows the scenario', () => {
    const headline = (s: SyntheticScenario) => shownAlerts(demo(now), s, now).dash.briefInput;
    expect(headline('heatwave').alerts.map((a) => a.type)).toContain('heatwave');
    expect(headline('normal').alerts).toEqual([]);
  });
});
