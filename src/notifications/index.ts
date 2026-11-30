/**
 * Leafnote notifications.
 *
 * Root layout wiring:
 *   useEffect(() => { void configureNotifications(); }, []);
 *   useNotificationSync();
 *   useNotificationResponses({ onSoilReading, onSnooze, onOpen });
 * Settings screen: `await requestNotificationPermission()` before turning
 * `notificationsEnabled` on.
 *
 * `./os` resolves to `os.ts` on iOS/Android and `os.web.ts` on web.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAppStore } from '@/state/store';

import { syncNotifications } from './os';
import { planFingerprint } from './planner';

export {
  configureNotifications,
  requestNotificationPermission,
  syncNotifications,
  useNotificationResponses,
} from './os';
export {
  planInbox,
  planNotifications,
  planFingerprint,
  PLAN_DAYS,
  REMINDER_CATEGORY,
  type NotificationKind,
  type NotificationPayload,
  type PlannedNotification,
  type PlanInput,
  type SyncResult,
} from './planner';
export {
  interpretResponse,
  SNOOZE_ACTION,
  SOIL_ACTION_TITLES,
  soilActionId,
  type NotificationResponseHandlers,
  type OpenTarget,
  type ResponseIntent,
} from './responses';

/** Debounce for data-driven re-syncs. */
export const SYNC_DEBOUNCE_MS = 1500;

function syncFromStore(): void {
  const { data, weather } = useAppStore.getState();
  if (!data) return;
  syncNotifications(data, new Date(), weather?.snapshot ?? null).catch((e) => {
    console.warn('[leafnote] notification sync failed', e);
  });
}

/**
 * Keeps scheduled notifications (native) / the inbox (web) in step with the
 * store: on app open, whenever the app returns to the foreground, hourly while
 * open (via the store clock), and after meaningful data changes (debounced).
 * Mount once in the root layout, after `useAppStore.getState().init()`.
 */
export function useNotificationSync(): void {
  const data = useAppStore((s) => s.data);
  const weather = useAppStore((s) => s.weather?.snapshot ?? null);
  const hour = useAppStore((s) => Math.floor(s.clock / 3_600_000));
  const key = data ? `${planFingerprint(data, weather)}|${hour}` : null;

  useEffect(() => {
    if (key == null) return;
    const t = setTimeout(syncFromStore, SYNC_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [key]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncFromStore();
    });
    return () => sub.remove();
  }, []);
}
