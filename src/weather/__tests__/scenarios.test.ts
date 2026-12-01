import { GENERIC_SPECIES, SPECIES } from '@/ai/mock/species';
import type { Location, WeatherDay, WeatherSnapshot } from '@/core/types';

import { addDays } from '../dates';
import { buildScenarioSnapshot, SYNTHETIC_SCENARIOS, type SyntheticScenario } from '../scenarios';

/** Thresholds used by the alert engine (mirrored here to pin the scenario data). */
const T = {
  heat: 35,
  heavyRain: 10,
  gust: 50,
  cold: 5,
  dryAir: 30,
  uv: 8,
  rainCredit: 5,
  postponeMm: 5,
  postponePct: 70,
};

type Signal = 'heatwave' | 'heavy_rain' | 'strong_wind' | 'cold_snap' | 'dry_air' | 'high_uv';

function daySignals(d: WeatherDay): Set<Signal> {
  const s = new Set<Signal>();
  if (d.tempMaxC >= T.heat) s.add('heatwave');
  if (d.precipMm >= T.heavyRain) s.add('heavy_rain');
  if (d.windGustMaxKmh >= T.gust) s.add('strong_wind');
  if (d.tempMinC <= T.cold) s.add('cold_snap');
  if (d.humidityMeanPct < T.dryAir) s.add('dry_air');
  if (d.uvIndexMax >= T.uv) s.add('high_uv');
  return s;
}

const rainCredit = (s: WeatherSnapshot) => s.rainLast24hMm >= T.rainCredit;
const rainPostpone = (s: WeatherSnapshot) =>
  s.rainNext12h.mm >= T.postponeMm && s.rainNext12h.probabilityPct >= T.postponePct;

const lisbon: Location = {
  id: 'geo:2267057',
  label: 'Lisbon, Portugal',
  lat: 38.7,
  lon: -9.1,
  timezone: 'Europe/Lisbon',
  hemisphere: 'north',
  country: 'Portugal',
};
const NOW = new Date('2026-11-30T12:00:00Z');

const snap = (s: SyntheticScenario, loc = lisbon, now = NOW) => buildScenarioSnapshot(s, loc, now);
const todayRow = (s: WeatherSnapshot) => s.daily.find((d) => d.date === s.today)!;
const futureRows = (s: WeatherSnapshot) => s.daily.filter((d) => d.date >= s.today);

/** Signals each scenario is ALLOWED to raise on today/future days. */
const ALLOWED: Record<SyntheticScenario, Signal[]> = {
  normal: [],
  heatwave: ['heatwave', 'high_uv'],
  storm: ['heavy_rain', 'strong_wind'],
  cold_snap: ['cold_snap'],
  dry_air: ['dry_air'],
};

describe('buildScenarioSnapshot: shape', () => {
  it.each(SYNTHETIC_SCENARIOS)('%s has 3 past days, today and 6 forecast days', (name) => {
    const s = snap(name);
    expect(s.source).toBe('scenario');
    expect(s.scenario).toBe(name);
    expect(s.locationKey).toBe('38.7,-9.1');
    expect(s.timezone).toBe('Europe/Lisbon');
    expect(s.today).toBe('2026-11-30');
    expect(s.daily.map((d) => d.date)).toEqual(
      Array.from({ length: 10 }, (_, i) => addDays('2026-11-30', i - 3)),
    );
    expect(s.current).not.toBeNull();
    expect(s.fetchedAt).toBe(NOW.toISOString());
    for (const d of s.daily) {
      expect(d.tempMinC).toBeLessThan(d.tempMaxC);
      expect(d.precipProbPct).toBeGreaterThanOrEqual(0);
      expect(d.precipProbPct).toBeLessThanOrEqual(100);
    }
  });

  it('is deterministic and returns fresh objects', () => {
    const a = snap('storm');
    const b = snap('storm');
    expect(a).toEqual(b);
    a.daily[0].tempMaxC = 99;
    a.rainNext12h.mm = 0;
    expect(snap('storm').daily[0].tempMaxC).not.toBe(99);
    expect(snap('storm').rainNext12h.mm).toBeGreaterThan(0);
  });

  it('dates "today" in the location timezone, not the machine timezone', () => {
    const now = new Date('2026-11-30T23:30:00Z');
    expect(snap('normal', { ...lisbon, timezone: 'Australia/Sydney' }, now).today).toBe('2026-12-01');
    expect(snap('normal', { ...lisbon, timezone: 'America/Los_Angeles' }, now).today).toBe('2026-11-30');
  });
});

describe('buildScenarioSnapshot: alert thresholds', () => {
  it.each(SYNTHETIC_SCENARIOS)('%s raises nothing beyond its own alerts today or later', (name) => {
    const s = snap(name);
    for (const d of futureRows(s)) {
      for (const sig of daySignals(d))
        expect({ date: d.date, sig, ok: ALLOWED[name].includes(sig) }).toMatchObject({ ok: true });
    }
    if (name !== 'storm') {
      expect(rainCredit(s)).toBe(false);
      expect(rainPostpone(s)).toBe(false);
    }
  });

  it('normal crosses no threshold on any day', () => {
    const s = snap('normal');
    for (const d of s.daily) expect([...daySignals(d)]).toEqual([]);
    expect(rainCredit(s)).toBe(false);
    expect(rainPostpone(s)).toBe(false);
  });

  it('only cold_snap dips below any species’ comfortable minimum (open-air cold-snap rule)', () => {
    // The engine also raises a cold snap for open-air plants at or below their own
    // idealTempC.min — not just at 5 °C — so the other scenarios must stay above all of them.
    const warmest = Math.max(GENERIC_SPECIES.idealTempC.min, ...SPECIES.map((sp) => sp.idealTempC.min));
    for (const name of SYNTHETIC_SCENARIOS.filter((n) => n !== 'cold_snap')) {
      for (const d of futureRows(snap(name))) expect(d.tempMinC).toBeGreaterThan(warmest);
    }
  });

  it('heatwave: 38–40 °C today and the next 2 days, high ET0 and UV, no rain', () => {
    const s = snap('heatwave');
    const i = s.daily.findIndex((d) => d.date === s.today);
    for (const d of s.daily.slice(i, i + 3)) {
      expect(d.tempMaxC).toBeGreaterThanOrEqual(38);
      expect(d.tempMaxC).toBeLessThanOrEqual(40.5);
      expect(daySignals(d).has('heatwave')).toBe(true);
    }
    for (const d of s.daily.slice(0, i + 1)) {
      expect(d.et0Mm).toBeGreaterThanOrEqual(6.5);
      expect(d.et0Mm).toBeLessThanOrEqual(7.5);
    }
    const t = todayRow(s);
    expect(t.tempMinC).toBeGreaterThanOrEqual(24);
    expect(t.uvIndexMax).toBeGreaterThanOrEqual(9);
    expect(t.humidityMeanPct).toBeGreaterThanOrEqual(30);
    expect(t.humidityMeanPct).toBeLessThanOrEqual(40);
    expect(s.daily.every((d) => d.precipMm === 0)).toBe(true);
  });

  it('storm: heavy rain, strong gusts, rain credit and postpone today', () => {
    const s = snap('storm');
    const t = todayRow(s);
    expect(t.precipMm).toBeGreaterThanOrEqual(22);
    expect(t.precipMm).toBeLessThanOrEqual(30);
    expect(t.precipProbPct).toBe(95);
    expect(t.windGustMaxKmh).toBeGreaterThanOrEqual(70);
    expect(t.windGustMaxKmh).toBeLessThanOrEqual(80);
    expect(daySignals(t)).toEqual(new Set(['heavy_rain', 'strong_wind']));
    expect(s.rainLast24hMm).toBeGreaterThanOrEqual(12);
    expect(s.rainNext12h.mm).toBeGreaterThanOrEqual(12);
    expect(s.rainNext12h.probabilityPct).toBeGreaterThanOrEqual(90);
    expect(rainCredit(s) && rainPostpone(s)).toBe(true);
    expect(t.et0Mm).toBeCloseTo(1.5, 0);
    expect(t.humidityMeanPct).toBeGreaterThanOrEqual(88);
  });

  it('cold_snap: −3 to 1 °C minimum today and tomorrow', () => {
    const s = snap('cold_snap');
    const i = s.daily.findIndex((d) => d.date === s.today);
    for (const d of s.daily.slice(i, i + 2)) {
      expect(d.tempMinC).toBeGreaterThanOrEqual(-3.5);
      expect(d.tempMinC).toBeLessThanOrEqual(1);
      expect(d.tempMaxC).toBeLessThanOrEqual(6);
    }
    expect(daySignals(todayRow(s))).toEqual(new Set(['cold_snap']));
    expect(todayRow(s).et0Mm).toBeLessThanOrEqual(1.2);
  });

  it('dry_air: 20–25 % humidity today, warm but not hot', () => {
    const t = todayRow(snap('dry_air'));
    expect(t.humidityMeanPct).toBeGreaterThanOrEqual(20);
    expect(t.humidityMeanPct).toBeLessThanOrEqual(25);
    expect(daySignals(t)).toEqual(new Set(['dry_air']));
    expect(t.tempMaxC).toBeCloseTo(27, 0);
    expect(t.et0Mm).toBeCloseTo(5.5, 0);
    expect(t.uvIndexMax).toBeCloseTo(6, 0);
  });
});
