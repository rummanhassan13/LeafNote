import { DEFAULT_MONTHLY_TOKENS } from '../contract';
import { aiAccessError, getAIAccess, isAdmin, isEnvAdmin } from '../server/access';
import {
  authenticate,
  bearerToken,
  createAuthCache,
  LAST_SEEN_INTERVAL_MS,
  TOKEN_CACHE_MS,
} from '../server/auth';
import { parseAdminEmails, resolveBackendConfig } from '../server/config';
import { createMemoryBackend, createMemoryStore } from '../server/memory';
import { clampDays, toInt } from '../server/server';
import { BackendUnavailableError, type UsageRecord } from '../server/types';
import { normalizeUsage, recordUsage } from '../server/usage';

const withToken = (token?: string) =>
  new Request('http://localhost/api/me', { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('resolveBackendConfig', () => {
  it('is not configured without URL and secret key', () => {
    expect(resolveBackendConfig({})).toMatchObject({
      configured: false,
      requireAccount: false,
      adminEmails: [],
      defaultMonthlyTokens: DEFAULT_MONTHLY_TOKENS,
    });
    expect(resolveBackendConfig({ SUPABASE_URL: 'https://x.supabase.co' }).configured).toBe(false);
    expect(resolveBackendConfig({ SUPABASE_SECRET_KEY: 'sb_secret_x' }).configured).toBe(false);
    expect(resolveBackendConfig({ SUPABASE_URL: 'not a url', SUPABASE_SECRET_KEY: 'k' }).configured).toBe(
      false,
    );
  });

  it('accepts the secret key or the legacy service_role key; account required by default', () => {
    const a = resolveBackendConfig({
      SUPABASE_URL: 'https://x.supabase.co/',
      SUPABASE_SECRET_KEY: ' sb_secret_x ',
    });
    expect(a).toMatchObject({
      configured: true,
      url: 'https://x.supabase.co',
      secretKey: 'sb_secret_x',
      requireAccount: true,
    });
    const b = resolveBackendConfig({
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'eyJ.legacy',
    });
    expect(b).toMatchObject({ configured: true, secretKey: 'eyJ.legacy' });
  });

  it('parses ADMIN_EMAILS, AI_DEFAULT_MONTHLY_TOKENS and AI_REQUIRE_ACCOUNT', () => {
    const c = resolveBackendConfig({
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SECRET_KEY: 'k',
      ADMIN_EMAILS: ' Ada@Example.com, bo@example.com;; nope ',
      AI_DEFAULT_MONTHLY_TOKENS: '50_000',
      AI_REQUIRE_ACCOUNT: 'false',
    });
    expect(c.adminEmails).toEqual(['ada@example.com', 'bo@example.com']);
    expect(c.defaultMonthlyTokens).toBe(50_000);
    expect(c.requireAccount).toBe(false);
    expect(resolveBackendConfig({ AI_DEFAULT_MONTHLY_TOKENS: 'lots' }).defaultMonthlyTokens).toBe(
      DEFAULT_MONTHLY_TOKENS,
    );
    expect(resolveBackendConfig({ AI_DEFAULT_MONTHLY_TOKENS: '0' }).defaultMonthlyTokens).toBe(0);
    expect(parseAdminEmails(undefined)).toEqual([]);
  });
});

describe('authenticate', () => {
  it('parses only Bearer tokens', () => {
    expect(bearerToken(new Headers({ authorization: 'Bearer abc.def' }))).toBe('abc.def');
    expect(bearerToken(new Headers({ authorization: 'bearer   abc' }))).toBe('abc');
    expect(bearerToken(new Headers({ authorization: 'Basic abc' }))).toBeNull();
    expect(bearerToken(new Headers())).toBeNull();
  });

  it('returns null without a token or with an unknown one', async () => {
    const store = createMemoryStore([{ id: 'u1', token: 't1' }]);
    const deps = { store, cache: createAuthCache(), log: () => undefined };
    expect(await authenticate(withToken(), deps)).toEqual({ user: null });
    expect(await authenticate(withToken('nope'), deps)).toEqual({ user: null });
    expect(store.state.calls.verifyToken).toBe(1);
  });

  it('caches verified tokens for ~60 s and bumps last_seen_at at most every 10 min', async () => {
    let now = Date.UTC(2026, 11, 1, 9);
    const store = createMemoryStore([{ id: 'u1', email: 'a@x.io', token: 't1' }], { now: () => now });
    const deps = { store, cache: createAuthCache(), now: () => now };

    expect(await authenticate(withToken('t1'), deps)).toEqual({ user: { id: 'u1', email: 'a@x.io' } });
    await authenticate(withToken('t1'), deps);
    expect(store.state.calls.verifyToken).toBe(1);
    expect(store.state.calls.touchLastSeen).toBe(1);
    expect(store.state.profiles.get('u1')?.lastSeenAt).toBe(new Date(now).toISOString());

    now += TOKEN_CACHE_MS + 1;
    await authenticate(withToken('t1'), deps);
    expect(store.state.calls.verifyToken).toBe(2);
    expect(store.state.calls.touchLastSeen).toBe(1);

    now += LAST_SEEN_INTERVAL_MS;
    await authenticate(withToken('t1'), deps);
    expect(store.state.calls.touchLastSeen).toBe(2);
  });

  it('never caches past the token expiry', async () => {
    let now = 1_000_000;
    const store = createMemoryStore([{ id: 'u1', token: 't1' }], { now: () => now });
    store.state.tokens.set('t1', { user: { id: 'u1', email: null }, expiresAt: now + 5_000 });
    const deps = { store, cache: createAuthCache(), now: () => now };
    expect((await authenticate(withToken('t1'), deps)).user?.id).toBe('u1');
    now += 5_000;
    expect(await authenticate(withToken('t1'), deps)).toEqual({ user: null });
  });

  it('propagates BackendUnavailableError and survives a failing last_seen update', async () => {
    const store = createMemoryStore([{ id: 'u1', token: 't1' }]);
    const log = jest.fn();
    store.touchLastSeen = async () => {
      throw new Error('db down');
    };
    expect((await authenticate(withToken('t1'), { store, cache: createAuthCache(), log })).user?.id).toBe(
      'u1',
    );
    expect(log).toHaveBeenCalled();
    store.state.down = true;
    await expect(authenticate(withToken('t1'), { store, cache: createAuthCache() })).rejects.toBeInstanceOf(
      BackendUnavailableError,
    );
  });
});

describe('access rules', () => {
  const config = { adminEmails: ['boss@example.com'], defaultMonthlyTokens: 1_000 };

  it('admin = confirmed ADMIN_EMAILS email (case-insensitive) or profiles.is_admin', () => {
    expect(isAdmin({ email: 'Boss@Example.com', emailConfirmed: true }, null, config)).toBe(true);
    // Unconfirmed (or unchecked) owner address: someone may have signed up with it first.
    expect(isAdmin({ email: 'boss@example.com', emailConfirmed: false }, null, config)).toBe(false);
    expect(isAdmin({ email: 'boss@example.com' }, null, config)).toBe(false);
    expect(isAdmin({ email: 'a@x.io' }, { isAdmin: true, email: 'a@x.io' }, config)).toBe(true);
    expect(isAdmin({ email: 'a@x.io' }, { isAdmin: false, email: 'a@x.io' }, config)).toBe(false);
    // The profile's stored email is not trusted for env-admin rights.
    expect(isAdmin({ email: null }, { isAdmin: false, email: 'boss@example.com' }, config)).toBe(false);
    expect(isEnvAdmin(null, config)).toBe(false);
  });

  it('getAIAccess: profile limit, else the default; null without a profile', async () => {
    const store = createMemoryStore([
      { id: 'u1', aiMonthlyTokenLimit: 50 },
      { id: 'u2', aiEnabled: false },
    ]);
    store.state.usage.push({
      userId: 'u1',
      endpoint: 'chat',
      provider: 'google',
      model: 'g',
      inputTokens: 10,
      outputTokens: 20,
      totalTokens: 30,
      ok: true,
      createdAt: new Date().toISOString(),
    });
    expect(await getAIAccess('u1', { store, config })).toEqual({
      enabled: true,
      tokensThisMonth: 30,
      monthlyLimit: 50,
    });
    expect(await getAIAccess('u2', { store, config })).toEqual({
      enabled: false,
      tokensThisMonth: 0,
      monthlyLimit: 1_000,
    });
    expect(await getAIAccess('ghost', { store, config })).toBeNull();
  });

  it('aiAccessError: disabled → ai_disabled; at/over the limit (or limit 0) → quota_exceeded', () => {
    expect(aiAccessError({ enabled: true, tokensThisMonth: 10, monthlyLimit: 11 })).toBeNull();
    expect(aiAccessError({ enabled: true, tokensThisMonth: 11, monthlyLimit: 11 })).toBe('quota_exceeded');
    expect(aiAccessError({ enabled: true, tokensThisMonth: 0, monthlyLimit: 0 })).toBe('quota_exceeded');
    expect(aiAccessError({ enabled: false, tokensThisMonth: 0, monthlyLimit: 99 })).toBe('ai_disabled');
  });
});

describe('usage recording', () => {
  const row: UsageRecord = {
    userId: 'u1',
    endpoint: 'brief',
    provider: 'google',
    model: 'g',
    inputTokens: 12.4,
    outputTokens: -3,
    totalTokens: 0,
    ok: true,
  };

  it('normalizes counts (ints, non-negative, total from parts when missing)', () => {
    expect(normalizeUsage(row)).toMatchObject({ inputTokens: 12, outputTokens: 0, totalTokens: 12 });
  });

  it('never throws when the insert fails', async () => {
    const log = jest.fn();
    const store = createMemoryStore();
    store.state.down = true;
    await expect(recordUsage(row, { store, log })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith('[backend] recording AI usage failed', expect.any(String));
  });

  it('BackendServer.recordUsage inserts a row', async () => {
    const backend = createMemoryBackend();
    await backend.recordUsage(row);
    expect(backend.memory.state.usage).toHaveLength(1);
  });
});

describe('helpers', () => {
  it('toInt handles bigint strings', () => {
    expect(toInt('12345678901')).toBe(12345678901);
    expect(toInt(7)).toBe(7);
    expect(toInt(null)).toBe(0);
    expect(toInt('x')).toBe(0);
  });

  it('clampDays', () => {
    expect(clampDays(null)).toBe(30);
    expect(clampDays('7')).toBe(7);
    expect(clampDays('0')).toBe(1);
    expect(clampDays('9999')).toBe(365);
    expect(clampDays('abc')).toBe(30);
  });
});
