import type { PlantSchedule, ScheduleReason } from '../../types';

export function mkSchedule(
  plantId: string,
  status: PlantSchedule['status'],
  dueInDays: number,
  o: Partial<PlantSchedule> = {},
): PlantSchedule {
  return {
    plantId,
    nextWaterAt: '2026-07-15T08:00:00.000Z',
    reminderType: 'water',
    status,
    dueInDays,
    season: 'summer',
    baseIntervalDays: 7,
    learnedFactor: 1,
    weatherFactor: 1,
    intervalDays: 7,
    lastWateredAt: '2026-07-08T08:00:00.000Z',
    explanation: [],
    ...o,
  };
}

export const sooner = (code: ScheduleReason['code']): ScheduleReason => ({
  code,
  effect: 'sooner',
  text: '',
});

if (typeof expect !== 'undefined' && /helpers\.ts$/.test(expect.getState().testPath ?? '')) {
  test('mkSchedule builds a schedule', () => {
    expect(mkSchedule('a', 'ok', 1).plantId).toBe('a');
  });
}
