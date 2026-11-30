/**
 * Notification action ids and the pure mapping from a tapped notification
 * (action id + payload) to an app intent. Shared by native and web.
 */
import type { Id, SoilReading } from '@/core/types';

import type { NotificationKind, NotificationPayload } from './planner';

export const SOIL_ACTION_PREFIX = 'soil.';
export const SNOOZE_ACTION = 'snooze.1d';

export const SOIL_ACTION_TITLES: Record<SoilReading, string> = {
  bone_dry: 'Bone dry',
  dry: 'Dry',
  slightly_damp: 'Slightly damp',
  still_wet: 'Still wet',
};

export const soilActionId = (reading: SoilReading) => `${SOIL_ACTION_PREFIX}${reading}`;

export interface OpenTarget {
  kind: NotificationKind;
  plantIds: Id[];
  alertId?: Id;
}

export interface NotificationResponseHandlers {
  /** A soil-reading button on a reminder ("How was the soil?"). */
  onSoilReading(plantIds: Id[], reading: SoilReading): void;
  /** "Snooze 1 day" on a reminder. */
  onSnooze(plantIds: Id[]): void;
  /** The notification body was tapped. */
  onOpen(target: OpenTarget): void;
}

export type ResponseIntent =
  | { type: 'soil'; plantIds: Id[]; reading: SoilReading }
  | { type: 'snooze'; plantIds: Id[] }
  | { type: 'open'; target: OpenTarget };

const READINGS = Object.keys(SOIL_ACTION_TITLES) as SoilReading[];
const KINDS: NotificationKind[] = ['brief', 'reminder', 'alert'];

/** Reads a Leafnote payload defensively; `null` for anything we didn't schedule. */
export function readPayload(data: unknown): NotificationPayload | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<NotificationPayload>;
  if (d.leafnote !== 1 || !KINDS.includes(d.kind as NotificationKind)) return null;
  const plantIds = Array.isArray(d.plantIds)
    ? d.plantIds.filter((x): x is string => typeof x === 'string')
    : [];
  return { ...d, leafnote: 1, kind: d.kind as NotificationKind, plantIds, date: String(d.date ?? '') };
}

/** Maps an action identifier + payload to an intent (any unknown action counts as "open"). */
export function interpretResponse(actionIdentifier: string, data: unknown): ResponseIntent | null {
  const payload = readPayload(data);
  if (!payload) return null;
  const { plantIds } = payload;
  if (actionIdentifier.startsWith(SOIL_ACTION_PREFIX)) {
    const reading = actionIdentifier.slice(SOIL_ACTION_PREFIX.length) as SoilReading;
    if (READINGS.includes(reading) && plantIds.length) return { type: 'soil', plantIds, reading };
  }
  if (actionIdentifier === SNOOZE_ACTION && plantIds.length) return { type: 'snooze', plantIds };
  return {
    type: 'open',
    target: {
      kind: payload.kind,
      plantIds,
      ...(typeof payload.alertId === 'string' ? { alertId: payload.alertId } : {}),
    },
  };
}

export function dispatchIntent(intent: ResponseIntent, handlers: NotificationResponseHandlers): void {
  switch (intent.type) {
    case 'soil':
      handlers.onSoilReading(intent.plantIds, intent.reading);
      break;
    case 'snooze':
      handlers.onSnooze(intent.plantIds);
      break;
    case 'open':
      handlers.onOpen(intent.target);
      break;
  }
}
