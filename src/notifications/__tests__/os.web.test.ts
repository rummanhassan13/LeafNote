import type { AppData } from '@/core/types';
import { defaultSettings, emptyAppData } from '@/data/defaults';
import { createLocalRepo, createMemoryStorage } from '@/data/localRepo';
import type { Repo } from '@/data/repo';
import { createDemoSeed, DEMO_LOCATION } from '@/data/seed';
import { setServices } from '@/state/services';
import { buildScenarioSnapshot, type WeatherService } from '@/weather';

import { requestNotificationPermission, syncNotifications } from '../os.web';

const NINE = new Date('2026-11-30T09:00:00Z');
let repo: Repo;

function demo(): AppData {
  const s = { ...defaultSettings('d'), onboarded: true, notificationsEnabled: true, location: DEMO_LOCATION };
  return { ...emptyAppData(s), ...createDemoSeed(NINE, s) };
}

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = jest.fn(async () => FakeNotification.permission);
  static shown: { title: string; body?: string }[] = [];
  onclick: (() => void) | null = null;
  constructor(title: string, options?: NotificationOptions) {
    FakeNotification.shown.push({ title, body: options?.body });
  }
  close() {}
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NINE });
  repo = createLocalRepo(createMemoryStorage(), { now: () => NINE });
  await repo.init();
  setServices({ repo, weather: {} as WeatherService, ai: () => ({}) as never });
  FakeNotification.shown = [];
  (globalThis as unknown as { Notification: unknown }).Notification = FakeNotification;
  (window as unknown as { Notification: unknown }).Notification = FakeNotification;
});

afterEach(() => {
  jest.useRealTimers();
  setServices(null);
});

it("writes today's due items to the inbox once", async () => {
  const weather = buildScenarioSnapshot('normal', DEMO_LOCATION, NINE);
  const first = await syncNotifications(demo(), NINE, weather);
  expect(first.inboxAdded).toBeGreaterThanOrEqual(2);
  const inbox = await repo.listInbox();
  expect(inbox.map((i) => i.id)).toContain('brief:2026-11-30');
  // Stale morning items are only listed in the inbox, not popped as notifications.
  expect(FakeNotification.shown).toHaveLength(0);

  await repo.markInboxRead(['brief:2026-11-30']);
  const second = await syncNotifications(await repo.snapshot(), NINE, weather);
  expect(second.inboxAdded).toBe(0);
  expect((await repo.listInbox()).find((i) => i.id === 'brief:2026-11-30')?.readAt).not.toBeNull();
});

it('shows a browser notification for items that just came due', async () => {
  const justAfter = new Date('2026-11-30T08:31:00Z');
  const weather = buildScenarioSnapshot('normal', DEMO_LOCATION, justAfter);
  const res = await syncNotifications(demo(), justAfter, weather);
  expect(res.scheduled).toBeGreaterThan(0);
  expect(FakeNotification.shown.map((n) => n.title)).toContain('Basil is thirsty');
});

it('asks the browser for permission', async () => {
  FakeNotification.permission = 'default';
  FakeNotification.requestPermission.mockResolvedValueOnce('granted');
  await expect(requestNotificationPermission()).resolves.toBe(true);
  FakeNotification.permission = 'denied';
  await expect(requestNotificationPermission()).resolves.toBe(false);
  FakeNotification.permission = 'granted';
});
