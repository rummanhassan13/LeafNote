/** AI routes with accounts: gating (401/403/429/503), per-user rate limits and usage recording. */
import { chatReq as chatRequest, profileReq as profileRequest } from '@/ai/__fixtures__';
import { mockProfile } from '@/ai/mock/profile';
import { ChatEventSchema, type ChatEvent } from '@/ai/schemas';
import { resolveAIConfig } from '@/ai/server/config';
import {
  handleAlertCopy,
  handleBrief,
  handleChat,
  handleIdentify,
  handleProfile,
  type HandlerDeps,
  type LLM,
} from '@/ai/server/handlers';
import { parseNDJSONText } from '@/ai/server/ndjson';
import { createRateLimiter, createRateLimiters } from '@/ai/server/rateLimit';

import { createMemoryBackend } from '../server/memory';

const AI_CONFIG = { provider: 'google' as const, model: 'gemini-test', mock: false, apiKey: 'k' };
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';

const profileReq = profileRequest();
const chatReq = chatRequest('How is my basil?');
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
const alertBody = {
  hits: [
    {
      type: 'strong_wind',
      severity: 'warning',
      zoneId: 'z1',
      plantIds: [],
      validFor: '2026-07-10',
      metric: { label: 'Gusts', value: 70, unit: ' km/h' },
    },
  ],
  plants: [],
  zones: [{ id: 'z1', name: 'Balcony' }],
};

const USAGE = { inputTokens: 100, outputTokens: 25, totalTokens: 125 };

/** A fake model that reports usage like the AI SDK adapter (`meter.add`). */
function usageLLM(opts: { fail?: boolean } = {}): LLM {
  const profile = mockProfile(profileReq);
  const meterThen =
    <T>(value: () => T) =>
    async (_req: unknown, _signal?: AbortSignal, meter?: { add(u: typeof USAGE): void }) => {
      meter?.add(USAGE);
      if (opts.fail) throw new Error('bad output');
      return value();
    };
  return {
    model: 'gemini-test',
    identify: meterThen(() => ({
      candidates: [{ commonName: 'Basil', scientificName: 'Ocimum basilicum', confidence: 0.9 }],
    })),
    profile: meterThen(() => profile),
    brief: meterThen(() => ({
      headline: 'Water the basil',
      sentences: ['Only the basil needs water today.', 'Everything else can wait.'],
    })),
    alertCopy: meterThen(() => ({ alerts: [] })),
    chat: async function* (_req, signal, meter) {
      yield { type: 'text', delta: 'Hello ' } as ChatEvent;
      meter?.add({ inputTokens: 40, outputTokens: 10, totalTokens: 50 });
      if (opts.fail) throw new Error('stream broke');
      if (signal?.aborted) return;
      yield { type: 'text', delta: 'there.' } as ChatEvent;
      meter?.add({ inputTokens: 60, outputTokens: 15, totalTokens: 75 });
    },
  } as LLM;
}

function setup(opts: { llm?: LLM; config?: Parameters<typeof createMemoryBackend>[0]; mock?: boolean } = {}) {
  const backend = createMemoryBackend(
    { defaultMonthlyTokens: 1_000, ...opts.config },
    [
      { id: U1, token: 't1' },
      { id: U2, token: 't2', aiEnabled: false },
      { id: U3, token: 't3', aiMonthlyTokenLimit: 100 },
    ],
    { log: () => undefined },
  );
  const deps: HandlerDeps = {
    config: opts.mock ? resolveAIConfig({}) : AI_CONFIG,
    llm: opts.mock ? null : (opts.llm ?? usageLLM()),
    backend,
    log: () => undefined,
  };
  return { deps, backend, state: backend.memory.state };
}

const post = (path: string, body: unknown, token?: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });

async function events(res: Response): Promise<ChatEvent[]> {
  return parseNDJSONText(await res.text()).map((e) => ChatEventSchema.parse(e));
}

describe('AI gating (backend configured, real model)', () => {
  it('401 auth_required when signed out or with an invalid token', async () => {
    const { deps, state } = setup();
    for (const token of [undefined, 'forged']) {
      const res = await handleBrief(post('brief', briefBody, token), deps);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ code: 'auth_required' });
    }
    const chat = await handleChat(post('chat', chatReq), deps);
    expect(chat.status).toBe(401);
    expect(state.usage).toHaveLength(0);
  });

  it('403 ai_disabled and 429 quota_exceeded', async () => {
    const { deps, state } = setup();
    const off = await handleProfile(post('profile', profileReq, 't2'), deps);
    expect(off.status).toBe(403);
    expect(await off.json()).toMatchObject({ code: 'ai_disabled' });

    // U3 has a 100-token allowance; the first call (125 tokens) is allowed, the next is over quota.
    expect((await handleBrief(post('brief', briefBody, 't3'), deps)).status).toBe(200);
    const over = await handleBrief(post('brief', briefBody, 't3'), deps);
    expect(over.status).toBe(429);
    expect(await over.json()).toMatchObject({ code: 'quota_exceeded' });
    expect(state.usage).toHaveLength(1);
  });

  it('503 when Supabase is unreachable (client falls back to its mock)', async () => {
    const { deps, state } = setup();
    state.down = true;
    const res = await handleBrief(post('brief', briefBody, 't1'), deps);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: 'not_configured' });
  });

  it('AI_REQUIRE_ACCOUNT=false lets signed-out callers through and records usage without a user', async () => {
    const { deps, state } = setup({ config: { requireAccount: false } });
    const res = await handleBrief(post('brief', briefBody), deps);
    expect(res.status).toBe(200);
    expect(state.usage).toEqual([expect.objectContaining({ userId: null, endpoint: 'brief', ok: true })]);
    // Signed-in users are still subject to their own switches.
    expect((await handleBrief(post('brief', briefBody, 't2'), deps)).status).toBe(403);
  });

  it('records usage for every JSON endpoint on success', async () => {
    const { deps, state } = setup();
    expect(
      (await handleIdentify(post('identify', { imageBase64: 'aGVsbG8gd29ybGQgcGxhbnQ=' }, 't1'), deps))
        .status,
    ).toBe(200);
    expect((await handleProfile(post('profile', profileReq, 't1'), deps)).status).toBe(200);
    const brief = await handleBrief(post('brief', briefBody, 't1'), deps);
    expect(await brief.json()).toMatchObject({ source: 'ai' });
    expect((await handleAlertCopy(post('alert-copy', alertBody, 't1'), deps)).status).toBe(200);
    expect(state.usage.map((u) => u.endpoint)).toEqual(['identify', 'profile', 'brief', 'alert-copy']);
    for (const row of state.usage) {
      expect(row).toMatchObject({
        userId: U1,
        provider: 'google',
        model: 'gemini-test',
        ...USAGE,
        ok: true,
      });
    }
  });

  it('records ok=false with the known usage when output falls back to the mock', async () => {
    const { deps, state } = setup({ llm: usageLLM({ fail: true }) });
    const res = await handleBrief(post('brief', briefBody, 't1'), deps);
    expect(await res.json()).toMatchObject({ source: 'mock' });
    expect(state.usage).toEqual([
      expect.objectContaining({ endpoint: 'brief', ok: false, totalTokens: 125 }),
    ]);
  });

  it('records ok=false with 0 tokens when the provider fails before reporting usage', async () => {
    const llm = usageLLM();
    llm.brief = async () => {
      throw new Error('provider down');
    };
    const { deps, state } = setup({ llm });
    await handleBrief(post('brief', briefBody, 't1'), deps);
    expect(state.usage).toEqual([expect.objectContaining({ ok: false, totalTokens: 0, inputTokens: 0 })]);
  });

  it('chat: records summed step usage when the stream ends', async () => {
    const { deps, state } = setup();
    const res = await handleChat(post('chat', chatReq, 't1'), deps);
    const evs = await events(res);
    expect(evs.at(-1)).toEqual({ type: 'done', source: 'ai' });
    expect(state.usage).toEqual([
      expect.objectContaining({
        userId: U1,
        endpoint: 'chat',
        inputTokens: 100,
        outputTokens: 25,
        totalTokens: 125,
        ok: true,
      }),
    ]);
  });

  it('chat: a stream failing mid-way records ok=false with partial usage', async () => {
    const { deps, state } = setup({ llm: usageLLM({ fail: true }) });
    const evs = await events(await handleChat(post('chat', chatReq, 't1'), deps));
    expect(evs.some((e) => e.type === 'error')).toBe(true);
    expect(state.usage).toEqual([expect.objectContaining({ ok: false, totalTokens: 50 })]);
  });

  it('chat: a client abort records ok=false', async () => {
    const { deps, state } = setup();
    const res = await handleChat(post('chat', chatReq, 't1'), deps);
    const reader = res.body!.getReader();
    await reader.read(); // first event
    await reader.cancel();
    expect(state.usage).toEqual([expect.objectContaining({ endpoint: 'chat', ok: false, totalTokens: 50 })]);
  });

  it('rate-limits by user id across devices', async () => {
    const { deps } = setup();
    deps.limiters = { ...createRateLimiters(), brief: createRateLimiter({ limit: 2, windowMs: 60_000 }) };
    const device = (d: string) => ({ 'x-device-id': `device-${d}` });
    expect((await handleBrief(post('brief', briefBody, 't1', device('aaaa')), deps)).status).toBe(200);
    expect((await handleBrief(post('brief', briefBody, 't1', device('bbbb')), deps)).status).toBe(200);
    const third = await handleBrief(post('brief', briefBody, 't1', device('cccc')), deps);
    expect(third.status).toBe(429);
    expect(third.headers.get('retry-after')).toBeTruthy();
  });
});

describe('mock provider with a backend', () => {
  it('does not gate or record usage', async () => {
    const { deps, state } = setup({ mock: true });
    const res = await handleBrief(post('brief', briefBody), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: 'mock' });
    expect((await handleBrief(post('brief', briefBody, 't2'), deps)).status).toBe(200);
    expect((await handleChat(post('chat', chatReq, 'forged'), deps)).status).toBe(200);
    expect(state.usage).toHaveLength(0);
  });

  it('ignores an unreachable Supabase', async () => {
    const { deps, state } = setup({ mock: true });
    state.down = true;
    expect((await handleBrief(post('brief', briefBody, 't1'), deps)).status).toBe(200);
  });
});

describe('no backend configured', () => {
  it('behaves as before: real model without any account, nothing recorded', async () => {
    const deps: HandlerDeps = { config: AI_CONFIG, llm: usageLLM(), backend: null, log: () => undefined };
    const res = await handleBrief(post('brief', briefBody), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: 'ai' });
    expect((await handleChat(post('chat', chatReq), deps)).status).toBe(200);
  });
});
