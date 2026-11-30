import { detectRainCredit, rainCreditId, rainCreditMm, rainExpectedSoon } from '../rain';
import { makeEvent, makePlant, makeWeather, NOW } from '../../__tests__/fixtures';
import type { Setting } from '../../types';

describe('detectRainCredit', () => {
  const garden = makePlant({ setting: 'outdoor_ground' });
  const wet = makeWeather({ rainLast24hMm: 8 });

  it('credits ≥5 mm of rain to plants in the ground or outdoor pots', () => {
    for (const setting of ['outdoor_ground', 'outdoor_pot'] as Setting[]) {
      const credit = detectRainCredit({ plant: makePlant({ setting }), events: [], weather: wet, now: NOW });
      expect(credit).toEqual({
        id: 'rain:p1:2026-07-15',
        plantId: 'p1',
        type: 'rain_credit',
        soilReading: null,
        note: '8 mm of rain',
        at: NOW.toISOString(),
        source: 'auto',
      });
    }
  });

  it('credits exactly 5 mm but not 4.9 mm', () => {
    expect(
      detectRainCredit({ plant: garden, events: [], weather: makeWeather({ rainLast24hMm: 5 }), now: NOW }),
    ).not.toBeNull();
    expect(
      detectRainCredit({ plant: garden, events: [], weather: makeWeather({ rainLast24hMm: 4.9 }), now: NOW }),
    ).toBeNull();
  });

  it.each(['balcony', 'indoor', 'indoor_window'] as Setting[])('never credits %s plants', (setting) => {
    expect(
      detectRainCredit({ plant: makePlant({ setting }), events: [], weather: wet, now: NOW }),
    ).toBeNull();
  });

  it('returns null without weather', () => {
    expect(detectRainCredit({ plant: garden, events: [], weather: null, now: NOW })).toBeNull();
  });

  it('dedupes per plant per local day', () => {
    const sameId = makeEvent({
      id: rainCreditId('p1', '2026-07-15'),
      type: 'rain_credit',
      at: '2026-07-15T01:00:00Z',
    });
    expect(detectRainCredit({ plant: garden, events: [sameId], weather: wet, now: NOW })).toBeNull();
    const sameDay = makeEvent({ id: 'other', type: 'rain_credit', at: '2026-07-15T05:00:00Z' });
    expect(detectRainCredit({ plant: garden, events: [sameDay], weather: wet, now: NOW })).toBeNull();
    const yesterday = makeEvent({ id: 'y', type: 'rain_credit', at: '2026-07-14T05:00:00Z' });
    expect(detectRainCredit({ plant: garden, events: [yesterday], weather: wet, now: NOW })).not.toBeNull();
    const otherPlant = makeEvent({ id: 'o', plantId: 'p2', type: 'rain_credit', at: '2026-07-15T05:00:00Z' });
    expect(detectRainCredit({ plant: garden, events: [otherPlant], weather: wet, now: NOW })).not.toBeNull();
    const watered = makeEvent({ type: 'watered', at: '2026-07-15T05:00:00Z' });
    expect(detectRainCredit({ plant: garden, events: [watered], weather: wet, now: NOW })).not.toBeNull();
  });

  it('uses the weather timezone for "today"', () => {
    const lateNight = makeEvent({ id: 'x', type: 'rain_credit', at: '2026-07-14T23:30:00Z' });
    const lisbon = makeWeather({ rainLast24hMm: 8, timezone: 'Europe/Lisbon' });
    expect(detectRainCredit({ plant: garden, events: [lateNight], weather: lisbon, now: NOW })).toBeNull();
    expect(detectRainCredit({ plant: garden, events: [lateNight], weather: wet, now: NOW })).not.toBeNull();
  });

  it('rounds the mm in the note', () => {
    const credit = detectRainCredit({
      plant: garden,
      events: [],
      weather: makeWeather({ rainLast24hMm: 7.46 }),
      now: NOW,
    });
    expect(credit?.note).toBe('7.5 mm of rain');
  });
});

describe('rainCreditMm', () => {
  it('reads the amount from the note', () => {
    expect(rainCreditMm(makeEvent({ note: '8 mm of rain' }))).toBe(8);
    expect(rainCreditMm(makeEvent({ note: '7.5mm' }))).toBe(7.5);
    expect(rainCreditMm(makeEvent({ note: 'rain' }))).toBeNull();
    expect(rainCreditMm(makeEvent({ note: null }))).toBeNull();
  });
});

describe('rainExpectedSoon', () => {
  const w = (mm: number, probabilityPct: number) => makeWeather({ rainNext12h: { mm, probabilityPct } });
  it('needs both ≥5 mm and ≥70%', () => {
    expect(rainExpectedSoon(w(5, 70))).toBe(true);
    expect(rainExpectedSoon(w(4.9, 90))).toBe(false);
    expect(rainExpectedSoon(w(20, 69))).toBe(false);
    expect(rainExpectedSoon(null)).toBe(false);
  });
});
