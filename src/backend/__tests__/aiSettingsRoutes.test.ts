/** /api/admin/ai-settings (GET/PUT) and /api/admin/ai-settings/test. */
import { createRateLimiter } from '@/ai/server/rateLimit';

import { AISettingsSchema, AITestResultSchema, ApiErrorCodeSchema } from '../contract';
import { createMemoryBackend, type MemoryUserSeed } from '../server/memory';
import {
  handleAISettingsGet,
  handleAISettingsPut,
  handleAISettingsTest,
  type AISettingsDeps,
  type RouteDeps,
} from '../server/routes';

const ADA = '11111111-1111-4111-8111-111111111111'; // profiles.is_admin → view only
const BO = '22222222-2222-4222-8222-222222222222'; // not an admin
const BOSS = '33333333-3333-4333-8333-333333333333'; // ADMIN_EMAILS → can edit

const SEED: MemoryUserSeed[] = [
  { id: ADA, email: 'ada@example.com', token: 'ada', isAdmin: true },
  { id: BO, email: 'bo@example.com', token: 'bo' },
  { id: BOSS, email: 'Boss@Example.com', token: 'boss' },
];

const ANTHROPIC_KEY = 'sk-ant-api03-PLAINTEXTsecretVALUE9z8y';
const ENV = {
  AI_PROVIDER: 'google',
  GOOGLE_GENERATIVE_AI_API_KEY: 'AIzaEnvironmentKey4321',
};

function setup(
  opts: { env?: Record<string, string>; ping?: AISettingsDeps['ping']; timeoutMs?: number } = {},
) {
  const backend = createMemoryBackend({ adminEmails: ['boss@example.com'] }, SEED, { log: () => undefined });
  const ping = jest.fn(
    opts.ping ?? (async () => ({ text: 'OK', usage: { inputTokens: 12, outputTokens: 1, totalTokens: 13 } })),
  );
  const invalidate = jest.fn();
  const deps: RouteDeps = {
    backend,
    aiConfig: () => ({ provider: 'google', model: 'gemini-3.5-flash', mock: false }),
    aiSettings: { env: opts.env ?? ENV, invalidate, ping, testTimeoutMs: opts.timeoutMs },
    log: () => undefined,
  };
  return { backend, deps, ping, invalidate, state: backend.memory.state };
}

const req = (method: string, path: string, token?: string, body?: unknown) =>
  new Request(`http://localhost/api/admin/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
const get = (token?: string) => req('GET', 'ai-settings', token);
const put = (token: string | undefined, body: unknown) => req('PUT', 'ai-settings', token, body);
const test = (token: string | undefined, body: unknown = {}) => req('POST', 'ai-settings/test', token, body);

async function expectError(res: Response, status: number, code?: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get('cache-control')).toBe('no-store');
  const body = await res.json();
  expect(typeof body.error).toBe('string');
  if (code) expect(ApiErrorCodeSchema.parse(body.code)).toBe(code);
  return body as { error: string; code?: string };
}

describe('access', () => {
  it('401 signed out, 403 for non-admins on every route', async () => {
    const { deps } = setup();
    await expectError(await handleAISettingsGet(get(), deps), 401, 'auth_required');
    await expectError(await handleAISettingsGet(get('bo'), deps), 403, 'forbidden');
    await expectError(await handleAISettingsPut(put('bo', { provider: 'mock' }), deps), 403, 'forbidden');
    await expectError(await handleAISettingsTest(test('bo'), deps), 403, 'forbidden');
  });

  it('503 without a backend', async () => {
    const { deps } = setup();
    await expectError(
      await handleAISettingsGet(get('boss'), { ...deps, backend: null }),
      503,
      'not_configured',
    );
  });

  it('profiles.is_admin admins can view (canEdit false) but not save or test', async () => {
    const { deps, state, ping } = setup();
    const res = await handleAISettingsGet(get('ada'), deps);
    expect(res.status).toBe(200);
    expect(AISettingsSchema.parse(await res.json()).canEdit).toBe(false);
    const denied = await expectError(
      await handleAISettingsPut(put('ada', { provider: 'mock' }), deps),
      403,
      'forbidden',
    );
    expect(denied.error).toMatch(/ADMIN_EMAILS/);
    await expectError(await handleAISettingsTest(test('ada'), deps), 403, 'forbidden');
    expect(state.appSettings.size).toBe(0);
    expect(ping).not.toHaveBeenCalled();
  });

  it('ADMIN_EMAILS admins can edit (case-insensitive)', async () => {
    const { deps } = setup();
    const body = AISettingsSchema.parse(await (await handleAISettingsGet(get('boss'), deps)).json());
    expect(body.canEdit).toBe(true);
    expect(body.effective).toMatchObject({ provider: 'google', source: 'env', keySource: 'env' });
  });
});

describe('PUT /api/admin/ai-settings', () => {
  it('saves provider, model and a key; returns the GET payload and invalidates the cache', async () => {
    const { deps, state, invalidate } = setup();
    const res = await handleAISettingsPut(
      put('boss', {
        provider: 'anthropic',
        model: 'claude-sonnet-5-5',
        keys: { anthropic: `  ${ANTHROPIC_KEY} ` },
      }),
      deps,
    );
    expect(res.status).toBe(200);
    const body = AISettingsSchema.parse(await res.json());
    expect(body.effective).toMatchObject({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      mock: false,
      source: 'dashboard',
      modelSource: 'dashboard',
      keySource: 'dashboard',
    });
    expect(body.saved).toMatchObject({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      updatedBy: 'Boss@Example.com',
    });
    expect(body.providers.find((p) => p.id === 'anthropic')?.key).toMatchObject({
      source: 'dashboard',
      last4: '9z8y',
    });
    expect(body.warnings).toBeUndefined();
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(state.appSettings.get('ai')?.updatedBy).toBe(BOSS);
  });

  it('GET and PUT never contain the key or its ciphertext', async () => {
    const { deps, state } = setup();
    const putText = await (
      await handleAISettingsPut(put('boss', { keys: { anthropic: ANTHROPIC_KEY } }), deps)
    ).text();
    const stored = state.appSettings.get('ai')!.value as {
      keys: { anthropic: { ciphertext: string; iv: string } };
    };
    const { ciphertext, iv } = stored.keys.anthropic;
    for (const token of ['boss', 'ada']) {
      const getText = await (await handleAISettingsGet(get(token), deps)).text();
      for (const text of [putText, getText]) {
        expect(text).not.toContain(ANTHROPIC_KEY);
        expect(text).not.toContain('PLAINTEXTsecret');
        expect(text).not.toContain(ciphertext);
        expect(text).not.toContain(iv);
        expect(text).not.toContain('AIzaEnvironmentKey4321');
        expect(text).not.toContain('ciphertext');
      }
    }
  });

  it('null clears dashboard values so the env applies again', async () => {
    const { deps } = setup();
    await handleAISettingsPut(
      put('boss', { provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }),
      deps,
    );
    const res = await handleAISettingsPut(put('boss', { provider: null, keys: { anthropic: null } }), deps);
    const body = AISettingsSchema.parse(await res.json());
    expect(body.effective).toMatchObject({ provider: 'google', source: 'env' });
    expect(body.saved.provider).toBeNull();
    expect(body.providers.find((p) => p.id === 'anthropic')?.key.source).toBeNull();
  });

  it('missing key for the chosen provider → mock with a reason', async () => {
    const { deps } = setup();
    const body = AISettingsSchema.parse(
      await (await handleAISettingsPut(put('boss', { provider: 'openai' }), deps)).json(),
    );
    expect(body.effective).toMatchObject({ provider: 'mock', mock: true, chosen: 'openai' });
    expect(body.effective.reason).toMatch(/OPENAI_API_KEY/);
  });

  it('returns prefix warnings without blocking', async () => {
    const { deps } = setup();
    const body = AISettingsSchema.parse(
      await (await handleAISettingsPut(put('boss', { keys: { openrouter: ANTHROPIC_KEY } }), deps)).json(),
    );
    expect(body.warnings).toEqual([expect.stringMatching(/Anthropic key, not OpenRouter/)]);
    expect(body.providers.find((p) => p.id === 'openrouter')?.key.source).toBe('dashboard');
  });

  it.each([
    ['bad JSON', '{nope'],
    ['empty body', {}],
    ['unknown field', { provider: 'mock', admin: true }],
    ['unknown provider', { provider: 'skynet' }],
    ['key for the mock', { keys: { mock: 'x' } }],
    ['model with spaces', { model: 'claude haiku' }],
    ['model too long', { model: 'm'.repeat(201) }],
    ['key too long', { keys: { openai: `sk-${'a'.repeat(600)}` } }],
    ['blank key', { keys: { openai: '   ' } }],
    ['key with a space', { keys: { openai: 'sk-abc def12345' } }],
  ])('400 on %s, nothing saved', async (_label, body) => {
    const { deps, state, invalidate } = setup();
    await expectError(await handleAISettingsPut(put('boss', body), deps), 400);
    expect(state.appSettings.size).toBe(0);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('before 0002 is applied: GET shows a notice (read-only, env applies), PUT is 503', async () => {
    const { deps, state } = setup();
    state.settingsTableMissing = true;
    const body = AISettingsSchema.parse(await (await handleAISettingsGet(get('boss'), deps)).json());
    expect(body.notice).toMatch(/0002_app_settings\.sql/);
    expect(body.canEdit).toBe(false);
    expect(body.effective).toMatchObject({ provider: 'google', source: 'env' });
    const err = await expectError(
      await handleAISettingsPut(put('boss', { provider: 'mock' }), deps),
      503,
      'not_configured',
    );
    expect(err.error).toMatch(/0002_app_settings\.sql/);
  });

  it('503 when Supabase is down', async () => {
    const { deps, state } = setup();
    state.down = true;
    await expectError(await handleAISettingsGet(get('boss'), deps), 503, 'not_configured');
  });
});

describe('POST /api/admin/ai-settings/test', () => {
  it('pings the effective model, reports latency and reply, records one usage row', async () => {
    const { deps, ping, state } = setup();
    await handleAISettingsPut(
      put('boss', { provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }),
      deps,
    );
    const res = await handleAISettingsTest(test('boss'), deps);
    const body = AITestResultSchema.parse(await res.json());
    expect(body).toMatchObject({ ok: true, provider: 'anthropic', model: 'claude-haiku-5-5', reply: 'OK' });
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
    expect(ping).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'anthropic', apiKey: ANTHROPIC_KEY }),
      'Reply with the single word OK',
      expect.any(AbortSignal),
    );
    expect(state.usage).toEqual([
      expect.objectContaining({
        userId: BOSS,
        endpoint: 'test',
        provider: 'anthropic',
        totalTokens: 13,
        ok: true,
      }),
    ]);
  });

  it('tests a given provider/model before saving', async () => {
    const { deps, ping } = setup();
    const body = AITestResultSchema.parse(
      await (
        await handleAISettingsTest(test('boss', { provider: 'google', model: 'gemini-3.8-flash' }), deps)
      ).json(),
    );
    expect(body).toMatchObject({ ok: true, provider: 'google', model: 'gemini-3.8-flash' });
    expect(ping.mock.calls[0][0]).toMatchObject({ apiKey: 'AIzaEnvironmentKey4321' });
  });

  it('no key → ok:false with the reason, no call made', async () => {
    const { deps, ping, state } = setup();
    const body = AITestResultSchema.parse(
      await (await handleAISettingsTest(test('boss', { provider: 'openai' }), deps)).json(),
    );
    expect(body).toMatchObject({ ok: false, provider: 'openai' });
    expect(body.error).toMatch(/OPENAI_API_KEY/);
    expect(ping).not.toHaveBeenCalled();
    expect(state.usage).toHaveLength(0);
  });

  it('times out after the limit and aborts the call', async () => {
    let signal: AbortSignal | undefined;
    const { deps, state } = setup({
      timeoutMs: 30,
      ping: (_c, _p, s) => {
        signal = s;
        return new Promise(() => undefined); // never settles, ignores the signal
      },
    });
    const body = AITestResultSchema.parse(await (await handleAISettingsTest(test('boss'), deps)).json());
    expect(body).toMatchObject({ ok: false, provider: 'google' });
    expect(body.error).toMatch(/No answer within/);
    expect(signal?.aborted).toBe(true);
    expect(state.usage).toEqual([expect.objectContaining({ endpoint: 'test', ok: false, totalTokens: 0 })]);
  });

  it('sanitises provider errors (no key echoed) and keeps the status', async () => {
    const { deps } = setup({
      ping: async (config) => {
        throw Object.assign(new Error(`Invalid API key: ${config.apiKey}`), { statusCode: 401 });
      },
    });
    await handleAISettingsPut(
      put('boss', { provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }),
      deps,
    );
    const text = await (await handleAISettingsTest(test('boss'), deps)).text();
    expect(text).not.toContain(ANTHROPIC_KEY);
    expect(text).not.toContain('PLAINTEXTsecret');
    const body = AITestResultSchema.parse(JSON.parse(text));
    expect(body).toMatchObject({ ok: false, provider: 'anthropic' });
    expect(body.error).toMatch(/^HTTP 401: Invalid API key: \[redacted\]\. Check the API key\.$/);
  });

  it('400 on an invalid body; 429 past the per-admin limit', async () => {
    const { deps } = setup();
    await expectError(await handleAISettingsTest(test('boss', { provider: 'nope' }), deps), 400);
    deps.aiSettings!.testLimiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect((await handleAISettingsTest(test('boss'), deps)).status).toBe(200);
    const limited = await handleAISettingsTest(test('boss'), deps);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
  });
});
