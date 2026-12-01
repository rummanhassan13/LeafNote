/**
 * Deterministic, realistic admin stats (40 users, 30 days) for tests and the dev-only `?adminDemo=1`
 * preview. Never used against the real API.
 */
import type { AdminDay, AdminStats, AdminUser } from '@/backend/contract';
import { DEFAULT_MONTHLY_TOKENS } from '@/backend/contract';

const NAMES = [
  'Ines Carvalho',
  'Tomás Ribeiro',
  'Maya Lindqvist',
  'Olu Adeyemi',
  'Hana Sato',
  'Priya Raman',
  'Jonas Weber',
  'Clara Moreau',
  'Diego Alvarez',
  'Sofia Russo',
  'Liam O’Connor',
  'Amara Okafor',
  'Noah Fischer',
  'Leila Haddad',
  'Mateo Silva',
  'Aiko Tanaka',
  'Elena Popescu',
  'Kofi Mensah',
  'Freya Nilsson',
  'Rafael Costa',
  'Yara Haddad',
  'Ben Carter',
  'Zoe Martin',
  'Arjun Mehta',
  'Lucia Ferreira',
  'Owen Hughes',
  'Mila Novak',
  'Samir Aziz',
  'Greta Hansen',
  'Theo Laurent',
  'Nadia Petrova',
  'Kai Müller',
  'Isla Murray',
  'Ravi Kumar',
  'Chloe Dubois',
  'Felix Braun',
  'Ana Sousa',
  'Emil Johansson',
  'Rosa Marín',
  'Jun Park',
];

/** Small seeded PRNG (mulberry32) so the fixture is stable across runs. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;

export const FIXTURE_NOW = '2026-11-28T09:30:00.000Z';

export function createAdminFixture(
  opts: { users?: number; days?: number; now?: string; mock?: boolean } = {},
): AdminStats {
  const userCount = opts.users ?? 40;
  const dayCount = opts.days ?? 30;
  const now = opts.now ?? FIXTURE_NOW;
  const nowMs = new Date(now).getTime();
  const rand = rng(42);
  const pick = (min: number, max: number) => Math.round(min + rand() * (max - min));

  const users: AdminUser[] = Array.from({ length: userCount }, (_, i) => {
    const name = NAMES[i % NAMES.length];
    const handle = name
      .normalize('NFD')
      .replace(/[^\w\s]/g, '')
      .toLowerCase()
      .split(/\s+/);
    const email = `${handle[0]}.${handle[1]}${i >= NAMES.length ? i : ''}@example.com`;
    // Newer users towards the end; a few founding users months ago.
    const joinedDaysAgo = i < 6 ? pick(90, 200) : Math.max(0, Math.round((userCount - i) * 1.6 + rand() * 3));
    const createdAt = new Date(nowMs - joinedDaysAgo * DAY - pick(0, 20) * 3_600_000).toISOString();
    const seenHoursAgo = i % 9 === 4 ? null : pick(0, Math.min(joinedDaysAgo * 24, 24 * 20));
    const lastSeenAt = seenHoursAgo == null ? null : new Date(nowMs - seenHoursAgo * 3_600_000).toISOString();
    const aiMonthlyTokenLimit = i === 3 ? 1_000_000 : i === 11 ? 50_000 : i === 17 ? 0 : null;
    const allowance = aiMonthlyTokenLimit ?? DEFAULT_MONTHLY_TOKENS;
    const heavy = i === 2 || i === 7 || i === 11;
    const tokensMonth =
      seenHoursAgo == null
        ? 0
        : heavy
          ? Math.round(allowance * (0.82 + rand() * 0.25))
          : Math.round(allowance * rand() * rand() * 0.7);
    const aiCallsMonth = Math.round(tokensMonth / pick(1400, 2600));
    return {
      id: `u_${(1000 + i * 37).toString(36)}${i.toString(36).padStart(2, '0')}`,
      email,
      displayName: i % 7 === 5 ? null : name,
      createdAt,
      lastSeenAt,
      isAdmin: i === 0,
      aiEnabled: i !== 17 && i !== 23,
      aiMonthlyTokenLimit,
      plants: seenHoursAgo == null ? pick(0, 1) : pick(1, 24),
      careEvents: pick(0, 180),
      aiCallsMonth,
      tokensMonth,
      tokensTotal: tokensMonth + pick(0, 900_000),
    };
  });

  const aiCallsMonth = users.reduce((s, u) => s + u.aiCallsMonth, 0);
  const tokensMonth = users.reduce((s, u) => s + u.tokensMonth, 0);
  const tokensPerCall = aiCallsMonth > 0 ? tokensMonth / aiCallsMonth : 1800;
  const monthStart = now.slice(0, 7);

  // Daily shape: weekends busier, gentle growth; scaled so this month's days add up to the users' calls.
  const shape = Array.from({ length: dayCount }, (_, k) => {
    const date = new Date(nowMs - (dayCount - 1 - k) * DAY);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    return { date, weight: (weekend ? 1.45 : 1) * (0.55 + (k / dayCount) * 0.6) * (0.8 + rand() * 0.4) };
  });
  const monthWeight = shape
    .filter((d) => d.date.toISOString().startsWith(monthStart))
    .reduce((s, d) => s + d.weight, 0);
  const scale = monthWeight > 0 ? aiCallsMonth / monthWeight : 0;

  const daily: AdminDay[] = shape.map(({ date, weight }) => {
    const day = date.toISOString().slice(0, 10);
    const aiCalls = Math.round(weight * scale);
    return {
      day,
      signups: users.filter((u) => u.createdAt.slice(0, 10) === day).length,
      aiCalls,
      tokens: Math.round(aiCalls * tokensPerCall * (0.85 + rand() * 0.3)),
      activeUsers: Math.min(users.length, Math.round(weight * 14 + rand() * 4)),
    };
  });
  const weekAgo = nowMs - 7 * DAY;
  const mock = opts.mock ?? false;

  return {
    generatedAt: now,
    totals: {
      users: users.length,
      newUsers7d: users.filter((u) => new Date(u.createdAt).getTime() >= weekAgo).length,
      activeUsers7d: users.filter((u) => u.lastSeenAt && new Date(u.lastSeenAt).getTime() >= weekAgo).length,
      plants: users.reduce((s, u) => s + u.plants, 0),
      aiCallsMonth,
      tokensMonth,
    },
    ai: mock
      ? { provider: 'mock', model: 'mock', mock: true, defaultMonthlyTokens: DEFAULT_MONTHLY_TOKENS }
      : {
          provider: 'google',
          model: 'gemini-3.5-flash',
          mock: false,
          defaultMonthlyTokens: DEFAULT_MONTHLY_TOKENS,
        },
    daily,
    byModel: mock
      ? [{ provider: 'mock', model: 'mock', calls: aiCallsMonth, tokens: 0, failures: 0 }]
      : [
          {
            provider: 'google',
            model: 'gemini-3.5-flash',
            calls: Math.round(aiCallsMonth * 0.86),
            tokens: Math.round(tokensMonth * 0.88),
            failures: Math.round(aiCallsMonth * 0.006),
          },
          {
            provider: 'anthropic',
            model: 'claude-haiku-5-5',
            calls: Math.round(aiCallsMonth * 0.12),
            tokens: tokensMonth - Math.round(tokensMonth * 0.88),
            failures: 1,
          },
          {
            provider: 'mock',
            model: 'mock',
            calls: aiCallsMonth - Math.round(aiCallsMonth * 0.86) - Math.round(aiCallsMonth * 0.12),
            tokens: 0,
            failures: 0,
          },
        ],
    users,
  };
}
