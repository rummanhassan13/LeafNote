/**
 * Native (iOS / Android) notifications via expo-notifications: local DATE
 * triggers only, no push. The web counterpart is `os.web.ts`.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import type { AppData, SoilReading, WeatherSnapshot } from '@/core/types';
import { getServices } from '@/state/services';

import {
  planInbox,
  planNotifications,
  REMINDER_CATEGORY,
  type NotificationKind,
  type PlannedNotification,
  type SyncResult,
} from './planner';
import {
  dispatchIntent,
  interpretResponse,
  readPayload,
  SNOOZE_ACTION,
  SOIL_ACTION_TITLES,
  soilActionId,
  type NotificationResponseHandlers,
} from './responses';

const CHANNEL: Record<NotificationKind, string> = {
  brief: 'brief',
  reminder: 'reminders',
  alert: 'alerts',
};

let configured: Promise<void> | null = null;

/** Handler, Android channels and the reminder action category. Idempotent; call once at startup. */
export function configureNotifications(): Promise<void> {
  if (!configured) {
    configured = setup().catch((e) => {
      configured = null;
      console.warn('[leafnote] notification setup failed', e);
    });
  }
  return configured;
}

async function setup(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    const common = { lightColor: '#5B7553', showBadge: false } as const;
    await Promise.all([
      Notifications.setNotificationChannelAsync(CHANNEL.brief, {
        ...common,
        name: 'Morning brief',
        description: 'Your daily plant brief',
        importance: AndroidImportance.DEFAULT,
      }),
      Notifications.setNotificationChannelAsync(CHANNEL.reminder, {
        ...common,
        name: 'Watering reminders',
        description: 'When a plant is due, with quick soil-reading buttons',
        importance: AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(CHANNEL.alert, {
        ...common,
        name: 'Weather alerts',
        description: 'Heat, frost, storms and dry air near your plants',
        importance: AndroidImportance.HIGH,
      }),
    ]);
  }

  // Android shows at most three action buttons: keep the two readings that
  // matter most plus snooze; the full picker is one tap away in the app.
  const readings: SoilReading[] =
    Platform.OS === 'android' ? ['dry', 'still_wet'] : ['bone_dry', 'dry', 'slightly_damp', 'still_wet'];
  await Notifications.setNotificationCategoryAsync(
    REMINDER_CATEGORY,
    [
      ...readings.map((r) => ({
        identifier: soilActionId(r),
        buttonTitle: SOIL_ACTION_TITLES[r],
        options: { opensAppToForeground: true },
      })),
      { identifier: SNOOZE_ACTION, buttonTitle: 'Snooze 1 day', options: { opensAppToForeground: true } },
    ],
    { previewPlaceholder: 'How was the soil?' },
  );
}

/** Asks for permission (no-op when already granted). Resolves to whether notifications can be shown. */
export async function requestNotificationPermission(): Promise<boolean> {
  await configureNotifications(); // Android 13+: a channel must exist before the prompt.
  const current = await Notifications.getPermissionsAsync();
  if (isAllowed(current)) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return isAllowed(next);
}

function isAllowed(p: Notifications.NotificationPermissionsStatus): boolean {
  return p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL;
}

let chain: Promise<unknown> = Promise.resolve();

/**
 * Writes today's due items to the in-app inbox, then replaces every scheduled
 * Leafnote notification with the current plan (when enabled and permitted).
 * Calls are serialised.
 */
export function syncNotifications(
  data: AppData,
  now: Date = new Date(),
  weather: WeatherSnapshot | null = null,
): Promise<SyncResult> {
  const run = chain.then(() => doSync(data, now, weather));
  chain = run.catch(() => undefined);
  return run;
}

async function doSync(data: AppData, now: Date, weather: WeatherSnapshot | null): Promise<SyncResult> {
  const inbox = planInbox({ data, now, weather });
  if (inbox.length) await getServices().repo.addInbox(inbox);

  await cancelLeafnoteNotifications();
  if (!data.settings.notificationsEnabled) return { scheduled: 0, inboxAdded: inbox.length };
  const perm = await Notifications.getPermissionsAsync();
  if (!isAllowed(perm)) return { scheduled: 0, inboxAdded: inbox.length };

  await configureNotifications();
  const plan = planNotifications({ data, now, weather });
  for (const n of plan) await schedule(n);
  return { scheduled: plan.length, inboxAdded: inbox.length };
}

async function schedule(n: PlannedNotification): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      data: n.data,
      ...(n.kind === 'reminder' ? { categoryIdentifier: REMINDER_CATEGORY } : {}),
      ...(n.kind === 'alert' ? { sound: 'default' } : {}),
      threadIdentifier: `leafnote.${n.kind}`,
      color: '#5B7553',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(n.fireAt),
      channelId: CHANNEL[n.kind],
    },
  });
}

async function cancelLeafnoteNotifications(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((r) => readPayload(r.content.data) !== null)
      .map((r) => Notifications.cancelScheduledNotificationAsync(r.identifier)),
  );
}

const handled = new Set<string>();

/**
 * Routes taps on Leafnote notifications (including the one that cold-started
 * the app) to `handlers`. Mount once, near the root.
 */
export function useNotificationResponses(handlers: NotificationResponseHandlers): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const handle = (response: Notifications.NotificationResponse) => {
      const { request } = response.notification;
      const key = `${request.identifier}|${response.actionIdentifier}|${response.notification.date}`;
      if (handled.has(key)) return;
      handled.add(key);
      Notifications.clearLastNotificationResponse();
      const intent = interpretResponse(response.actionIdentifier, request.content.data);
      if (!intent) return;
      // Action buttons don't dismiss the notification on Android.
      if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
        void Notifications.dismissNotificationAsync(request.identifier).catch(() => undefined);
      }
      dispatchIntent(intent, ref.current);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) handle(last);
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, []);
}
