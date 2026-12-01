/** Effective AI config: dashboard over env (per field), the 30 s cache, and the handlers using it. */
import { createAISettingsService, loadDashboardAI } from '@/backend/server/aiSettings';
import { createMemoryBackend } from '@/backend/server/memory';

import { profileReq } from '../__fixtures__';
import { mockProfile } from '../mock/profile';
import { resolveAIConfig, type AIConfig } from '../server/config';
import {
  combineAIConfig,
  createEffectiveConfigResolver,
  EMPTY_DASHBOARD,
  type DashboardAI,
} from '../server/effectiveConfig';
import { handleBrief, handleHealth, type LLM } from '../server/handlers';
import { createServerDepsSource } from '../server/serverDeps';

const ENV_GOOGLE = {
  AI_PROVIDER: 'google',
  AI_MODEL: 'gemini-3.8-flash',
  GOOGLE_GENERATIVE_AI_API_KEY: 'AIzaEnvKey',
  ANTHROPIC_API_KEY: 'sk-ant-env',
};
const dash = (d: Partial<DashboardAI>): DashboardAI => ({ ...EMPTY_DASHBOARD, ...d });

describe('combineAIConfig precedence', () => {
  it('no dashboard layer = resolveAIConfig(env) exactly', () => {
    for (const env of [
      {},
      { AI_PROVIDER: 'mock' },
      { AI_PROVIDER: 'nope' },
      { AI_PROVIDER: 'openai' },
      ENV_GOOGLE,
    ]) {
      const eff = combineAIConfig(env, null);
      const base = resolveAIConfig(env);
      expect({
        provider: eff.provider,
        model: eff.model,
        mock: eff.mock,
        reason: eff.reason,
        apiKey: eff.apiKey,
      }).toEqual({
        provider: base.provider,
        model: base.model,
        mock: base.mock,
        reason: base.reason,
        apiKey: base.apiKey,
      });
    }
    expect(combineAIConfig(ENV_GOOGLE, null)).toMatchObject({
      source: 'env',
      modelSource: 'env',
      keySource: 'env',
    });
    expect(combineAIConfig({}, null)).toMatchObject({ source: 'default', mock: true, chosen: 'mock' });
  });

  it.each([
    // [label, env, dashboard, expected]
    [
      'empty dashboard → env',
      ENV_GOOGLE,
      dash({}),
      { provider: 'google', model: 'gemini-3.8-flash', source: 'env', modelSource: 'env', keySource: 'env' },
    ],
    [
      'dashboard provider wins; env AI_MODEL is for google only → default model',
      ENV_GOOGLE,
      dash({ provider: 'anthropic' }),
      {
        provider: 'anthropic',
        model: 'claude-haiku-5-5',
        source: 'dashboard',
        modelSource: 'default',
        keySource: 'env',
        apiKey: 'sk-ant-env',
      },
    ],
    [
      'dashboard key wins over env key',
      ENV_GOOGLE,
      dash({ provider: 'anthropic', keys: { anthropic: 'sk-ant-dash' } }),
      { apiKey: 'sk-ant-dash', keySource: 'dashboard' },
    ],
    [
      'dashboard model wins over AI_MODEL',
      ENV_GOOGLE,
      dash({ model: 'gemini-3.5-flash-lite' }),
      { provider: 'google', model: 'gemini-3.5-flash-lite', modelSource: 'dashboard', source: 'env' },
    ],
    [
      'dashboard key for the env provider',
      { AI_PROVIDER: 'openai' },
      dash({ keys: { openai: 'sk-proj-dash' } }),
      { provider: 'openai', model: 'gpt-5.4-mini', keySource: 'dashboard', source: 'env' },
    ],
    [
      'dashboard provider when env has none',
      {},
      dash({ provider: 'openrouter', keys: { openrouter: 'sk-or-x' } }),
      { provider: 'openrouter', model: 'google/gemini-3.5-flash', source: 'dashboard' },
    ],
    [
      'dashboard mock overrides a working env',
      ENV_GOOGLE,
      dash({ provider: 'mock' }),
      {
        provider: 'mock',
        mock: true,
        chosen: 'mock',
        source: 'dashboard',
        reason: 'Mock selected in the dashboard',
      },
    ],
  ] as const)('%s', (_label, env, d, expected) => {
    expect(combineAIConfig(env, d)).toMatchObject(expected);
  });

  it('missing key → mock with a clear reason, keeping the chosen provider', () => {
    const eff = combineAIConfig({}, dash({ provider: 'openai' }));
    expect(eff).toMatchObject({
      provider: 'mock',
      model: 'mock',
      mock: true,
      chosen: 'openai',
      source: 'dashboard',
    });
    expect(eff.reason).toMatch(/No OpenAI API key: paste one in the dashboard or set OPENAI_API_KEY/);
    expect(eff.apiKey).toBeUndefined();
  });

  it('an unreadable dashboard key falls back to the env key, else explains', () => {
    expect(
      combineAIConfig(ENV_GOOGLE, dash({ provider: 'anthropic', unreadableKeys: ['anthropic'] })),
    ).toMatchObject({ provider: 'anthropic', apiKey: 'sk-ant-env', keySource: 'env' });
    expect(
      combineAIConfig({}, dash({ provider: 'anthropic', unreadableKeys: ['anthropic'] })).reason,
    ).toMatch(/can't be decrypted/);
  });

  it('nothing chosen anywhere → mock', () => {
    expect(combineAIConfig({}, dash({ keys: { anthropic: 'k' } }))).toMatchObject({
      mock: true,
      source: 'default',
      reason: expect.stringMatching(/No provider chosen/),
    });
  });
});

describe('createEffectiveConfigResolver', () => {
  function setup(load: () => Promise<DashboardAI | null>) {
    let t = 0;
    const loader = jest.fn(load);
    const log = jest.fn();
    const resolver = createEffectiveConfigResolver({ env: ENV_GOOGLE, load: loader, now: () => t, log });
    return { resolver, loader, log, advance: (ms: number) => (t += ms) };
  }

  it('caches for 30 s, then reloads', async () => {
    let d = dash({ provider: 'anthropic' });
    const { resolver, loader, advance } = setup(async () => d);
    expect((await resolver.resolve()).provider).toBe('anthropic');
    d = dash({ provider: 'mock' });
    advance(29_999);
    expect((await resolver.resolve()).provider).toBe('anthropic');
    expect(loader).toHaveBeenCalledTimes(1);
    advance(1);
    expect((await resolver.resolve()).provider).toBe('mock');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('invalidate() takes effect on the next call', async () => {
    let d = dash({ provider: 'anthropic' });
    const { resolver } = setup(async () => d);
    await resolver.resolve();
    d = dash({});
    resolver.invalidate();
    expect((await resolver.resolve()).provider).toBe('google');
  });

  it('concurrent calls share one load', async () => {
    const { resolver, loader } = setup(async () => dash({}));
    await Promise.all([resolver.resolve(), resolver.resolve(), resolver.resolve()]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('a DB error falls back to the env (logged, cached for the TTL)', async () => {
    const { resolver, loader, log, advance } = setup(async () => {
      throw new Error('db down');
    });
    expect(await resolver.resolve()).toMatchObject({ provider: 'google', source: 'env' });
    await resolver.resolve();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    advance(30_000);
    await resolver.resolve();
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe('handlers use the effective config', () => {
  const briefBody = {
    input: {
      date: '2026-07-10',
      locationLabel: 'Lisbon',
      weatherSummary: '30°/20°',
      items: [],
      alerts: [],
      plants: {},
    },
  };
  const post = (path: string, body: unknown, token?: string) =>
    new Request(`http://localhost/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  function fakeLLM(config: AIConfig): LLM {
    const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };
    const withUsage =
      <T>(v: () => T) =>
      async (_r: unknown, _s?: AbortSignal, meter?: { add(u: typeof usage): void }) => {
        meter?.add(usage);
        return v();
      };
    return {
      model: config.model,
      identify: withUsage(() => ({ candidates: [] })),
      profile: withUsage(() => mockProfile(profileReq())),
      brief: withUsage(() => ({ headline: `From ${config.provider}`, sentences: ['One.', 'Two.'] })),
      alertCopy: withUsage(() => ({ alerts: [] })),
      chat: async function* () {},
    };
  }

  async function setup() {
    const backend = createMemoryBackend({}, [{ id: '11111111-1111-4111-8111-111111111111', token: 't1' }], {
      log: () => undefined,
    });
    const env = { ...ENV_GOOGLE, SETTINGS_ENCRYPTION_KEY: 'test-material' };
    const service = createAISettingsService({ store: backend.store, material: 'test-material' });
    const resolver = createEffectiveConfigResolver({ env, load: () => loadDashboardAI(backend, env) });
    const createLLM = jest.fn(fakeLLM);
    const getDeps = createServerDepsSource({ resolver, createLLM, backend, log: () => undefined });
    return { backend, service, resolver, createLLM, getDeps };
  }

  it('dashboard provider/model/key win over env; usage records the effective provider and model', async () => {
    const { backend, service, resolver, createLLM, getDeps } = await setup();
    // Env only at first.
    let res = await handleBrief(post('brief', briefBody, 't1'), await getDeps());
    expect(await res.json()).toMatchObject({ headline: 'From google', source: 'ai' });

    await service.write(
      { provider: 'anthropic', model: 'claude-sonnet-5-5', keys: { anthropic: 'sk-ant-dashboard-key' } },
      { id: '11111111-1111-4111-8111-111111111111' },
    );
    resolver.invalidate();
    res = await handleBrief(post('brief', briefBody, 't1'), await getDeps());
    expect(await res.json()).toMatchObject({ headline: 'From anthropic' });
    expect(createLLM).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'anthropic',
        model: 'claude-sonnet-5-5',
        apiKey: 'sk-ant-dashboard-key',
      }),
    );
    expect(backend.memory.state.usage.map((u) => [u.provider, u.model])).toEqual([
      ['google', 'gemini-3.8-flash'],
      ['anthropic', 'claude-sonnet-5-5'],
    ]);

    // Health reports the effective config, never the key.
    const health = await handleHealth(await getDeps()).json();
    expect(health).toEqual({ provider: 'anthropic', model: 'claude-sonnet-5-5', mock: false });

    // The adapter is reused while nothing changes.
    await getDeps();
    expect(createLLM).toHaveBeenCalledTimes(2);
  });

  it('dashboard mock turns the real model off (no gating, nothing recorded)', async () => {
    const { backend, service, resolver, getDeps } = await setup();
    await service.write({ provider: 'mock' }, { id: '11111111-1111-4111-8111-111111111111' });
    resolver.invalidate();
    const res = await handleBrief(post('brief', briefBody), await getDeps());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: 'mock' });
    expect(backend.memory.state.usage).toHaveLength(0);
    expect(await handleHealth(await getDeps()).json()).toEqual({
      provider: 'mock',
      model: 'mock',
      mock: true,
      reason: 'Mock selected in the dashboard',
    });
  });

  it('a model that fails to initialise falls back to the mock with a reason', async () => {
    const { getDeps, createLLM } = await setup();
    createLLM.mockImplementationOnce(() => {
      throw new Error('bad model id');
    });
    const deps = await getDeps();
    expect(deps.config).toMatchObject({ mock: true, reason: 'Model setup failed: bad model id' });
    expect(deps.llm).toBeNull();
  });

  it('settings table missing → env only, quietly', async () => {
    const { backend, getDeps } = await setup();
    backend.memory.state.settingsTableMissing = true;
    expect((await getDeps()).config).toMatchObject({ provider: 'google', source: 'env' });
  });
});
