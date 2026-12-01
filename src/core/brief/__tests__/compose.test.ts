import { composeBriefInput, dueReason, weatherSummary } from '../compose';
import {
  gardenFixture,
  makeAlert,
  makeAppData,
  makeEvent,
  makePlant,
  makeWeather,
  TODAY,
} from '../../__tests__/fixtures';
import type { PlantSchedule } from '../../types';
import { mkSchedule, sooner } from './helpers';

describe('dueReason', () => {
  const plant = makePlant();
  it('prefers the strongest "sooner" reason', () => {
    expect(
      dueReason(
        mkSchedule('p1', 'due', 0, { explanation: [sooner('weather_hot_dry'), sooner('heat_spike')] }),
        plant,
        TODAY,
      ),
    ).toBe('a heatwave is on the way');
    expect(
      dueReason(
        mkSchedule('p1', 'due', 0, { explanation: [sooner('learned'), sooner('weather_hot_dry')] }),
        plant,
        TODAY,
      ),
    ).toBe("it's been hot on the balcony");
    expect(dueReason(mkSchedule('p1', 'due', 0, { explanation: [sooner('learned')] }), plant, TODAY)).toBe(
      'it dries out fast',
    );
  });
  it('falls back to overdue, no history, then days since watering', () => {
    expect(dueReason(mkSchedule('p1', 'overdue', -1), plant, TODAY)).toBe("it's 1 day overdue");
    expect(dueReason(mkSchedule('p1', 'overdue', -3), plant, TODAY)).toBe("it's 3 days overdue");
    expect(dueReason(mkSchedule('p1', 'due', 0, { lastWateredAt: null }), plant, TODAY)).toBe(
      'no watering logged yet',
    );
    expect(dueReason(mkSchedule('p1', 'due', 0), plant, TODAY)).toBe('it was last watered 7 days ago');
  });
  it('ignores reasons that pushed it later', () => {
    const s = mkSchedule('p1', 'due', 0, { explanation: [{ code: 'learned', effect: 'later', text: '' }] });
    expect(dueReason(s, plant, TODAY)).toBe('it was last watered 7 days ago');
  });
});

describe('weatherSummary', () => {
  it('summarises today in °C', () => {
    expect(weatherSummary(makeWeather({}, { 0: { tempMaxC: 31.2, tempMinC: 21.6, uvIndexMax: 8.6 } }))).toBe(
      '31°/22°, dry, UV 9',
    );
    expect(weatherSummary(makeWeather({}, { 0: { precipMm: 2 } }))).toBe('25°/15°, light rain, UV 5');
    expect(weatherSummary(makeWeather({}, { 0: { precipMm: 12, windGustMaxKmh: 45 } }))).toBe(
      '25°/15°, rain, windy, UV 5',
    );
  });
  it('uses the user’s units (QA: a °F user got °C in the brief)', () => {
    expect(weatherSummary(makeWeather({}, { 0: { tempMaxC: 22, tempMinC: 13 } }), 'F')).toBe(
      '72°/55°, dry, UV 5',
    );
  });
  it('is empty without weather or a row for today', () => {
    expect(weatherSummary(null)).toBe('');
    expect(weatherSummary({ ...makeWeather(), daily: [] })).toBe('');
  });
});

describe('composeBriefInput', () => {
  const plants = [
    makePlant({ id: 'a', nickname: 'A' }),
    makePlant({ id: 'b', nickname: 'B' }),
    makePlant({ id: 'c', nickname: 'C' }),
    makePlant({ id: 'd', nickname: 'D', zoneId: 'z-garden', setting: 'outdoor_ground' }),
    makePlant({ id: 'e', nickname: 'E', zoneId: 'z-garden', setting: 'outdoor_ground' }),
    makePlant({ id: 'f', nickname: 'F' }),
    makePlant({ id: 'g', nickname: 'G', status: 'archived' }),
    makePlant({ id: 'h', nickname: 'H', zoneId: 'missing' }),
    makePlant({ id: 'i', nickname: 'I' }),
  ];
  const data = makeAppData({
    zones: gardenFixture().data.zones,
    plants,
    events: [
      makeEvent({ plantId: 'c', type: 'checked', soilReading: 'still_wet', at: '2026-07-13T08:00:00Z' }),
      makeEvent({ id: 'rain:e:2026-07-15', plantId: 'e', type: 'rain_credit', at: '2026-07-15T05:00:00Z' }),
      makeEvent({ plantId: 'f', type: 'rain_credit', at: '2026-07-14T05:00:00Z' }),
      makeEvent({ plantId: 'i', type: 'rain_credit', at: '2026-07-15T06:00:00Z' }),
    ],
    alerts: [],
  });
  const schedules: Record<string, PlantSchedule> = {
    a: mkSchedule('a', 'due', 0),
    b: mkSchedule('b', 'overdue', -2, { reminderType: 'check' }),
    c: mkSchedule('c', 'recheck', 0),
    d: mkSchedule('d', 'postponed', 1),
    e: mkSchedule('e', 'ok', 5),
    f: mkSchedule('f', 'ok', 5),
    g: mkSchedule('g', 'due', 0),
    i: mkSchedule('i', 'ok', 5),
  };
  const input = composeBriefInput({
    data,
    schedules,
    alerts: [makeAlert(), makeAlert({ id: 'x', dismissedAt: '2026-07-15T07:00:00Z' })],
    weather: makeWeather(),
    today: TODAY,
  });

  it('lists what to do today, in order', () => {
    expect(input.items).toEqual([
      { plantId: 'a', kind: 'water', reason: 'it was last watered 7 days ago' },
      { plantId: 'b', kind: 'check', reason: "it's 2 days overdue" },
      { plantId: 'c', kind: 'recheck', reason: 'it was still wet on Monday' },
      { plantId: 'd', kind: 'skip', reason: "rain's on the way" },
      { plantId: 'e', kind: 'skip', reason: 'rain did the job' },
      { plantId: 'i', kind: 'skip', reason: 'rain did the job' },
    ]);
  });

  it('writes the weather in the settings’ units', () => {
    const f = composeBriefInput({
      data: { ...data, settings: { ...data.settings, units: 'F' } },
      schedules: {},
      alerts: [],
      weather: makeWeather(),
      today: TODAY,
    });
    expect(f.weatherSummary).toBe('77°/59°, dry, UV 5');
  });

  it('orders the most overdue first within a kind', () => {
    const r = composeBriefInput({
      data,
      schedules: { a: mkSchedule('a', 'due', 0), b: mkSchedule('b', 'overdue', -4) },
      alerts: [],
      weather: null,
      today: TODAY,
    });
    expect(r.items.map((i) => i.plantId)).toEqual(['b', 'a']);
  });

  it('includes plant names, zones, location, weather and undismissed alerts', () => {
    expect(input.plants.a).toEqual({ nickname: 'A', commonName: 'Sweet basil', zoneName: 'Balcony' });
    expect(input.plants.d.zoneName).toBe('Garden');
    expect(input.plants.h.zoneName).toBe('');
    expect(input.plants.g).toBeUndefined();
    expect(input.locationLabel).toBe('Lisbon, Portugal');
    expect(input.weatherSummary).toBe('25°/15°, dry, UV 5');
    expect(input.date).toBe(TODAY);
    expect(input.alerts).toEqual([
      {
        type: 'heatwave',
        severity: 'warning',
        zoneIds: ['z-balcony'],
        plantIds: ['p1'],
        title: 'Heatwave on the balcony',
      },
    ]);
  });

  it('handles re-checks without a reading, future re-checks and a missing location', () => {
    const r = composeBriefInput({
      data: makeAppData({
        plants: [makePlant({ id: 'a' }), makePlant({ id: 'b' })],
        settings: { ...data.settings, location: null },
      }),
      schedules: { a: mkSchedule('a', 'recheck', 0), b: mkSchedule('b', 'recheck', 1) },
      alerts: [],
      weather: null,
      today: TODAY,
    });
    expect(r.items).toEqual([{ plantId: 'a', kind: 'recheck', reason: 'it was still wet' }]);
    expect(r.locationLabel).toBe('');
    expect(r.weatherSummary).toBe('');
  });
});
