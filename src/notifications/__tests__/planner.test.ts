import type { AppData, Plant, Settings, WeatherSnapshot } from '@/core/types';
import { defaultSettings, emptyAppData } from '@/data/defaults';
import { createDemoSeed, DEMO_LOCATION } from '@/data/seed';
import { buildScenarioSnapshot } from '@/weather';

import {
  GROUP_REMINDERS_OVER,
  planFingerprint,
  planInbox,
  planNotifications,
  type PlannedNotification,
} from '../planner';
import { parseClock, timezoneOffsetMs, zonedTime } from '../time';

// Lisbon is UTC+0 in winter, so 08:00 local = 08:00Z.
const NOW = new Date('2026-11-30T06:00:00Z');

function settings(over: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings('dev_test'),
    onboarded: true,
    notificationsEnabled: true,
    location: DEMO_LOCATION,
    ...over,
  };
}

function demo(now = NOW, over: Partial<Settings> = {}): AppData {
  const s = settings(over);
  return { ...emptyAppData(s), ...createDemoSeed(now, s) };
}

const normal = (now = NOW) => buildScenarioSnapshot('normal', DEMO_LOCATION, now);
const nick = (data: AppData, name: string) => data.plants.find((p) => p.nickname === name)!.id;
const byId = (plan: PlannedNotification[], id: string) => plan.find((n) => n.id === id);

describe('time helpers', () => {
  it('resolves wall-clock times in a timezone', () => {
    expect(zonedTime('2026-11-30', 8, 0, 'Europe/Lisbon').toISOString()).toBe('2026-11-30T08:00:00.000Z');
    expect(zonedTime('2026-07-10', 8, 0, 'Europe/Lisbon').toISOString()).toBe('2026-07-10T07:00:00.000Z');
    expect(zonedTime('2026-07-10', 8, 30, 'America/New_York').toISOString()).toBe('2026-07-10T12:30:00.000Z');
    expect(zonedTime('2026-07-10', 8, 0, 'Asia/Kolkata').toISOString()).toBe('2026-07-10T02:30:00.000Z');
  });

  it('handles DST gaps and unknown zones', () => {
    // 01:30 does not exist in Lisbon on 2026-03-29 (01:00 → 02:00).
    expect(zonedTime('2026-03-29', 1, 30, 'Europe/Lisbon').toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(zonedTime('2026-11-30', 8, 0, 'Not/AZone').toISOString()).toBe('2026-11-30T08:00:00.000Z');
    expect(timezoneOffsetMs(Date.parse('2026-07-10T12:00:00Z'), 'Europe/Lisbon')).toBe(3_600_000);
  });

  it('parses HH:mm with a safe fallback', () => {
    expect(parseClock('07:45')).toEqual({ hour: 7, minute: 45 });
    expect(parseClock('7:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseClock('25:00')).toEqual({ hour: 8, minute: 0 });
    expect(parseClock('')).toEqual({ hour: 8, minute: 0 });
  });
});

describe('planNotifications', () => {
  it('plans nothing before onboarding or without plants', () => {
    expect(planNotifications({ data: demo(NOW, { onboarded: false }), now: NOW })).toEqual([]);
    expect(planNotifications({ data: emptyAppData(settings()), now: NOW })).toEqual([]);
  });

  it('plans a morning brief per day at briefTime in the location timezone', () => {
    const plan = planNotifications({ data: demo(), now: NOW, weather: normal() });
    const briefs = plan.filter((n) => n.kind === 'brief');
    expect(briefs.map((b) => [b.id, b.fireAt])).toEqual([
      ['brief:2026-11-30', '2026-11-30T08:00:00.000Z'],
      ['brief:2026-12-01', '2026-12-01T08:00:00.000Z'],
      ['brief:2026-12-02', '2026-12-02T08:00:00.000Z'],
    ]);
    const summer = new Date('2026-07-10T05:00:00Z');
    const plan2 = planNotifications({
      data: demo(summer, { briefTime: '07:15' }),
      now: summer,
      weather: normal(summer),
    });
    expect(byId(plan2, 'brief:2026-07-10')?.fireAt).toBe('2026-07-10T06:15:00.000Z');
  });

  it('writes short, human brief copy', () => {
    const data = demo();
    const plan = planNotifications({ data, now: NOW, weather: normal() });
    const today = byId(plan, 'brief:2026-11-30')!;
    expect(today.title).toBe('One plant needs you today');
    expect(today.body).toMatch(/^Basil needs water\./);
    expect(today.plantIds).toEqual([nick(data, 'Basil')]);
    const tomorrow = byId(plan, 'brief:2026-12-01')!;
    expect(tomorrow.body).toContain('Rosie needs water.');
    expect(tomorrow.body.length).toBeLessThan(160);
  });

  it('plans one reminder per plant on its due day, 30 min after the brief', () => {
    const data = demo();
    const plan = planNotifications({ data, now: NOW, weather: normal() });
    const basil = byId(plan, `reminder:2026-11-30:${nick(data, 'Basil')}`)!;
    expect(basil).toMatchObject({
      kind: 'reminder',
      fireAt: '2026-11-30T08:30:00.000Z',
      title: 'Basil is thirsty',
    });
    expect(basil.body).toContain('How was the soil?');
    expect(basil.data).toMatchObject({
      leafnote: 1,
      kind: 'reminder',
      reminderType: 'water',
      date: '2026-11-30',
    });
    expect(byId(plan, `reminder:2026-12-01:${nick(data, 'Rosie')}`)?.fireAt).toBe('2026-12-01T08:30:00.000Z');
    // Goldie was still wet yesterday: a soil check, not a watering, on its re-check day.
    const goldie = plan.find((n) => n.kind === 'reminder' && n.plantIds.includes(nick(data, 'Goldie')))!;
    expect(goldie.title).toBe("Check Goldie's soil");
    expect(goldie.data.reminderType).toBe('check');
    // Monty is due in 3 days: outside the window.
    expect(plan.some((n) => n.kind === 'reminder' && n.plantIds.includes(nick(data, 'Monty')))).toBe(false);
  });

  it('projects repeat waterings inside the window', () => {
    const data = demo();
    const plan = planNotifications({ data, now: NOW, weather: normal() });
    const basilDays = plan
      .filter((n) => n.kind === 'reminder' && n.plantIds.includes(nick(data, 'Basil')))
      .map((n) => n.data.date);
    expect(basilDays[0]).toBe('2026-11-30');
    expect(basilDays.length).toBeGreaterThanOrEqual(2); // interval ≈ 2 days
  });

  it('never schedules in the past; a missed morning reminder moves to the evening', () => {
    const noon = new Date('2026-11-30T12:00:00Z');
    const data = demo(noon);
    const plan = planNotifications({ data, now: noon, weather: normal(noon) });
    expect(plan.every((n) => Date.parse(n.fireAt) > noon.getTime())).toBe(true);
    expect(byId(plan, 'brief:2026-11-30')).toBeUndefined();
    expect(byId(plan, `reminder:2026-11-30:${nick(data, 'Basil')}`)?.fireAt).toBe('2026-11-30T18:00:00.000Z');
    const late = new Date('2026-11-30T21:00:00Z');
    const plan2 = planNotifications({ data: demo(late), now: late, weather: normal(late) });
    expect(plan2.some((n) => n.data.date === '2026-11-30')).toBe(false);
  });

  it('has stable, unique ids and is deterministic', () => {
    const data = demo();
    const a = planNotifications({ data, now: NOW, weather: normal() });
    const b = planNotifications({ data, now: new Date(NOW.getTime() + 60_000), weather: normal() });
    expect(new Set(a.map((n) => n.id)).size).toBe(a.length);
    expect(b.map((n) => n.id)).toEqual(a.map((n) => n.id));
    expect([...a].sort((x, y) => x.fireAt.localeCompare(y.fireAt))).toEqual(a);
  });

  it('groups reminders when many plants are due the same day', () => {
    const base = demo();
    const basil = base.plants.find((p) => p.nickname === 'Basil')!;
    const clones: Plant[] = ['Mint', 'Thyme', 'Oregano'].map((nickname, i) => ({
      ...basil,
      id: `clone_${i}`,
      nickname,
    }));
    const data: AppData = {
      ...base,
      plants: [...base.plants, ...clones],
      profiles: [
        ...base.profiles,
        ...clones.map((c) => ({
          ...base.profiles.find((p) => p.plantId === basil.id)!,
          id: `pr_${c.id}`,
          plantId: c.id,
        })),
      ],
    };
    const plan = planNotifications({ data, now: NOW, weather: normal() });
    const today = plan.filter((n) => n.kind === 'reminder' && n.data.date === '2026-11-30');
    expect(today).toHaveLength(1);
    expect(today[0].id).toBe('reminder:2026-11-30:group');
    expect(today[0].plantIds.length).toBeGreaterThan(GROUP_REMINDERS_OVER);
    expect(today[0].title).toMatch(/need you$/);
  });

  it('sends warning+ alerts at brief time on their day', () => {
    const data = demo();
    const weather = buildScenarioSnapshot('heatwave', DEMO_LOCATION, NOW);
    const plan = planNotifications({ data, now: NOW, weather });
    const alert = plan.find((n) => n.kind === 'alert' && n.title.startsWith('Heatwave'))!;
    expect(alert.fireAt).toBe('2026-11-30T08:00:00.000Z');
    expect(alert.id).toMatch(/^alert:heatwave:/);
    expect(alert.data.alertId).toBeDefined();
    expect(byId(plan, 'brief:2026-11-30')!.body).toContain('Heatwave');
  });

  it('warns about a cold snap the evening before', () => {
    const data = demo();
    const w = normal();
    const tomorrow = '2026-12-01';
    const weather: WeatherSnapshot = {
      ...w,
      daily: w.daily.map((d) => (d.date === tomorrow ? { ...d, tempMinC: -3, tempMaxC: 4 } : d)),
    };
    const plan = planNotifications({ data, now: NOW, weather });
    const cold = plan.find(
      (n) => n.kind === 'alert' && n.id.includes(`cold_snap`) && n.data.date === tomorrow,
    );
    expect(cold).toBeDefined();
    expect(cold!.fireAt).toBe('2026-11-30T18:00:00.000Z');
    expect(cold!.body).toMatch(/^Tomorrow: /);
  });

  it('skips dismissed alerts', () => {
    const weather = buildScenarioSnapshot('heatwave', DEMO_LOCATION, NOW);
    const data = demo();
    const first = planNotifications({ data, now: NOW, weather }).find((n) => n.kind === 'alert')!;
    const dismissed: AppData = {
      ...data,
      alerts: [
        {
          ...({} as AppData['alerts'][number]),
          id: first.data.alertId as string,
          dismissedAt: NOW.toISOString(),
        },
      ],
    };
    const plan = planNotifications({ data: dismissed, now: NOW, weather });
    expect(plan.some((n) => n.id === first.id)).toBe(false);
  });
});

describe('planInbox', () => {
  const nine = new Date('2026-11-30T09:00:00Z');

  it("returns today's items whose time has come", () => {
    const data = demo(nine);
    const items = planInbox({ data, now: nine, weather: normal(nine) });
    expect(items.map((i) => i.id)).toEqual(
      expect.arrayContaining(['brief:2026-11-30', `reminder:2026-11-30:${nick(data, 'Basil')}`]),
    );
    expect(items.every((i) => i.readAt === null && Date.parse(i.at) <= nine.getTime())).toBe(true);
    expect(items.some((i) => i.id.includes('2026-12-01'))).toBe(false);
  });

  it('keeps the morning reminder slot (no evening slide) and skips existing items', () => {
    const data = demo(nine);
    const items = planInbox({ data, now: nine, weather: normal(nine) });
    expect(items.find((i) => i.kind === 'reminder')?.at).toBe('2026-11-30T08:30:00.000Z');
    const again = planInbox({ data: { ...data, inbox: items }, now: nine, weather: normal(nine) });
    expect(again).toEqual([]);
  });

  it('is empty before the brief time', () => {
    expect(planInbox({ data: demo(), now: NOW, weather: normal() })).toEqual([]);
  });
});

describe('planFingerprint', () => {
  it('ignores inbox writes but tracks care events and settings', () => {
    const data = demo();
    const fp = planFingerprint(data, null);
    expect(
      planFingerprint(
        {
          ...data,
          inbox: [{ id: 'x', kind: 'brief', title: '', body: '', plantIds: [], at: '', readAt: null }],
        },
        null,
      ),
    ).toBe(fp);
    expect(planFingerprint({ ...data, events: data.events.slice(1) }, null)).not.toBe(fp);
    expect(planFingerprint({ ...data, settings: { ...data.settings, briefTime: '09:00' } }, null)).not.toBe(
      fp,
    );
  });
});

it('web and native modules expose the same API (compile-time)', () => {
  const parity: [typeof import('../os.web')] extends [typeof import('../os')] ? true : false = true;
  expect(parity).toBe(true);
});
