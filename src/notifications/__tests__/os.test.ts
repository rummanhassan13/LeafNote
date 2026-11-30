import { renderHook } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import type { AppData } from '@/core/types';
import { defaultSettings, emptyAppData } from '@/data/defaults';
import { createLocalRepo, createMemoryStorage } from '@/data/localRepo';
import { createDemoSeed, DEMO_LOCATION } from '@/data/seed';
import { setServices } from '@/state/services';
import { buildScenarioSnapshot, type WeatherService } from '@/weather';

import {
  configureNotifications,
  requestNotificationPermission,
  syncNotifications,
  useNotificationResponses,
} from '../os';
import { REMINDER_CATEGORY } from '../planner';

jest.mock('expo-notifications', () => {
  const scheduled: { identifier: string; content: { data: unknown } }[] = [];
  let responseListener: ((r: unknown) => void) | null = null;
  return {
    __scheduled: scheduled,
    __respond: (r: unknown) => responseListener?.(r),
    DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
    AndroidImportance: { DEFAULT: 3, HIGH: 4 },
    IosAuthorizationStatus: { PROVISIONAL: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn(async () => null),
    setNotificationCategoryAsync: jest.fn(async () => null),
    getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    getAllScheduledNotificationsAsync: jest.fn(async () => [...scheduled]),
    cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
      const i = scheduled.findIndex((s) => s.identifier === id);
      if (i >= 0) scheduled.splice(i, 1);
    }),
    scheduleNotificationAsync: jest.fn(async (req: { identifier: string; content: { data: unknown } }) => {
      scheduled.push(req);
      return req.identifier;
    }),
    dismissNotificationAsync: jest.fn(async () => undefined),
    getLastNotificationResponse: jest.fn(() => null),
    clearLastNotificationResponse: jest.fn(),
    addNotificationResponseReceivedListener: jest.fn((l: (r: unknown) => void) => {
      responseListener = l;
      return { remove: () => (responseListener = null) };
    }),
  };
});

const mocked = Notifications as unknown as jest.Mocked<typeof Notifications> & {
  __scheduled: { identifier: string; content: { data: unknown } }[];
  __respond: (r: unknown) => void;
};

const NOW = new Date('2026-11-30T06:00:00Z');

function demo(enabled = true): AppData {
  const s = {
    ...defaultSettings('d'),
    onboarded: true,
    notificationsEnabled: enabled,
    location: DEMO_LOCATION,
  };
  return { ...emptyAppData(s), ...createDemoSeed(NOW, s) };
}

beforeEach(async () => {
  mocked.__scheduled.length = 0;
  const repo = createLocalRepo(createMemoryStorage(), { now: () => NOW });
  await repo.init();
  setServices({ repo, weather: {} as WeatherService, ai: () => ({}) as never });
});

afterAll(() => setServices(null));

it('configures handler, channels and the reminder category once', async () => {
  await configureNotifications();
  await configureNotifications();
  expect(mocked.setNotificationHandler).toHaveBeenCalledTimes(1);
  const [id, actions] = mocked.setNotificationCategoryAsync.mock.calls[0];
  expect(id).toBe(REMINDER_CATEGORY);
  expect(actions.map((a) => a.buttonTitle)).toEqual([
    'Bone dry',
    'Dry',
    'Slightly damp',
    'Still wet',
    'Snooze 1 day',
  ]);
});

it('requests permission', async () => {
  await expect(requestNotificationPermission()).resolves.toBe(true);
});

it('replaces earlier Leafnote notifications with the plan, leaving others alone', async () => {
  mocked.__scheduled.push(
    {
      identifier: 'old',
      content: { data: { leafnote: 1, kind: 'brief', plantIds: [], date: '2026-11-29' } },
    },
    { identifier: 'foreign', content: { data: { other: true } } },
  );
  const weather = buildScenarioSnapshot('normal', DEMO_LOCATION, NOW);
  const res = await syncNotifications(demo(), NOW, weather);
  const ids = mocked.__scheduled.map((s) => s.identifier);
  expect(ids).not.toContain('old');
  expect(ids).toContain('foreign');
  expect(ids).toContain('brief:2026-11-30');
  expect(res.scheduled).toBe(ids.length - 1);
  const call = mocked.scheduleNotificationAsync.mock.calls.find(
    (c) => c[0].identifier === 'brief:2026-11-30',
  )!;
  expect(call[0].trigger).toEqual({
    type: 'date',
    date: new Date('2026-11-30T08:00:00.000Z'),
    channelId: 'brief',
  });
  const reminder = mocked.scheduleNotificationAsync.mock.calls.find((c) =>
    c[0].identifier?.startsWith('reminder:'),
  )!;
  expect(reminder[0].content.categoryIdentifier).toBe(REMINDER_CATEGORY);
});

it('cancels everything when notifications are turned off', async () => {
  await syncNotifications(demo(), NOW, null);
  expect(mocked.__scheduled.length).toBeGreaterThan(0);
  const res = await syncNotifications(demo(false), NOW, null);
  expect(res.scheduled).toBe(0);
  expect(mocked.__scheduled).toHaveLength(0);
});

it('maps notification actions to handlers', async () => {
  const handlers = { onSoilReading: jest.fn(), onSnooze: jest.fn(), onOpen: jest.fn() };
  await renderHook(() => useNotificationResponses(handlers));
  const respond = (actionIdentifier: string, data: unknown, id = 'n1') =>
    mocked.__respond({
      actionIdentifier,
      notification: { date: 1, request: { identifier: id, content: { data } } },
    });
  const payload = { leafnote: 1, kind: 'reminder', plantIds: ['p1'], date: '2026-11-30' };
  respond('soil.still_wet', payload);
  respond('snooze.1d', payload, 'n2');
  respond('expo.modules.notifications.actions.DEFAULT', { ...payload, kind: 'brief' }, 'n3');
  respond('soil.still_wet', payload); // duplicate delivery → ignored
  respond('soil.dry', { foreign: true }, 'n4'); // not ours → ignored
  expect(handlers.onSoilReading).toHaveBeenCalledTimes(1);
  expect(handlers.onSoilReading).toHaveBeenCalledWith(['p1'], 'still_wet');
  expect(handlers.onSnooze).toHaveBeenCalledWith(['p1']);
  expect(handlers.onOpen).toHaveBeenCalledWith({ kind: 'brief', plantIds: ['p1'] });
  expect(mocked.dismissNotificationAsync).toHaveBeenCalledWith('n1');
});
