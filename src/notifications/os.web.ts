/**
 * Web notifications: no OS scheduling. Due items land in the in-app inbox
 * (through the repo), and while the app is open a browser notification is
 * shown for items that come due, if the user granted permission.
 */
import type { AppData, WeatherSnapshot } from '@/core/types';
import { getServices } from '@/state/services';
import { useAppStore } from '@/state/store';

import { planInbox, planNotifications, type SyncResult } from './planner';
import type { NotificationResponseHandlers } from './responses';

/** Browser notifications only for items that came due within this window (not stale morning items). */
const SHOW_IF_NEWER_THAN_MS = 10 * 60_000;
/** Longest single timer; long waits are re-armed. */
const MAX_TIMER_MS = 6 * 3_600_000;

export async function configureNotifications(): Promise<void> {
  // Nothing to configure on web.
}

const hasNotificationApi = () => typeof window !== 'undefined' && 'Notification' in window;

export async function requestNotificationPermission(): Promise<boolean> {
  if (!hasNotificationApi()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

let chain: Promise<unknown> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | null = null;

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
  const items = planInbox({ data, now, weather });
  if (items.length) await getServices().repo.addInbox(items);

  let shown = 0;
  const canShow =
    data.settings.notificationsEnabled && hasNotificationApi() && Notification.permission === 'granted';
  if (canShow) {
    for (const item of items) {
      if (now.getTime() - Date.parse(item.at) > SHOW_IF_NEWER_THAN_MS) continue;
      if (await show(item.id, item.title, item.body)) shown++;
    }
  }

  armTimer(data, now, weather);
  return { scheduled: shown, inboxAdded: items.length };
}

/** Wake up for the next planned item while the page stays open. */
function armTimer(data: AppData, now: Date, weather: WeatherSnapshot | null): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (typeof window === 'undefined') return;
  const next = planNotifications({ data, now, weather })[0];
  if (!next) return;
  const wait = Math.min(MAX_TIMER_MS, Math.max(1_000, Date.parse(next.fireAt) - now.getTime() + 1_000));
  timer = setTimeout(() => {
    timer = null;
    const state = useAppStore.getState();
    if (state.data) void syncNotifications(state.data, new Date(), state.weather?.snapshot ?? null);
  }, wait);
}

async function show(tag: string, title: string, body: string): Promise<boolean> {
  const options: NotificationOptions = {
    body,
    tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  };
  try {
    // Android Chrome only allows notifications through the service worker.
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) {
      await reg.showNotification(title, options);
      return true;
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** No notification actions on web; taps just focus the app. */
export function useNotificationResponses(_handlers: NotificationResponseHandlers): void {}
