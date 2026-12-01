/**
 * The Supabase store against a fake HTTP backend (no network): checks the requests supabase-js sends
 * and how responses/errors are mapped.
 */
import { createClient } from '@supabase/supabase-js';

import { createSupabaseStore } from '../server/supabaseStore';
import { BackendUnavailableError } from '../server/types';

const URL_ = 'https://proj.supabase.co';
const UID = '11111111-1111-4111-8111-111111111111';

type Handler = (req: {
  method: string;
  url: URL;
  body: unknown;
  headers: Headers;
}) => Response | Promise<Response>;

function storeWith(handler: Handler) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const text = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    const body = text ? JSON.parse(text) : undefined;
    calls.push({ method: req.method, path: url.pathname + url.search, body });
    return handler({ method: req.method, url, body, headers: req.headers });
  };
  const client = createClient(URL_, 'sb_secret_test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fakeFetch as typeof fetch },
  });
  return { store: createSupabaseStore(() => client), calls };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims: Record<string, unknown>) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.c2ln`;
const exp = () => Math.floor(Date.now() / 1000) + 3600;

describe('supabase store', () => {
  it('verifyToken: HS256 tokens are checked with the Auth server; claims → user', async () => {
    const { store, calls } = storeWith(({ url, headers }) => {
      expect(url.pathname).toBe('/auth/v1/user');
      expect(headers.get('authorization')).toMatch(/^Bearer ey/);
      return json({ id: UID, email: 'ada@example.com', aud: 'authenticated', role: 'authenticated' });
    });
    const e = exp();
    const v = await store.verifyToken(
      jwt({ sub: UID, email: 'ada@example.com', role: 'authenticated', exp: e }),
    );
    expect(v).toEqual({ user: { id: UID, email: 'ada@example.com' }, expiresAt: e * 1000 });
    expect(calls).toHaveLength(1);
  });

  it('verifyToken: invalid, expired, anonymous or rejected tokens → null; network failure → unavailable', async () => {
    const ok = storeWith(() => json({ id: UID }));
    expect(await ok.store.verifyToken('garbage')).toBeNull();
    expect(await ok.store.verifyToken(jwt({ sub: UID, role: 'authenticated', exp: 1 }))).toBeNull();
    expect(
      await ok.store.verifyToken(jwt({ sub: UID, role: 'authenticated', is_anonymous: true, exp: exp() })),
    ).toBeNull();
    expect(ok.calls).toHaveLength(1); // only the anonymous one reached the server

    const rejected = storeWith(() => json({ code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' }, 403));
    expect(await rejected.store.verifyToken(jwt({ sub: UID, role: 'authenticated', exp: exp() }))).toBeNull();

    const down = storeWith(() => {
      throw new TypeError('fetch failed');
    });
    await expect(
      down.store.verifyToken(jwt({ sub: UID, role: 'authenticated', exp: exp() })),
    ).rejects.toBeInstanceOf(BackendUnavailableError);
  });

  it('getProfile maps snake_case; tokensThisMonth and insertUsage hit the right endpoints', async () => {
    const { store, calls } = storeWith(({ method, url }) => {
      if (url.pathname === '/rest/v1/profiles') {
        return json({
          id: UID,
          email: 'ada@example.com',
          display_name: 'Ada',
          created_at: '2026-11-01T00:00:00+00:00',
          last_seen_at: null,
          is_admin: false,
          ai_enabled: true,
          ai_monthly_token_limit: 5000,
        });
      }
      if (url.pathname === '/rest/v1/rpc/ai_tokens_this_month') return json('4321');
      if (url.pathname === '/rest/v1/ai_usage' && method === 'POST')
        return new Response(null, { status: 201 });
      return json({ message: 'unexpected' }, 500);
    });
    expect(await store.getProfile(UID)).toEqual({
      id: UID,
      email: 'ada@example.com',
      displayName: 'Ada',
      createdAt: '2026-11-01T00:00:00+00:00',
      lastSeenAt: null,
      isAdmin: false,
      aiEnabled: true,
      aiMonthlyTokenLimit: 5000,
    });
    expect(await store.tokensThisMonth(UID)).toBe(4321);
    await store.insertUsage({
      userId: UID,
      endpoint: 'alert-copy',
      provider: 'google',
      model: 'g',
      inputTokens: 1,
      outputTokens: 2,
      totalTokens: 3,
      ok: false,
    });
    expect(calls.find((c) => c.path.startsWith('/rest/v1/rpc/ai_tokens_this_month'))?.body).toEqual({
      p_user: UID,
    });
    expect(calls.find((c) => c.path.startsWith('/rest/v1/ai_usage'))?.body).toEqual({
      user_id: UID,
      endpoint: 'alert-copy',
      provider: 'google',
      model: 'g',
      input_tokens: 1,
      output_tokens: 2,
      total_tokens: 3,
      ok: false,
    });
  });

  it('getProfile provisions a missing profile when the auth user exists, null when not', async () => {
    let inserted = false;
    const { store } = storeWith(({ method, url }) => {
      if (url.pathname === '/rest/v1/profiles' && method === 'GET') {
        // maybeSingle() reads an array and checks its length.
        return inserted
          ? json([
              {
                id: UID,
                email: 'a@x.io',
                display_name: 'A',
                created_at: 'x',
                last_seen_at: null,
                is_admin: false,
                ai_enabled: true,
                ai_monthly_token_limit: null,
              },
            ])
          : json([]);
      }
      if (url.pathname === `/auth/v1/admin/users/${UID}`) {
        return json({ id: UID, email: 'a@x.io', user_metadata: { display_name: 'A' } });
      }
      if (url.pathname === '/rest/v1/profiles' && method === 'POST') {
        inserted = true;
        return new Response(null, { status: 201 });
      }
      return json({ msg: 'User not found' }, 404);
    });
    expect((await store.getProfile(UID))?.displayName).toBe('A');
  });

  it('admin RPCs page through results', async () => {
    const { store, calls } = storeWith(() =>
      json([{ provider: 'google', model: 'g', calls: 1, tokens: '2', failures: 0 }]),
    );
    expect(await store.adminAIByModel()).toHaveLength(1);
    expect(await store.adminDaily(7)).toHaveLength(1);
    expect(calls[1].body).toEqual({ p_days: 7 });
  });

  it('deleteUserPhotos walks folders and removes every file; deleteAuthUser uses the admin API', async () => {
    const tree: Record<string, { name: string; id: string | null }[]> = {
      [UID]: [
        { name: 'p1', id: null },
        { name: 'a.jpg', id: 'f1' },
      ],
      [`${UID}/p1`]: [{ name: 'b.jpg', id: 'f2' }],
    };
    let removed: string[] = [];
    const { store, calls } = storeWith(({ method, url, body }) => {
      if (url.pathname === '/storage/v1/object/list/plant-photos') {
        const prefix = (body as { prefix: string }).prefix.replace(/\/$/, '');
        return json(tree[prefix] ?? []);
      }
      if (method === 'DELETE' && url.pathname === '/storage/v1/object/plant-photos') {
        removed = (body as { prefixes: string[] }).prefixes;
        return json(removed.map((name) => ({ name })));
      }
      // supabase-js 2.x reads the user before deleting it.
      if (method === 'GET' && url.pathname === `/auth/v1/admin/users/${UID}`) return json({ id: UID });
      if (method === 'DELETE' && url.pathname === `/auth/v1/admin/users/${UID}`) return json({});
      return json({ message: `unexpected ${method} ${url.pathname}` }, 500);
    });
    expect(await store.deleteUserPhotos(UID)).toBe(2);
    expect(removed.sort()).toEqual([`${UID}/a.jpg`, `${UID}/p1/b.jpg`]);
    await store.deleteAuthUser(UID);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: `/auth/v1/admin/users/${UID}` });
  });

  it('Postgres errors become BackendUnavailableError', async () => {
    const { store } = storeWith(() => json({ message: 'boom', code: 'XX000' }, 500));
    await expect(store.tokensThisMonth(UID)).rejects.toBeInstanceOf(BackendUnavailableError);
    await expect(store.adminUserStats()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
});
