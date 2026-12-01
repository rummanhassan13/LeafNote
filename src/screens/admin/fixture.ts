/**
 * Deterministic, realistic admin stats (40 users, 30 days) for tests and the dev-only `?adminDemo=1`
 * preview. Never used against the real API.
 */
import type {
  AdminDay,
  AdminStats,
  AdminUser,
  AIProviderId,
  AISettings,
  AISettingsPut,
} from '@/backend/contract';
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

/* -------------------------------------------------------------------------- */
/* AI settings fixture (tests and ?adminDemo=1)                                */
/* -------------------------------------------------------------------------- */

const DEMO_PROVIDERS: Omit<AISettings['providers'][number], 'key'>[] = [
  {
    id: 'anthropic',
    label: 'Anthropic',
    defaultModel: 'claude-haiku-5-5',
    suggestedModels: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    keyEnv: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'google',
    label: 'Google Gemini',
    defaultModel: 'gemini-3.5-flash',
    suggestedModels: ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    keyEnv: 'GOOGLE_GENERATIVE_AI_API_KEY',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-5.4-mini',
    suggestedModels: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-6-luna'],
    keyEnv: 'OPENAI_API_KEY',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'google/gemini-3.5-flash',
    suggestedModels: ['google/gemini-3.5-flash', 'anthropic/claude-haiku-5.5', 'openai/gpt-5.4-mini'],
    keyEnv: 'OPENROUTER_API_KEY',
  },
  { id: 'mock', label: 'Mock', defaultModel: 'mock', suggestedModels: [], keyEnv: null },
];

const NO_KEY = { source: null, last4: null, updatedAt: null, unreadable: false };

/** Env: Google with a key; dashboard: Anthropic with a saved key (so the dashboard wins). */
export function createAISettingsFixture(overrides: Partial<AISettings> = {}): AISettings {
  return recompute({
    effective: {
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      mock: false,
      chosen: 'anthropic',
      source: 'dashboard',
      modelSource: 'default',
      keySource: 'dashboard',
    },
    saved: {
      provider: 'anthropic',
      model: null,
      updatedAt: '2026-11-28T09:14:00.000Z',
      updatedBy: 'owner@leafnote.app',
    },
    env: { provider: 'google', model: null },
    providers: DEMO_PROVIDERS.map((p) => ({
      ...p,
      key:
        p.id === 'anthropic'
          ? { source: 'dashboard', last4: 'x9Qa', updatedAt: '2026-11-28T09:14:00.000Z', unreadable: false }
          : p.id === 'google'
            ? { source: 'env', last4: 'k3Zt', updatedAt: null, unreadable: false }
            : NO_KEY,
    })),
    canEdit: true,
    ...overrides,
  });
}

/** Same precedence as the server (dashboard over env over defaults), for the demo only. */
function recompute(s: AISettings): AISettings {
  const chosen: AIProviderId | null = s.saved.provider ?? s.env.provider;
  const source = s.saved.provider ? 'dashboard' : s.env.provider ? 'env' : 'default';
  const p = chosen ? s.providers.find((x) => x.id === chosen) : undefined;
  if (!chosen || chosen === 'mock' || !p?.key.source) {
    return {
      ...s,
      effective: {
        provider: 'mock',
        model: 'mock',
        mock: true,
        reason: !chosen
          ? 'No provider chosen: pick one in the dashboard or set AI_PROVIDER'
          : chosen === 'mock'
            ? 'Mock selected in the dashboard'
            : `No ${p?.label ?? chosen} API key: paste one in the dashboard or set ${p?.keyEnv ?? 'its key'}.`,
        chosen: chosen ?? 'mock',
        source,
        modelSource: 'default',
        keySource: null,
      },
    };
  }
  const envModel = s.env.provider === chosen ? s.env.model : null;
  return {
    ...s,
    effective: {
      provider: chosen,
      model: s.saved.model ?? envModel ?? p.defaultModel,
      mock: false,
      chosen,
      source,
      modelSource: s.saved.model ? 'dashboard' : envModel ? 'env' : 'default',
      keySource: p.key.source,
    },
  };
}

/** The demo's PUT: same field rules as the server, keys reduced to their last 4. */
export function applyDemoAISettings(s: AISettings, patch: AISettingsPut, now = new Date()): AISettings {
  const saved = { ...s.saved, updatedAt: now.toISOString(), updatedBy: 'you (demo)' };
  if (patch.provider !== undefined) {
    if (patch.provider !== s.saved.provider && patch.model === undefined) saved.model = null;
    saved.provider = patch.provider;
  }
  if (patch.model !== undefined) saved.model = patch.model;
  const providers = s.providers.map((p) => {
    const k = patch.keys?.[p.id as keyof NonNullable<AISettingsPut['keys']>];
    if (k === undefined) return p;
    if (k === null) return { ...p, key: NO_KEY };
    const key = k.trim();
    return {
      ...p,
      key: {
        source: 'dashboard' as const,
        last4: key.slice(-4),
        updatedAt: now.toISOString(),
        unreadable: false,
      },
    };
  });
  return recompute({ ...s, saved, providers, warnings: undefined });
}
