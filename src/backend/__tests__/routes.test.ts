import {
  AdminStatsSchema,
  AdminUserSchema,
  ApiErrorCodeSchema,
  DeleteAccountResponseSchema,
  MeResponseSchema,
} from '../contract';
import { createMemoryBackend, type MemoryUserSeed } from '../server/memory';
import {
  handleAdminStats,
  handleAdminUserPatch,
  handleDeleteAccount,
  handleMe,
  type RouteDeps,
} from '../server/routes';

const ADA = '11111111-1111-4111-8111-111111111111';
const BO = '22222222-2222-4222-8222-222222222222';
const CY = '33333333-3333-4333-8333-333333333333';
const NOW = Date.UTC(2026, 11, 10, 12);

const SEED: MemoryUserSeed[] = [
  { id: ADA, email: 'ada@example.com', token: 'ada', displayName: 'Ada', isAdmin: true, plants: 3 },
  { id: BO, email: 'bo@example.com', token: 'bo', aiMonthlyTokenLimit: 500, plants: 1 },
  {
    id: CY,
    email: 'Boss@Example.com',
    token: 'cy',
    createdAt: new Date(NOW - 30 * 86_400_000).toISOString(),
  },
];

function setup(config: Parameters<typeof createMemoryBackend>[0] = {}) {
  const backend = createMemoryBackend(
    { adminEmails: ['boss@example.com'], defaultMonthlyTokens: 1_000, ...config },
    SEED,
    { now: () => NOW, log: () => undefined },
  );
  const deps: RouteDeps = {
    backend,
    aiConfig: () => ({ provider: 'google', model: 'gemini-test', mock: false }),
    log: () => undefined,
  };
  return { backend, deps, state: backend.memory.state };
}

const req = (path: string, token?: string, init: RequestInit = {}) =>
  new Request(`http://localhost/api/${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });

async function expectError(res: Response, status: number, code?: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get('cache-control')).toBe('no-store');
  const body = await res.json();
  expect(typeof body.error).toBe('string');
  if (code) {
    expect(ApiErrorCodeSchema.parse(body.code)).toBe(code);
  }
  return body;
}

const NOT_CONFIGURED: RouteDeps = {
  backend: null,
  aiConfig: () => ({ provider: 'mock', model: 'mock', mock: true }),
};

describe('ADMIN_EMAILS requires a confirmed email', () => {
  it('an unconfirmed owner address is not an admin; once confirmed it is', async () => {
    const { deps, state } = setup();
    state.confirmed.set(CY, false); // CY signs in as Boss@Example.com (listed in ADMIN_EMAILS)
    await expectError(await handleAdminStats(req('admin/stats', 'cy'), deps), 403, 'forbidden');
    const me = await (await handleMe(req('me', 'cy'), deps)).json();
    expect(me.isAdmin).toBe(false);

    const fresh = setup(); // new server instance: no cached token verification
    expect((await handleAdminStats(req('admin/stats', 'cy'), fresh.deps)).status).toBe(200);
  });
});

describe('GET /api/me', () => {
  it('503 not_configured without a backend', async () => {
    await expectError(await handleMe(req('me', 'ada'), NOT_CONFIGURED), 503, 'not_configured');
  });

  it('401 auth_required without or with a bad token', async () => {
    const { deps } = setup();
    await expectError(await handleMe(req('me'), deps), 401, 'auth_required');
    await expectError(await handleMe(req('me', 'forged'), deps), 401, 'auth_required');
  });

  it('503 when Supabase is unreachable (not a crash)', async () => {
    const { deps, state } = setup();
    state.down = true;
    await expectError(await handleMe(req('me', 'ada'), deps), 503, 'not_configured');
  });

  it('returns the profile, admin flag and AI allowance', async () => {
    const { deps, state } = setup();
    state.usage.push({
      userId: BO,
      endpoint: 'chat',
      provider: 'google',
      model: 'g',
      inputTokens: 100,
      outputTokens: 20,
      totalTokens: 120,
      ok: true,
      createdAt: new Date(NOW - 3_600_000).toISOString(),
    });
    const res = await handleMe(req('me', 'bo'), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(MeResponseSchema.parse(await res.json())).toEqual({
      userId: BO,
      email: 'bo@example.com',
      displayName: null,
      isAdmin: false,
      ai: { enabled: true, tokensThisMonth: 120, monthlyLimit: 500 },
    });
    const ada = MeResponseSchema.parse(await (await handleMe(req('me', 'ada'), deps)).json());
    expect(ada).toMatchObject({ isAdmin: true, displayName: 'Ada', ai: { monthlyLimit: 1_000 } });
    const cy = MeResponseSchema.parse(await (await handleMe(req('me', 'cy'), deps)).json());
    expect(cy.isAdmin).toBe(true); // via ADMIN_EMAILS
  });
});

describe('GET /api/admin/stats', () => {
  it('401 / 403 / 503 for the wrong callers', async () => {
    const { deps } = setup();
    await expectError(await handleAdminStats(req('admin/stats'), deps), 401, 'auth_required');
    await expectError(await handleAdminStats(req('admin/stats', 'bo'), deps), 403, 'forbidden');
    await expectError(
      await handleAdminStats(req('admin/stats', 'ada'), NOT_CONFIGURED),
      503,
      'not_configured',
    );
  });

  it('returns schema-valid stats with totals, zero-filled days and camelCase users', async () => {
    const { deps, state } = setup();
    const usage = (userId: string | null, totalTokens: number, ok = true, model = 'gemini-test') =>
      state.usage.push({
        userId,
        endpoint: 'chat',
        provider: 'google',
        model,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens,
        ok,
        createdAt: new Date(NOW - 86_400_000).toISOString(),
      });
    usage(ADA, 100);
    usage(BO, 50, false);
    usage(null, 7, true, 'other');
    state.careEvents.set(BO, [new Date(NOW - 2 * 86_400_000).toISOString()]);
    state.profiles.get(BO)!.lastSeenAt = new Date(NOW - 86_400_000).toISOString();

    const res = await handleAdminStats(req('admin/stats?days=10', 'cy'), deps);
    expect(res.status).toBe(200);
    const stats = AdminStatsSchema.parse(await res.json());
    expect(stats.totals).toEqual({
      users: 3,
      newUsers7d: 2,
      activeUsers7d: 2, // Bo (seen yesterday) + Cy (this request)
      plants: 4,
      aiCallsMonth: 3,
      tokensMonth: 157,
    });
    expect(stats.ai).toEqual({
      provider: 'google',
      model: 'gemini-test',
      mock: false,
      defaultMonthlyTokens: 1_000,
    });
    expect(stats.daily).toHaveLength(10);
    expect(stats.daily[9].day).toBe('2026-12-10');
    expect(stats.daily[8]).toMatchObject({ day: '2026-12-09', aiCalls: 3, tokens: 157 });
    expect(stats.daily[0]).toMatchObject({ signups: 0, aiCalls: 0, tokens: 0, activeUsers: 0 });
    expect(stats.byModel[0]).toEqual({
      provider: 'google',
      model: 'gemini-test',
      calls: 2,
      tokens: 150,
      failures: 1,
    });
    const bo = stats.users.find((u) => u.id === BO)!;
    expect(bo).toMatchObject({
      careEvents: 1,
      tokensMonth: 50,
      tokensTotal: 50,
      aiCallsMonth: 1,
      aiMonthlyTokenLimit: 500,
    });
    expect(stats.users.find((u) => u.id === CY)?.isAdmin).toBe(true);
  });

  it('clamps days and defaults to 30', async () => {
    const { deps } = setup();
    const a = AdminStatsSchema.parse(await (await handleAdminStats(req('admin/stats', 'ada'), deps)).json());
    expect(a.daily).toHaveLength(30);
    const b = AdminStatsSchema.parse(
      await (await handleAdminStats(req('admin/stats?days=0', 'ada'), deps)).json(),
    );
    expect(b.daily).toHaveLength(1);
  });
});

describe('PATCH /api/admin/users/<id>', () => {
  const patch = (id: string | undefined, body: unknown, token = 'ada') =>
    handleAdminUserPatch(
      req(`admin/users/${id}`, token, { method: 'PATCH', body: JSON.stringify(body) }),
      id,
      setupDeps,
    );
  let setupDeps: RouteDeps;
  let state: ReturnType<typeof setup>['state'];
  beforeEach(() => {
    const s = setup();
    setupDeps = s.deps;
    state = s.state;
  });

  it('403 for non-admins, 401 signed out', async () => {
    await expectError(await patch(BO, { aiEnabled: false }, 'bo'), 403, 'forbidden');
    await expectError(await patch(BO, { aiEnabled: false }, ''), 401, 'auth_required');
  });

  it('400 on invalid bodies, 404 on unknown ids', async () => {
    await expectError(await patch(BO, {}), 400);
    await expectError(await patch(BO, { aiEnabled: 'yes' }), 400);
    await expectError(await patch(BO, { displayName: 'x' }), 400);
    await expectError(await patch(BO, { aiMonthlyTokenLimit: -1 }), 400);
    await expectError(await patch('not-a-uuid', { aiEnabled: false }), 404);
    await expectError(await patch('44444444-4444-4444-8444-444444444444', { aiEnabled: false }), 404);
  });

  it('updates AI flags and limits and returns the AdminUser', async () => {
    const res = await patch(BO, { aiEnabled: false, aiMonthlyTokenLimit: 0 });
    expect(res.status).toBe(200);
    const user = AdminUserSchema.parse(await res.json());
    expect(user).toMatchObject({ id: BO, aiEnabled: false, aiMonthlyTokenLimit: 0 });
    expect(state.profiles.get(BO)).toMatchObject({ aiEnabled: false, aiMonthlyTokenLimit: 0 });
    const reset = AdminUserSchema.parse(await (await patch(BO, { aiMonthlyTokenLimit: null })).json());
    expect(reset.aiMonthlyTokenLimit).toBeNull();
  });

  it('grants admin; forbids self-demotion and demoting an ADMIN_EMAILS admin', async () => {
    expect(AdminUserSchema.parse(await (await patch(BO, { isAdmin: true })).json()).isAdmin).toBe(true);
    await expectError(await patch(ADA, { isAdmin: false }), 403, 'forbidden');
    expect(state.profiles.get(ADA)?.isAdmin).toBe(true);
    await expectError(await patch(CY, { isAdmin: false }), 403, 'forbidden');
    // Another admin can demote Ada; admins may change their own AI settings.
    expect(AdminUserSchema.parse(await (await patch(ADA, { isAdmin: false }, 'bo')).json()).isAdmin).toBe(
      false,
    );
    expect((await patch(BO, { aiEnabled: false }, 'bo')).status).toBe(200);
  });
});

describe('DELETE /api/account', () => {
  it('401 signed out; 503 not configured', async () => {
    const { deps } = setup();
    await expectError(
      await handleDeleteAccount(req('account', undefined, { method: 'DELETE' }), deps),
      401,
      'auth_required',
    );
    await expectError(
      await handleDeleteAccount(req('account', 'bo', { method: 'DELETE' }), NOT_CONFIGURED),
      503,
      'not_configured',
    );
  });

  it("deletes the caller's photos, then the account; the token stops working", async () => {
    const { deps, state } = setup();
    state.photos.add(`${BO}/p1/a.jpg`).add(`${BO}/b.jpg`).add(`${ADA}/c.jpg`);
    const res = await handleDeleteAccount(req('account', 'bo', { method: 'DELETE' }), deps);
    expect(res.status).toBe(200);
    expect(DeleteAccountResponseSchema.parse(await res.json())).toEqual({ deleted: true });
    expect([...state.photos]).toEqual([`${ADA}/c.jpg`]);
    expect(state.profiles.has(BO)).toBe(false);
    await expectError(await handleMe(req('me', 'bo'), deps), 401, 'auth_required');
  });

  it('fails cleanly and deletes nothing when storage fails', async () => {
    const { deps, state, backend } = setup();
    backend.memory.deleteUserPhotos = async () => {
      throw new Error('storage down');
    };
    const res = await handleDeleteAccount(req('account', 'bo', { method: 'DELETE' }), deps);
    expect(res.status).toBe(500);
    expect(state.profiles.has(BO)).toBe(true);
  });
});
