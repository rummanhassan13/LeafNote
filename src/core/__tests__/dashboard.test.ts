import { computeDashboard } from '../dashboard';
import { gardenFixture, makeAppData, makeEvent, makePlant, NOW } from './fixtures';

describe('computeDashboard — garden fixture', () => {
  const { data, weather, now } = gardenFixture();
  const d = computeDashboard(data, weather, now);

  it('uses the location timezone for today', () => {
    expect(d.today).toBe('2026-07-15');
  });

  it('issues rain credits for rained-on plants and counts them as watering', () => {
    expect(d.rainCredits.map((e) => e.id)).toEqual(['rain:rose:2026-07-15', 'rain:tomato:2026-07-15']);
    expect(d.schedules.rose.lastWateredAt).toBe(NOW.toISOString());
    expect(d.schedules.tomato.status).toBe('ok');
    expect(d.schedules.tomato.explanation.map((r) => r.code)).toContain('rain_credit');
  });

  it('schedules only active plants', () => {
    expect(Object.keys(d.schedules).sort()).toEqual(['basil', 'fern', 'rose', 'snake', 'tomato']);
    expect(d.schedules.basil).toMatchObject({ status: 'overdue', dueInDays: -2, season: 'summer' });
    expect(d.schedules.fern).toMatchObject({ status: 'recheck', dueInDays: 0, reminderType: 'check' });
    expect(d.schedules.snake).toMatchObject({ status: 'ok', reminderType: 'check' });
  });

  it('lists due, skipped and upcoming plants', () => {
    expect(d.due).toEqual(['basil', 'fern']);
    expect(d.skipped).toEqual(['rose', 'tomato']);
    expect(d.upcoming).toEqual([{ plantId: 'snake', dueInDays: 6 }]);
  });

  it('builds alerts with template copy, sorted, and keeps dismissals', () => {
    expect(d.alerts.map((a) => a.id)).toEqual([
      'heatwave:z-balcony:2026-07-17',
      'heatwave:z-garden:2026-07-17',
      'dry_air:z-living:2026-07-15',
      'high_uv:z-balcony:2026-07-15',
    ]);
    expect(d.alerts[0]).toMatchObject({
      title: 'Heatwave Friday on the balcony',
      message: '38° on Friday. Basil will feel it most.',
      copySource: 'template',
      severity: 'warning',
    });
    expect(d.alerts[1].message).toBe('38° on Friday. Rose and Tomato will feel it most.');
    expect(d.alerts[2].dismissedAt).toBe('2026-07-15T07:00:00.000Z');
    expect(d.activeAlerts.map((a) => a.type)).toEqual(['heatwave', 'heatwave', 'high_uv']);
  });

  it('derives moods', () => {
    expect(d.moods).toEqual({
      basil: 'thirsty',
      rose: 'thriving',
      tomato: 'thriving',
      fern: 'soggy',
      snake: 'thriving',
    });
  });

  it('composes the brief', () => {
    expect(d.briefInput.items).toEqual([
      { plantId: 'basil', kind: 'water', reason: 'a heatwave is on the way' },
      { plantId: 'fern', kind: 'recheck', reason: 'it was still wet on Monday' },
      { plantId: 'rose', kind: 'skip', reason: 'rain did the job' },
      { plantId: 'tomato', kind: 'skip', reason: 'rain did the job' },
    ]);
    expect(d.briefInput.weatherSummary).toBe('31°/22°, dry, UV 9');
    expect(d.templateBrief.headline).toBe('One to water, one to check, two to skip.');
    expect(d.templateBrief.sentences).toEqual([
      "Basil's thirsty. A heatwave is on the way.",
      'Re-check Fern: it was still wet on Monday.',
      'Skip Rose and Tomato today: rain did the job.',
      'Heatwave Friday on the balcony: water early and give them afternoon shade.',
    ]);
  });

  it('is idempotent once rain credits are persisted', () => {
    const again = computeDashboard({ ...data, events: [...data.events, ...d.rainCredits] }, weather, now);
    expect(again.rainCredits).toEqual([]);
    expect(again.schedules).toEqual(d.schedules);
    expect(again.due).toEqual(d.due);
  });
});

describe('computeDashboard — other cases', () => {
  it('postpones outdoor plants when rain is coming', () => {
    const fixture = gardenFixture();
    const { data, now } = fixture;
    const weather = { ...fixture.weather, rainLast24hMm: 0, rainNext12h: { mm: 8, probabilityPct: 90 } };
    const d = computeDashboard(data, weather, now);
    expect(d.rainCredits).toEqual([]);
    expect(d.schedules.tomato.status).toBe('postponed');
    expect(d.skipped).toEqual(['tomato']);
    expect(d.due).toEqual(['basil', 'fern']);
    expect(d.templateBrief.sentences).toContain("Skip Tomato today: rain's on the way.");
  });

  it('works without weather or location', () => {
    const plant = makePlant({ id: 'a', createdAt: '2026-07-14T08:00:00.000Z' });
    const data = makeAppData({ plants: [plant], settings: { ...makeAppData().settings, location: null } });
    const d = computeDashboard(data, null, NOW);
    expect(d.today).toBe('2026-07-15');
    expect(d.schedules.a).toMatchObject({ season: 'summer', baseIntervalDays: 5, dueInDays: 4 });
    expect(d.alerts).toEqual([]);
    expect(d.upcoming).toEqual([{ plantId: 'a', dueInDays: 4 }]);
    expect(d.templateBrief.headline).toBe('Nothing needs you today.');
    expect(d.briefInput.weatherSummary).toBe('');
  });

  it('respects the southern hemisphere season from the location', () => {
    const base = makeAppData();
    const data = makeAppData({
      plants: [makePlant({ id: 'a' })],
      events: [makeEvent({ plantId: 'a', at: '2026-07-14T08:00:00.000Z' })],
      settings: {
        ...base.settings,
        location: {
          id: 'l',
          label: 'Melbourne',
          lat: -37.8,
          lon: 145,
          timezone: 'Australia/Melbourne',
          hemisphere: 'south',
        },
      },
    });
    expect(computeDashboard(data, null, NOW).schedules.a.season).toBe('winter');
  });

  it('sorts due plants most overdue first and upcoming soonest first', () => {
    const plants = ['a', 'b', 'c', 'd'].map((id) => makePlant({ id, nickname: id }));
    const data = makeAppData({
      plants,
      settings: { ...makeAppData().settings, location: null },
      events: [
        makeEvent({ plantId: 'a', at: '2026-07-14T08:00:00.000Z' }), // +4
        makeEvent({ plantId: 'b', at: '2026-07-05T08:00:00.000Z' }), // -5
        makeEvent({ plantId: 'c', at: '2026-07-08T08:00:00.000Z' }), // -2
        makeEvent({ plantId: 'd', at: '2026-07-11T08:00:00.000Z' }), // +1
      ],
    });
    const d = computeDashboard(data, null, NOW);
    expect(d.due).toEqual(['b', 'c']);
    expect(d.upcoming).toEqual([
      { plantId: 'd', dueInDays: 1 },
      { plantId: 'a', dueInDays: 4 },
    ]);
  });
});
