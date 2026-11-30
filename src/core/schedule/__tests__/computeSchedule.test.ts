import { computeSchedule, type ComputeScheduleInput } from '../computeSchedule';
import { makeEvent, makePlant, makeProfile, makeWeather, NOW } from '../../__tests__/fixtures';
import type { CareEvent, PlantSchedule, ScheduleReason, Setting } from '../../types';

const at = (date: string, time = '08:00') => `${date}T${time}:00.000Z`;
const watered = (date: string) => makeEvent({ type: 'watered', at: at(date) });
const checked = (date: string, soilReading: CareEvent['soilReading']) =>
  makeEvent({ type: 'checked', soilReading, at: at(date) });

function run(overrides: Partial<ComputeScheduleInput> & { setting?: Setting } = {}): PlantSchedule {
  const { setting = 'balcony', ...rest } = overrides;
  return computeSchedule({
    plant: makePlant({ setting }),
    profile: makeProfile(),
    events: [],
    weather: makeWeather(),
    now: NOW,
    timezone: 'UTC',
    ...rest,
  });
}

const reason = (s: PlantSchedule, code: ScheduleReason['code']) => s.explanation.find((r) => r.code === code);
const codes = (s: PlantSchedule) => s.explanation.map((r) => r.code);
const et0 = (mm: number) => ({ [-3]: { et0Mm: mm }, [-2]: { et0Mm: mm }, [-1]: { et0Mm: mm } });

describe('computeSchedule — basics', () => {
  it('schedules base interval from the last watering', () => {
    const s = run({ events: [watered('2026-07-10')] });
    expect(s).toMatchObject({
      plantId: 'p1',
      nextWaterAt: at('2026-07-17'),
      status: 'ok',
      dueInDays: 2,
      season: 'summer',
      baseIntervalDays: 7,
      learnedFactor: 1,
      intervalDays: 7,
      lastWateredAt: at('2026-07-10'),
      reminderType: 'water',
    });
    expect(s.weatherFactor).toBeCloseTo(1);
    expect(s.explanation).toEqual([
      { code: 'base_season', effect: 'neutral', text: 'Summer pace: every 7 days' },
    ]);
  });

  it('is due today and overdue in the past', () => {
    expect(run({ events: [watered('2026-07-08')] })).toMatchObject({ status: 'due', dueInDays: 0 });
    expect(run({ events: [watered('2026-07-05')] })).toMatchObject({ status: 'overdue', dueInDays: -3 });
  });

  it('uses whole local calendar days in the user timezone', () => {
    // watered 23:30 UTC on the 7th = 00:30 on the 8th in Lisbon → due on the 15th there.
    const events = [makeEvent({ at: '2026-07-07T23:30:00.000Z' })];
    expect(run({ events, timezone: 'UTC' }).dueInDays).toBe(-1);
    expect(run({ events, timezone: 'Europe/Lisbon' }).dueInDays).toBe(0);
  });

  it('assumes the plant was watered when it was added if there is no history', () => {
    const s = run();
    expect(s.lastWateredAt).toBeNull();
    expect(s.nextWaterAt).toBe('2026-06-08T09:00:00.000Z');
    expect(s.status).toBe('overdue');
    expect(reason(s, 'no_history')).toEqual({
      code: 'no_history',
      effect: 'neutral',
      text: 'No watering logged yet → counting from when you added it',
    });
  });

  it('uses fallback profile values when there is no profile', () => {
    const s = run({ profile: null, events: [watered('2026-07-10')] });
    expect(s.baseIntervalDays).toBe(5);
    expect(s.reminderType).toBe('water');
    expect(s.explanation[0].text).toBe('Summer pace: every 5 days');
  });

  it('picks the season from latitude and hemisphere', () => {
    expect(run({ hemisphere: 'south', lat: -35 })).toMatchObject({ season: 'winter', baseIntervalDays: 10 });
    expect(run({ hemisphere: 'south', lat: -10 })).toMatchObject({ season: 'summer', baseIntervalDays: 7 });
  });

  it('says "every day" for a 1-day base', () => {
    const profile = makeProfile({ baseWaterIntervalDays: { spring: 1, summer: 1, autumn: 1, winter: 1 } });
    expect(run({ profile }).explanation[0].text).toBe('Summer pace: every day');
  });

  it('ignores other plants and future events', () => {
    const events = [
      makeEvent({ plantId: 'other', at: at('2026-07-14') }),
      makeEvent({ at: at('2026-07-20') }),
      watered('2026-07-10'),
    ];
    expect(run({ events }).lastWateredAt).toBe(at('2026-07-10'));
  });

  it('works without weather', () => {
    const s = run({ weather: null, events: [watered('2026-07-10')] });
    expect(s.weatherFactor).toBe(1);
    expect(s.intervalDays).toBe(7);
  });
});

describe('computeSchedule — factors and explanation', () => {
  it('learned factor: dries out fast → sooner', () => {
    const events = [
      checked('2026-07-01', 'bone_dry'),
      checked('2026-07-02', 'bone_dry'),
      watered('2026-07-10'),
    ];
    const s = run({ events });
    expect(s.learnedFactor).toBeCloseTo(0.64);
    expect(s.intervalDays).toBe(4); // 7 × 0.64 = 4.48
    expect(reason(s, 'learned')).toEqual({
      code: 'learned',
      effect: 'sooner',
      text: 'Your soil checks say it dries out fast → 3 days sooner',
    });
  });

  it('learned factor: stays wet → later', () => {
    const events = [
      makeEvent({ type: 'watered', soilReading: 'still_wet', at: at('2026-07-01') }),
      makeEvent({ type: 'watered', soilReading: 'still_wet', at: at('2026-07-10') }),
    ];
    const s = run({ events });
    expect(s.intervalDays).toBe(9); // 7 × 1.3225 = 9.26
    expect(reason(s, 'learned')).toMatchObject({
      effect: 'later',
      text: expect.stringContaining('2 days later'),
    });
  });

  it('omits factors that move the date by 0 days', () => {
    const s = run({ events: [checked('2026-07-01', 'dry'), watered('2026-07-10')] }); // 7 × 0.92 = 6.44 → 6
    expect(reason(s, 'learned')?.text).toContain('1 day sooner');
    const s2 = run({ setting: 'indoor', weather: makeWeather({}, et0(7)), events: [watered('2026-07-10')] });
    expect(codes(s2)).toEqual(['base_season']);
  });

  it('hot, dry week on the balcony → sooner', () => {
    const s = run({ weather: makeWeather({}, et0(7)), events: [watered('2026-07-10')] });
    expect(s.intervalDays).toBe(5); // 7 × 0.66 = 4.62
    expect(reason(s, 'weather_hot_dry')).toEqual({
      code: 'weather_hot_dry',
      effect: 'sooner',
      text: 'Hot, dry week on the balcony → 2 days sooner',
    });
  });

  it('cool, damp week in the garden → later', () => {
    const s = run({
      setting: 'outdoor_ground',
      weather: makeWeather({}, et0(1.75)),
      events: [watered('2026-07-10')],
    });
    expect(s.weatherFactor).toBe(1.5);
    expect(s.intervalDays).toBe(11);
    expect(reason(s, 'weather_cool_humid')).toEqual({
      code: 'weather_cool_humid',
      effect: 'later',
      text: 'Cool, damp week in the garden → 4 days later',
    });
  });

  it('heat spike gets its own reason', () => {
    const s = run({ weather: makeWeather({}, { 1: { tempMaxC: 37 } }), events: [watered('2026-07-10')] });
    expect(s.weatherFactor).toBeCloseTo(0.85);
    expect(s.intervalDays).toBe(6);
    expect(reason(s, 'heat_spike')).toEqual({
      code: 'heat_spike',
      effect: 'sooner',
      text: 'Heat on the way (35°+) → 1 day sooner',
    });
    expect(reason(s, 'weather_hot_dry')).toBeUndefined();
  });

  it('clamps the interval at 60 days', () => {
    const profile = makeProfile({
      baseWaterIntervalDays: { spring: 50, summer: 50, autumn: 50, winter: 50 },
    });
    const events = [1, 2, 3, 4, 5].map((d) => checked(`2026-06-0${d}`, 'still_wet'));
    const s = run({ profile, events: [...events, watered('2026-07-10')] });
    expect(s.learnedFactor).toBe(2);
    expect(s.intervalDays).toBe(60);
    expect(reason(s, 'clamped')).toEqual({
      code: 'clamped',
      effect: 'sooner',
      text: 'Capped at 60 days between waterings',
    });
  });

  it('clamps the interval at 1 day', () => {
    const profile = makeProfile({ baseWaterIntervalDays: { spring: 1, summer: 1, autumn: 1, winter: 1 } });
    const events = [1, 2, 3, 4].map((d) => checked(`2026-06-0${d}`, 'bone_dry'));
    const s = run({
      setting: 'outdoor_pot',
      profile,
      weather: makeWeather({}, et0(7)),
      events: [...events, watered('2026-07-14')],
    });
    expect(s.intervalDays).toBe(1);
    expect(s.nextWaterAt).toBe(at('2026-07-15'));
    expect(reason(s, 'clamped')).toEqual({
      code: 'clamped',
      effect: 'later',
      text: 'Never more than once a day',
    });
  });

  it('every non-neutral reason names its direction', () => {
    const s = run({
      weather: makeWeather({}, { ...et0(7), 1: { tempMaxC: 37 } }),
      events: [checked('2026-07-01', 'bone_dry'), watered('2026-07-12')],
    });
    for (const r of s.explanation.filter((x) => x.effect !== 'neutral')) {
      expect(r.text).toMatch(r.effect === 'sooner' ? /sooner/ : /later/);
    }
    expect(codes(s)).toEqual(['base_season', 'learned', 'weather_hot_dry', 'heat_spike']);
  });
});

describe('computeSchedule — rain', () => {
  const credit = (date: string, note: string | null = '8 mm of rain') =>
    makeEvent({ type: 'rain_credit', source: 'auto', note, at: at(date, '06:00') });

  it('counts a rain credit as watering and explains it', () => {
    const s = run({ setting: 'outdoor_ground', events: [watered('2026-07-01'), credit('2026-07-14')] });
    expect(s.lastWateredAt).toBe(at('2026-07-14', '06:00'));
    expect(s.status).toBe('ok');
    expect(reason(s, 'rain_credit')).toEqual({
      code: 'rain_credit',
      effect: 'later',
      text: 'Rain did the watering yesterday (8 mm)',
    });
  });

  it('omits the mm when the note has none', () => {
    const s = run({ setting: 'outdoor_ground', events: [credit('2026-07-15', null)] });
    expect(reason(s, 'rain_credit')?.text).toBe('Rain did the watering today');
  });

  const rainSoon = (mm: number, probabilityPct: number) =>
    makeWeather({ rainNext12h: { mm, probabilityPct } });

  it.each(['outdoor_ground', 'outdoor_pot'] as Setting[])(
    'postpones a due %s plant when rain is coming',
    (setting) => {
      const s = run({ setting, weather: rainSoon(5, 70), events: [watered('2026-07-08')] });
      expect(s.status).toBe('postponed');
      expect(s.dueInDays).toBe(1);
      expect(s.nextWaterAt).toBe('2026-07-16T08:00:00.000Z');
      expect(reason(s, 'rain_postpone')).toEqual({
        code: 'rain_postpone',
        effect: 'later',
        text: 'Rain due in the next 12 h → skipping today',
      });
    },
  );

  it('postpones overdue plants to tomorrow', () => {
    const s = run({ setting: 'outdoor_pot', weather: rainSoon(12, 95), events: [watered('2026-07-01')] });
    expect(s).toMatchObject({ status: 'postponed', dueInDays: 1 });
  });

  it('does not postpone at 4.9 mm or 69%', () => {
    expect(
      run({ setting: 'outdoor_pot', weather: rainSoon(4.9, 95), events: [watered('2026-07-08')] }).status,
    ).toBe('due');
    expect(
      run({ setting: 'outdoor_pot', weather: rainSoon(10, 69), events: [watered('2026-07-08')] }).status,
    ).toBe('due');
  });

  it('does not postpone plants that are not due', () => {
    expect(
      run({ setting: 'outdoor_pot', weather: rainSoon(10, 90), events: [watered('2026-07-10')] }).status,
    ).toBe('ok');
  });

  it.each(['balcony', 'indoor', 'indoor_window'] as Setting[])('never postpones %s plants', (setting) => {
    expect(run({ setting, weather: rainSoon(10, 90), events: [watered('2026-07-08')] }).status).toBe('due');
  });
});

describe('computeSchedule — still wet', () => {
  it('re-checks two days after a still-wet check', () => {
    const s = run({ events: [watered('2026-07-05'), checked('2026-07-13', 'still_wet')] });
    expect(s.intervalDays).toBe(8); // 7 × 1.15
    expect(s.nextWaterAt).toBe(at('2026-07-15'));
    expect(s).toMatchObject({ status: 'recheck', dueInDays: 0, reminderType: 'check' });
    expect(reason(s, 'still_wet')).toEqual({
      code: 'still_wet',
      effect: 'later',
      text: 'Still wet on Monday → re-check today',
    });
  });

  it('is "recheck" while the re-check is in the future', () => {
    const s = run({ events: [watered('2026-07-05'), checked('2026-07-14', 'still_wet')] });
    expect(s).toMatchObject({ status: 'recheck', dueInDays: 1 });
    expect(reason(s, 'still_wet')?.text).toBe('Still wet yesterday → re-check tomorrow');
  });

  it('becomes "due" once the re-check date has passed', () => {
    const s = run({ events: [watered('2026-07-01'), checked('2026-07-11', 'still_wet')] });
    expect(s).toMatchObject({ status: 'due', dueInDays: -2, reminderType: 'check' });
  });

  it('never moves the date earlier than the normal schedule', () => {
    const s = run({ events: [watered('2026-07-10'), checked('2026-07-11', 'still_wet')] });
    expect(s.nextWaterAt).toBe(at('2026-07-18'));
    expect(reason(s, 'still_wet')?.text).toBe('Still wet on Saturday → re-check Saturday');
  });

  it('is cleared by a later watering or a later drier reading', () => {
    expect(run({ events: [checked('2026-07-13', 'still_wet'), watered('2026-07-14')] }).status).toBe('ok');
    const drier = run({
      events: [watered('2026-07-05'), checked('2026-07-13', 'still_wet'), checked('2026-07-14', 'dry')],
    });
    expect(drier.status).not.toBe('recheck');
    expect(reason(drier, 'still_wet')).toBeUndefined();
  });

  it('a still-wet reading on a watered event only tunes the factor', () => {
    const s = run({
      events: [makeEvent({ type: 'watered', soilReading: 'still_wet', at: at('2026-07-10') })],
    });
    expect(s.status).toBe('ok');
    expect(s.learnedFactor).toBeCloseTo(1.15);
    expect(reason(s, 'still_wet')).toBeUndefined();
  });

  it('a still-wet check with no watering history still re-checks', () => {
    const s = run({ events: [checked('2026-07-14', 'still_wet')] });
    expect(s).toMatchObject({ status: 'recheck', dueInDays: 1 });
  });
});

describe('computeSchedule — snooze', () => {
  const snooze = (date: string, days?: number) => makeEvent({ type: 'snoozed', days, at: at(date) });

  it('pushes the date to the end of the snooze', () => {
    const s = run({ events: [watered('2026-07-05'), snooze('2026-07-14', 3)] });
    expect(s).toMatchObject({ status: 'snoozed', dueInDays: 2, nextWaterAt: at('2026-07-17') });
    expect(reason(s, 'snoozed')).toEqual({ code: 'snoozed', effect: 'later', text: 'Snoozed until Friday' });
  });

  it('is due again when the snooze ends today', () => {
    const s = run({ events: [watered('2026-07-01'), snooze('2026-07-12', 3)] });
    expect(s).toMatchObject({ status: 'due', dueInDays: 0 });
    expect(reason(s, 'snoozed')?.text).toBe('Snoozed until today');
  });

  it('ignores snoozes that end before the normal date', () => {
    const s = run({ events: [watered('2026-07-05'), snooze('2026-07-06', 1)] });
    expect(s.status).toBe('overdue');
    expect(reason(s, 'snoozed')).toBeUndefined();
  });

  it('ignores snoozes before the last watering and without days', () => {
    expect(run({ events: [snooze('2026-07-09', 30), watered('2026-07-10')] }).status).toBe('ok');
    expect(run({ events: [watered('2026-07-05'), snooze('2026-07-14')] }).status).toBe('overdue');
    expect(run({ events: [watered('2026-07-05'), snooze('2026-07-14', 0)] }).status).toBe('overdue');
  });

  it('uses the latest snooze end when there are several', () => {
    const s = run({ events: [watered('2026-07-05'), snooze('2026-07-14', 5), snooze('2026-07-14', 2)] });
    expect(s.nextWaterAt).toBe(at('2026-07-19'));
  });

  it('a snooze beyond a re-check wins', () => {
    const s = run({
      events: [watered('2026-07-05'), checked('2026-07-13', 'still_wet'), snooze('2026-07-15', 2)],
    });
    expect(s).toMatchObject({ status: 'snoozed', reminderType: 'check' });
    expect(codes(s)).toEqual(expect.arrayContaining(['still_wet', 'snoozed']));
  });
});

describe('computeSchedule — reminder type', () => {
  it('checks first for rot-prone plants', () => {
    const s = run({ profile: makeProfile({ rotRisk: 'high' }), events: [watered('2026-07-10')] });
    expect(s.reminderType).toBe('check');
    expect(reason(s, 'check_type')).toEqual({
      code: 'check_type',
      effect: 'neutral',
      text: 'Prone to rot, so check the soil first',
    });
  });

  it('checks first for drought-tolerant plants', () => {
    const s = run({ profile: makeProfile({ droughtTolerance: 'high' }), events: [watered('2026-07-10')] });
    expect(s.reminderType).toBe('check');
    expect(reason(s, 'check_type')?.text).toBe('Drought-tolerant, so check the soil first');
  });
});

describe('learned explanation for short intervals', () => {
  it('mentions soil feedback even when the whole-day date does not move', () => {
    const { computeSchedule: cs } = jest.requireActual(
      '../computeSchedule',
    ) as typeof import('../computeSchedule');
    const at = '2026-11-30T09:00:00.000Z';
    const plant = {
      id: 'p',
      nickname: 'Basil',
      species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' as const },
      zoneId: 'z',
      placement: {
        setting: 'indoor' as const,
        window: null,
        sunHours: 'none' as const,
        nearby: 'none' as const,
        pot: null,
      },
      photoUris: [],
      createdAt: at,
      status: 'active' as const,
    };
    const s = cs({
      plant,
      profile: null,
      events: [
        { id: 'e', plantId: 'p', type: 'watered', soilReading: 'bone_dry', note: null, at, source: 'user' },
      ],
      weather: null,
      now: new Date('2026-11-30T10:00:00.000Z'),
      timezone: 'UTC',
      lat: 0,
    });
    // Tropics → summer base 5 days; 5 × 0.8 = 4 → moves by a day.
    expect(s.explanation.find((r) => r.code === 'learned')?.effect).toBe('sooner');
    const s2 = cs({
      plant,
      profile: null,
      events: [
        { id: 'e', plantId: 'p', type: 'watered', soilReading: 'dry', note: null, at, source: 'user' },
      ],
      weather: null,
      now: new Date('2026-11-30T10:00:00.000Z'),
      timezone: 'UTC',
      lat: 0,
    });
    // 5 × 0.92 = 4.6 → still 5 days, but the reason is shown.
    expect(s2.intervalDays).toBe(5);
    expect(s2.explanation.find((r) => r.code === 'learned')?.text).toMatch(/a little sooner/);
  });
});
