import { chatReq, profileReq } from '../__fixtures__';
import { createAIClient, type FetchLike } from '../client';
import type { ChatEvent } from '../schemas';

type Res = Awaited<ReturnType<FetchLike>>;
const jsonRes = (body: unknown, status = 200): Res => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  body: null,
});

async function collect(it: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('AI client with accounts', () => {
  it('sends Authorization: Bearer <token> when a token exists, and nothing when it does not', async () => {
    const seen: Record<string, string>[] = [];
    const fetchImpl: FetchLike = async (_url, init) => {
      seen.push(init.headers);
      return jsonRes({ provider: 'google', model: 'm', mock: false });
    };
    let token: string | null = 'tok-123';
    const client = createAIClient({ deviceId: 'd', fetchImpl, getAccessToken: async () => token });
    await client.health();
    token = null;
    await client.health();
    expect(seen[0].authorization).toBe('Bearer tok-123');
    expect(seen[0]['x-device-id']).toBe('d');
    expect(seen[1]).not.toHaveProperty('authorization');
  });

  it('still works when the token getter throws', async () => {
    const client = createAIClient({
      deviceId: 'd',
      fetchImpl: async (_u, init) =>
        jsonRes({ provider: 'mock', model: 'mock', mock: !init.headers.authorization }),
      getAccessToken: async () => {
        throw new Error('storage broken');
      },
    });
    expect((await client.health()).mock).toBe(true);
  });

  it.each([
    [401, 'auth_required'],
    [403, 'ai_disabled'],
    [429, 'quota_exceeded'],
  ] as const)('falls back to the mock on %i and surfaces code %s', async (status, code) => {
    const fallbacks: [string, string, string | undefined][] = [];
    const client = createAIClient({
      deviceId: 'd',
      fetchImpl: async () => jsonRes({ error: 'nope', code }, status),
      getAccessToken: async () => 'tok',
      onFallback: (e, r, c) => fallbacks.push([e, r, c]),
    });
    expect((await client.profile(profileReq())).source).toBe('mock');
    const events = await collect(client.chat(chatReq('watered the basil')));
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });
    expect(fallbacks.map((f) => [f[0], f[2]])).toEqual([
      ['profile', code],
      ['chat', code],
    ]);
  });

  it('reports no code for errors without one', async () => {
    const codes: (string | undefined)[] = [];
    const client = createAIClient({
      deviceId: 'd',
      fetchImpl: async () => jsonRes({ error: 'boom', code: 'something_else' }, 500),
      onFallback: (_e, _r, c) => codes.push(c),
    });
    await client.health();
    expect(codes).toEqual([undefined]);
  });
});
