import { computeDashboard, localDate } from '@/core';
import type { AppData, Settings } from '@/core/types';
import { buildScenarioSnapshot } from '@/weather';

import { defaultSettings, emptyAppData } from '../defaults';
import { createLocalRepo, createMemoryStorage } from '../localRepo';
import { createDemoSeed, DEMO_LOCATION, SEED_HISTORY_DAYS } from '../seed';

const NOW = new Date('2026-11-30T10:15:00Z');
const settings = (over: Partial<Settings> = {}): Settings => ({
  ...defaultSettings('dev_test'),
  onboarded: true,
  location: DEMO_LOCATION,
  ...over,
});

function seeded(now: Date, s: Settings = settings()): AppData {
  return { ...emptyAppData(s), ...createDemoSeed(now, s) };
}

function dashboard(now: Date, s: Settings = settings()) {
  const data = seeded(now, s);
  const loc = s.location ?? DEMO_LOCATION;
  return { data, dash: computeDashboard(data, buildScenarioSnapshot('normal', loc, now), now) };
}

const byNick = (data: AppData, nickname: string) => data.plants.find((p) => p.nickname === nickname)!.id;

describe('createDemoSeed', () => {
  it('produces a valid, linked shape', () => {
    const data = seeded(NOW);
    expect(data.zones.map((z) => z.name)).toEqual(['Living room', 'Bedroom', 'Balcony']);
    expect(data.plants).toHaveLength(6);
    expect(data.plants.map((p) => p.photoUris[0]).sort()).toEqual(
      ['seed:aloe', 'seed:basil', 'seed:monstera', 'seed:pothos', 'seed:rose', 'seed:snake_plant'].sort(),
    );
    const zoneIds = new Set(data.zones.map((z) => z.id));
    const plantIds = new Set(data.plants.map((p) => p.id));
    for (const p of data.plants) {
      expect(zoneIds.has(p.zoneId)).toBe(true);
      expect(p.status).toBe('active');
      expect(Date.parse(p.createdAt)).toBeLessThan(NOW.getTime());
    }
    const ids = new Set<string>();
    for (const e of data.events) {
      expect(plantIds.has(e.plantId)).toBe(true);
      expect(e.id.startsWith('seed_ev_')).toBe(true);
      expect(ids.has(e.id)).toBe(false);
      ids.add(e.id);
      expect(Date.parse(e.at)).toBeLessThanOrEqual(NOW.getTime());
      expect(NOW.getTime() - Date.parse(e.at)).toBeLessThanOrEqual((SEED_HISTORY_DAYS + 1) * 86_400_000);
    }
    const types = new Set(data.events.map((e) => e.type));
    for (const t of ['watered', 'checked', 'fertilized', 'rotated', 'repotted', 'moved', 'photo'] as const) {
      expect(types.has(t)).toBe(true);
    }
    expect(data.events.filter((e) => e.type === 'watered' && e.soilReading).length).toBeGreaterThan(5);
  });

  it('gives every plant a version-1 mock profile', () => {
    const data = seeded(NOW);
    for (const p of data.plants) {
      const profiles = data.profiles.filter((x) => x.plantId === p.id);
      expect(profiles).toHaveLength(1);
      expect(profiles[0]).toMatchObject({ version: 1, model: 'mock' });
      expect(profiles[0].baseWaterIntervalDays.autumn).toBeGreaterThan(0);
    }
  });

  it('is deterministic for a given now', () => {
    expect(createDemoSeed(NOW, settings())).toEqual(createDemoSeed(new Date(NOW), settings()));
    expect(createDemoSeed(NOW, settings())).not.toEqual(
      createDemoSeed(new Date(NOW.getTime() + 86_400_000), settings()),
    );
  });

  it('shows thirsty, soggy, thriving and a plant due tomorrow under normal weather', () => {
    const { data, dash } = dashboard(NOW);
    const moods = Object.values(dash.moods);
    expect(moods).toEqual(expect.arrayContaining(['thirsty', 'soggy', 'thriving']));
    expect(dash.moods[byNick(data, 'Basil')]).toBe('thirsty');
    expect(dash.schedules[byNick(data, 'Basil')].status).toBe('overdue');
    expect(dash.moods[byNick(data, 'Goldie')]).toBe('soggy');
    expect(dash.schedules[byNick(data, 'Rosie')].dueInDays).toBe(1);
    expect(dash.moods[byNick(data, 'Monty')]).toBe('thriving');
    expect(dash.due).toEqual([byNick(data, 'Basil')]);
  });

  it.each([
    '2026-01-15T07:00:00Z',
    '2026-04-02T23:30:00Z',
    '2026-07-20T12:00:00Z',
    '2026-10-31T00:20:00Z',
    '2026-03-29T01:30:00Z', // Lisbon DST switch
  ])('keeps the variety in every season (%s)', (iso) => {
    const now = new Date(iso);
    const { data, dash } = dashboard(now);
    expect(dash.moods[byNick(data, 'Basil')]).toBe('thirsty');
    expect(dash.moods[byNick(data, 'Goldie')]).toBe('soggy');
    expect(dash.schedules[byNick(data, 'Rosie')].dueInDays).toBe(1);
    expect(Object.values(dash.moods).filter((m) => m === 'thriving').length).toBeGreaterThanOrEqual(3);
  });

  it('works without a location (UTC defaults) and in the southern hemisphere', () => {
    for (const location of [
      null,
      {
        ...DEMO_LOCATION,
        id: 'geo:1',
        label: 'Hobart, Australia',
        lat: -42.9,
        lon: 147.3,
        timezone: 'Australia/Hobart',
        hemisphere: 'south' as const,
      },
    ]) {
      const s = settings({ location });
      const data = seeded(NOW, s);
      const dash = computeDashboard(data, null, NOW);
      expect(dash.moods[byNick(data, 'Basil')]).toBe('thirsty');
      expect(dash.moods[byNick(data, 'Goldie')]).toBe('soggy');
      expect(dash.schedules[byNick(data, 'Rosie')].dueInDays).toBe(1);
      expect(dash.today).toBe(localDate(NOW, location?.timezone ?? 'UTC'));
    }
  });

  it('loads through repo.loadDemo', async () => {
    const repo = createLocalRepo(createMemoryStorage(), { seed: createDemoSeed, now: () => NOW });
    await repo.init();
    await repo.updateSettings({ location: DEMO_LOCATION });
    await repo.loadDemo();
    const snap = await repo.snapshot();
    expect(snap.plants).toHaveLength(6);
    expect(snap.settings.location).toEqual(DEMO_LOCATION);
  });
});
