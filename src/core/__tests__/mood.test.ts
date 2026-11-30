import { derivePlantMood, isSoggy, moodLabel } from '../mood';
import type { PlantSchedule, ScheduleStatus } from '../types';
import { makeAlert, makeEvent, TODAY } from './fixtures';

const schedule = (status: ScheduleStatus): PlantSchedule => ({
  plantId: 'p1',
  nextWaterAt: '2026-07-17T08:00:00.000Z',
  reminderType: 'water',
  status,
  dueInDays: 2,
  season: 'summer',
  baseIntervalDays: 7,
  learnedFactor: 1,
  weatherFactor: 1,
  intervalDays: 7,
  lastWateredAt: null,
  explanation: [],
});
const stillWet = makeEvent({ type: 'checked', soilReading: 'still_wet', at: '2026-07-14T08:00:00Z' });
const alert = makeAlert({ plantIds: ['p1'], validFor: TODAY });

describe('derivePlantMood', () => {
  it('thirsty beats everything when due or overdue', () => {
    for (const status of ['due', 'overdue'] as ScheduleStatus[]) {
      expect(
        derivePlantMood({
          schedule: schedule(status),
          events: [stillWet],
          activeAlerts: [alert],
          today: TODAY,
        }),
      ).toBe('thirsty');
    }
  });

  it('stressed beats soggy', () => {
    expect(
      derivePlantMood({ schedule: schedule('ok'), events: [stillWet], activeAlerts: [alert], today: TODAY }),
    ).toBe('stressed');
  });

  it('only counts undismissed alerts for this plant, today or tomorrow', () => {
    const base = { schedule: schedule('ok'), events: [], today: TODAY };
    expect(derivePlantMood({ ...base, activeAlerts: [makeAlert({ validFor: '2026-07-16' })] })).toBe(
      'stressed',
    );
    expect(derivePlantMood({ ...base, activeAlerts: [makeAlert({ validFor: '2026-07-17' })] })).toBe(
      'thriving',
    );
    expect(derivePlantMood({ ...base, activeAlerts: [makeAlert({ validFor: '2026-07-14' })] })).toBe(
      'thriving',
    );
    expect(derivePlantMood({ ...base, activeAlerts: [makeAlert({ plantIds: ['p2'] })] })).toBe('thriving');
    expect(
      derivePlantMood({ ...base, activeAlerts: [makeAlert({ dismissedAt: '2026-07-15T07:00:00Z' })] }),
    ).toBe('thriving');
  });

  it('without today, any listed alert counts', () => {
    const activeAlerts = [makeAlert({ validFor: '2026-07-20' })];
    expect(derivePlantMood({ schedule: schedule('ok'), events: [], activeAlerts })).toBe('stressed');
  });

  it('soggy when the latest reading is still wet with no watering since', () => {
    expect(derivePlantMood({ schedule: schedule('recheck'), events: [stillWet], activeAlerts: [] })).toBe(
      'soggy',
    );
  });

  it('thriving otherwise', () => {
    expect(derivePlantMood({ schedule: schedule('ok'), events: [], activeAlerts: [] })).toBe('thriving');
  });
});

describe('isSoggy', () => {
  it('is cleared by watering or rain after the reading', () => {
    expect(isSoggy('p1', [stillWet, makeEvent({ at: '2026-07-15T08:00:00Z' })])).toBe(false);
    expect(isSoggy('p1', [stillWet, makeEvent({ type: 'rain_credit', at: '2026-07-15T08:00:00Z' })])).toBe(
      false,
    );
  });
  it('is not affected by unrelated events or other plants', () => {
    expect(isSoggy('p1', [stillWet, makeEvent({ type: 'rotated', at: '2026-07-15T08:00:00Z' })])).toBe(true);
    expect(isSoggy('p2', [stillWet])).toBe(false);
  });
  it('drier readings and readings taken when watering are not soggy', () => {
    expect(
      isSoggy('p1', [
        stillWet,
        makeEvent({ type: 'checked', soilReading: 'dry', at: '2026-07-15T08:00:00Z' }),
      ]),
    ).toBe(false);
    expect(isSoggy('p1', [makeEvent({ type: 'watered', soilReading: 'still_wet' })])).toBe(false);
    expect(isSoggy('p1', [])).toBe(false);
  });
});

describe('moodLabel', () => {
  it('labels every mood', () => {
    expect(['thriving', 'thirsty', 'soggy', 'stressed'].map((m) => moodLabel(m as never))).toEqual([
      'Thriving',
      'Thirsty',
      'Soggy',
      'Stressed',
    ]);
  });
});
