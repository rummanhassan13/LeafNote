import { addDaysToDate } from './dates';
import type { Alert, CareEvent, ISODate, PlantMood, PlantSchedule } from './types';
import { sortByAt } from './util';

/** Latest soil reading is still_wet and no watering (or rain) has happened since. */
export function isSoggy(plantId: string, events: CareEvent[]): boolean {
  const mine = sortByAt(events.filter((e) => e.plantId === plantId));
  for (let i = mine.length - 1; i >= 0; i--) {
    const e = mine[i];
    if (e.soilReading != null) return e.soilReading === 'still_wet' && e.type !== 'watered';
    if (e.type === 'watered' || e.type === 'rain_credit') return false;
  }
  return false;
}

/**
 * Priority: thirsty (due/overdue) > stressed (an undismissed alert for
 * today..tomorrow lists the plant) > soggy > thriving. Without `today`, every
 * passed alert counts.
 */
export function derivePlantMood(input: {
  schedule: PlantSchedule;
  events: CareEvent[];
  activeAlerts: Alert[];
  today?: ISODate;
}): PlantMood {
  const { schedule, events, activeAlerts, today } = input;
  const id = schedule.plantId;
  if (schedule.status === 'due' || schedule.status === 'overdue') return 'thirsty';
  const inWindow = (date: ISODate) => !today || (date >= today && date <= addDaysToDate(today, 1));
  const stressed = activeAlerts.some(
    (a) => a.dismissedAt == null && a.plantIds.includes(id) && inWindow(a.validFor),
  );
  if (stressed) return 'stressed';
  if (isSoggy(id, events)) return 'soggy';
  return 'thriving';
}

const LABELS: Record<PlantMood, string> = {
  thriving: 'Thriving',
  thirsty: 'Thirsty',
  soggy: 'Soggy',
  stressed: 'Stressed',
};

export function moodLabel(mood: PlantMood): string {
  return LABELS[mood];
}
