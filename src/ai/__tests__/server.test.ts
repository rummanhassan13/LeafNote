import { chatReq, profileReq } from '../__fixtures__';
import { mockProfile } from '../mock/profile';
import { resolveAIConfig, DEFAULT_MODELS } from '../server/config';
import {
  handleAlertCopy,
  handleBrief,
  handleChat,
  handleHealth,
  handleIdentify,
  handleProfile,
  normalizeCandidates,
  type HandlerDeps,
  type LLM,
} from '../server/handlers';
import { createNDJSONParser, decodeNDJSON, encodeNDJSON, parseNDJSONText } from '../server/ndjson';
import { createRateLimiter, createRateLimiters, rateLimitKey } from '../server/rateLimit';
import { ChatEventSchema, type ChatEvent } from '../schemas';

const MOCK_DEPS: HandlerDeps = { config: resolveAIConfig({}), log: () => undefined };
const AI_CONFIG = { provider: 'google' as const, model: 'gemini-test', mock: false, apiKey: 'k' };

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const failingLLM = (): LLM & { calls: unknown[] } => {
  const calls: unknown[] = [];
  const fail = async (req: unknown) => {
    calls.push(req);
    throw new Error('provider down');
  };
  return {
    model: 'gemini-test',
    calls,
    identify: fail,
    profile: fail,
    brief: fail,
    alertCopy: fail,
    chat: (req) => ({
      [Symbol.asyncIterator]() {
        calls.push(req);
        return { next: () => Promise.reject(new Error('provider down')) };
      },
    }),
  } as LLM & { calls: unknown[] };
};

async function readEvents(res: Response): Promise<ChatEvent[]> {
  return parseNDJSONText(await res.text()).map((e) => ChatEventSchema.parse(e));
}

describe('resolveAIConfig', () => {
  it('supports OpenRouter with its own key and any vendor/model id', () => {
    expect(resolveAIConfig({ AI_PROVIDER: 'openrouter' })).toMatchObject({
      mock: true,
      reason: 'OPENROUTER_API_KEY is not set',
    });
    expect(resolveAIConfig({ AI_PROVIDER: 'OpenRouter', OPENROUTER_API_KEY: 'k' })).toMatchObject({
      provider: 'openrouter',
      model: DEFAULT_MODELS.openrouter,
      mock: false,
    });
    expect(
      resolveAIConfig({
        AI_PROVIDER: 'openrouter',
        OPENROUTER_API_KEY: 'k',
        AI_MODEL: 'anthropic/claude-haiku-5.5',
      }),
    ).toMatchObject({ model: 'anthropic/claude-haiku-5.5' });
  });

  it('defaults to mock when unset', () => {
    expect(resolveAIConfig({})).toMatchObject({
      provider: 'mock',
      mock: true,
      reason: 'AI_PROVIDER not set',
    });
    expect(resolveAIConfig({ AI_PROVIDER: 'mock' })).toMatchObject({ mock: true });
  });
  it('falls back to mock when the key is missing', () => {
    const c = resolveAIConfig({ AI_PROVIDER: 'anthropic' });
    expect(c).toMatchObject({ provider: 'mock', mock: true });
    expect(c.reason).toMatch(/ANTHROPIC_API_KEY/);
  });
  it('rejects unknown providers', () => {
    expect(resolveAIConfig({ AI_PROVIDER: 'llama', OPENAI_API_KEY: 'x' })).toMatchObject({ mock: true });
  });
  it('uses the default model per provider, or AI_MODEL', () => {
    expect(resolveAIConfig({ AI_PROVIDER: 'google', GOOGLE_GENERATIVE_AI_API_KEY: 'k' })).toMatchObject({
      provider: 'google',
      model: DEFAULT_MODELS.google,
      mock: false,
    });
    expect(resolveAIConfig({ AI_PROVIDER: 'OpenAI', OPENAI_API_KEY: 'k', AI_MODEL: 'gpt-x' })).toMatchObject({
      provider: 'openai',
      model: 'gpt-x',
    });
  });
});

describe('rate limiter', () => {
  it('allows `limit` requests per sliding window', () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect(rl.check('a', 0).ok).toBe(true);
    expect(rl.check('a', 100).ok).toBe(true);
    expect(rl.check('a', 200).ok).toBe(true);
    const blocked = rl.check('a', 300);
    expect(blocked).toEqual({ ok: false, remaining: 0, retryAfterSec: 1 });
    expect(rl.check('b', 300).ok).toBe(true);
    expect(rl.check('a', 1001).ok).toBe(true); // first hit slid out
    expect(rl.check('a', 1002).ok).toBe(false);
  });

  it('keys by device id header, else IP', () => {
    expect(rateLimitKey(new Headers({ 'x-device-id': 'dev_123456' }))).toBe('d:dev_123456');
    expect(
      rateLimitKey(new Headers({ 'x-device-id': 'bad id!', 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })),
    ).toBe('ip:1.2.3.4');
    expect(rateLimitKey(new Headers())).toBe('anonymous');
  });

  it('returns 429 with retry-after from handlers', async () => {
    const deps: HandlerDeps = { ...MOCK_DEPS, limiters: createRateLimiters() };
    const h = { 'x-device-id': 'device-abc' };
    for (let i = 0; i < 20; i++) {
      expect((await handleIdentify(post('identify', { imageBase64: 'a'.repeat(40) }, h), deps)).status).toBe(
        200,
      );
    }
    const res = await handleIdentify(post('identify', { imageBase64: 'a'.repeat(40) }, h), deps);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('NDJSON', () => {
  const events: ChatEvent[] = [
    { type: 'tool', name: 'getPlant' },
    { type: 'text', delta: 'Héllo 🌿 wörld\n' },
    { type: 'done', source: 'mock' },
  ];

  async function* gen<T>(items: T[]) {
    for (const i of items) yield i;
  }

  it('round-trips through a byte stream', async () => {
    const out = [];
    for await (const v of decodeNDJSON(encodeNDJSON(gen(events)))) out.push(v);
    expect(out).toEqual(events);
  });

  it('parses chunks split mid-line and mid-codepoint', async () => {
    const bytes = new TextEncoder().encode(events.map((e) => JSON.stringify(e)).join('\n') + '\n');
    for (const size of [1, 2, 3, 5, 7, 13]) {
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size));
          c.close();
        },
      });
      const out = [];
      for await (const v of decodeNDJSON(stream)) out.push(v);
      expect(out).toEqual(events);
    }
  });

  it('handles a final line without newline and skips garbage', () => {
    const p = createNDJSONParser();
    expect(p.push('{"a":1}\n{"b"')).toEqual([{ a: 1 }]);
    expect(p.push(':2}\nnot json\n{"c":3}')).toEqual([{ b: 2 }]);
    expect(p.flush()).toEqual([{ c: 3 }]);
  });

  it('emits an error value when the source throws', async () => {
    async function* boom() {
      yield 1;
      throw new Error('x');
    }
    const out = [];
    for await (const v of decodeNDJSON(encodeNDJSON<unknown>(boom(), { onError: () => ({ err: true }) })))
      out.push(v);
    expect(out).toEqual([1, { err: true }]);
  });
});

describe('handlers (mock provider)', () => {
  it('health reports mock + reason', async () => {
    const res = handleHealth(MOCK_DEPS);
    expect(await res.json()).toEqual({
      provider: 'mock',
      model: 'mock',
      mock: true,
      reason: 'AI_PROVIDER not set',
    });
  });

  it('identify: 400 on bad JSON and bad input', async () => {
    expect((await handleIdentify(post('identify', '{nope'), MOCK_DEPS)).status).toBe(400);
    const res = await handleIdentify(post('identify', { imageBase64: '' }), MOCK_DEPS);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/imageBase64/);
    const tooBig = await handleIdentify(post('identify', { imageBase64: 'a'.repeat(6_000_000) }), MOCK_DEPS);
    expect(tooBig.status).toBe(400);
  });

  it('identify: mock with hint, accepts data URIs', async () => {
    const res = await handleIdentify(
      post('identify', { imageBase64: 'data:image/png;base64,' + 'A'.repeat(64), hint: 'seed:monstera' }),
      MOCK_DEPS,
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.source).toBe('mock');
    expect(body.candidates[0].commonName).toBe('Monstera');
  });

  it('profile: strips coordinates and never echoes them', async () => {
    const req = profileReq() as unknown as Record<string, unknown>;
    const body = {
      ...req,
      lat: 38.72,
      lon: -9.14,
      climate: { ...(req.climate as object), lat: 38.72, lon: -9.14 },
    };
    const res = await handleProfile(post('profile', body), MOCK_DEPS);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toMatch(/38\.72|-9\.14|"lat"|"lon"/);
    expect(JSON.parse(text)).toMatchObject({
      source: 'mock',
      model: 'mock',
      profile: { commonName: 'Basil' },
    });
  });

  it('profile: 400 on invalid placement', async () => {
    const res = await handleProfile(
      post('profile', { ...profileReq(), placement: { setting: 'moon' } }),
      MOCK_DEPS,
    );
    expect(res.status).toBe(400);
  });

  it('brief + alert-copy work on the mock', async () => {
    const brief = await handleBrief(
      post('brief', {
        input: {
          date: '2026-07-10',
          locationLabel: 'Lisbon',
          weatherSummary: '30°/20°',
          items: [],
          alerts: [],
          plants: {},
        },
      }),
      MOCK_DEPS,
    );
    expect(brief.status).toBe(200);
    expect((await brief.json()).source).toBe('mock');
    const alerts = await handleAlertCopy(
      post('alert-copy', {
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
      }),
      MOCK_DEPS,
    );
    const body = await alerts.json();
    expect(body.alerts[0].key).toBe('strong_wind:z1:2026-07-10');
    expect(body.alerts[0].title).toBe('Strong wind on the balcony');
  });

  it('chat: streams NDJSON with the mock', async () => {
    const res = await handleChat(post('chat', chatReq('Watered all balcony plants')), MOCK_DEPS);
    expect(res.headers.get('content-type')).toMatch(/application\/x-ndjson/);
    const events = await readEvents(res);
    expect(events.find((e) => e.type === 'action')).toBeTruthy();
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });
  });

  it('chat: 400 on invalid request', async () => {
    expect((await handleChat(post('chat', { messages: [], context: {} }), MOCK_DEPS)).status).toBe(400);
  });
});

describe('handlers (LLM path)', () => {
  it('falls back to mock on LLM errors for every endpoint', async () => {
    const llm = failingLLM();
    const deps: HandlerDeps = { config: AI_CONFIG, llm, log: () => undefined };
    const id = await (await handleIdentify(post('identify', { imageBase64: 'b'.repeat(40) }), deps)).json();
    expect(id.source).toBe('mock');
    const prof = await (
      await handleProfile(post('profile', { ...profileReq(), lat: 1, lon: 2 }), deps)
    ).json();
    expect(prof).toMatchObject({ source: 'mock', model: 'mock' });
    const events = await readEvents(await handleChat(post('chat', chatReq('fed the rose')), deps));
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });
    expect(events.some((e) => e.type === 'action')).toBe(true);
    // The LLM never saw coordinates.
    expect(JSON.stringify(llm.calls)).not.toMatch(/"lat"|"lon"/);
  });

  it('uses LLM output, normalized and marked ai', async () => {
    const llm: LLM = {
      model: 'gemini-test',
      identify: async () => ({
        candidates: [
          { commonName: 'Pothos', scientificName: 'Epipremnum aureum', confidence: 0.4 },
          { commonName: 'Golden Pothos', scientificName: 'Epipremnum aureum', confidence: 0.7 },
        ],
      }),
      profile: async (req) => mockProfile(req),
      brief: async () => ({ headline: 'Sunny.', sentences: ['One.', 'Two.'] }),
      alertCopy: async () => ({ alerts: [] }),
      chat: async function* () {
        yield { type: 'text', delta: 'Moving it.' } as ChatEvent;
        yield {
          type: 'action',
          id: 'call_1',
          action: { kind: 'movePlant', plantId: 'p-monstera', toZoneName: 'Bedroom' },
          summary: 'Moved Monty to Bedroom',
        } as ChatEvent;
        // Unknown plant id → dropped by the handler.
        yield {
          type: 'action',
          id: 'call_2',
          action: { kind: 'snooze', plantIds: ['ghost'], days: 2 },
          summary: 'x',
        } as ChatEvent;
      },
    };
    const deps: HandlerDeps = { config: AI_CONFIG, llm };
    const id = await (await handleIdentify(post('identify', { imageBase64: 'c'.repeat(40) }), deps)).json();
    expect(id.source).toBe('ai');
    expect(id.candidates).toHaveLength(3);
    expect(id.candidates[0]).toMatchObject({ commonName: 'Golden Pothos', confidence: 0.7 });
    expect(new Set(id.candidates.map((c: { scientificName: string }) => c.scientificName)).size).toBe(3);

    const prof = await (await handleProfile(post('profile', profileReq()), deps)).json();
    expect(prof).toMatchObject({ source: 'ai', model: 'gemini-test' });

    const events = await readEvents(await handleChat(post('chat', chatReq('moved monty to bedroom')), deps));
    expect(events.map((e) => e.type)).toEqual(['text', 'action', 'done']);
    expect(events[2]).toEqual({ type: 'done', source: 'ai' });
  });

  it('emits an error event if the LLM fails mid-stream', async () => {
    const llm = {
      ...failingLLM(),
      chat: async function* () {
        yield { type: 'text', delta: 'Half' } as ChatEvent;
        throw new Error('socket closed');
      },
    };
    const events = await readEvents(
      await handleChat(post('chat', chatReq('hi')), { config: AI_CONFIG, llm, log: () => undefined }),
    );
    expect(events.map((e) => e.type)).toEqual(['text', 'error', 'done']);
  });

  it('normalizeCandidates pads, dedupes and sorts', () => {
    const out = normalizeCandidates(
      [{ commonName: 'A', scientificName: 'a', confidence: 1.4 }],
      [
        { commonName: 'A', scientificName: 'a', confidence: 0.5 },
        { commonName: 'B', scientificName: 'b', confidence: 0.3 },
        { commonName: 'C', scientificName: 'c', confidence: 0.2 },
      ],
    );
    expect(out.map((c) => c.commonName)).toEqual(['A', 'B', 'C']);
    expect(out[0].confidence).toBe(1);
  });
});
