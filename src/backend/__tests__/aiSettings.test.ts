/** Dashboard AI settings: AES-GCM key storage, key validation, the stored shape and the admin view. */
import {
  buildAISettingsView,
  createAISettingsService,
  decryptSecret,
  deriveSettingsKey,
  encryptSecret,
  fromBase64,
  loadDashboardAI,
  parseStoredAISettings,
  sanitizeProviderError,
  settingsKeyMaterial,
  testConfigFor,
  toBase64,
  validateApiKey,
} from '../server/aiSettings';
import { createMemoryBackend, createMemoryStore } from '../server/memory';

const ANTHROPIC_KEY = 'sk-ant-api03-SECRETsecretSECRET1234';
const ADMIN = { id: '11111111-1111-4111-8111-111111111111' };

function flip(b64: string, index = 0): string {
  const bytes = fromBase64(b64);
  bytes[index] ^= 0x01;
  return toBase64(bytes);
}

describe('AES-256-GCM key storage', () => {
  it('round-trips, with a fresh IV each time', async () => {
    const key = await deriveSettingsKey('sb_secret_one');
    const a = await encryptSecret(key, ANTHROPIC_KEY, 'anthropic');
    const b = await encryptSecret(key, ANTHROPIC_KEY, 'anthropic');
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.ciphertext).not.toContain('SECRET');
    expect(fromBase64(a.iv)).toHaveLength(12);
    expect(await decryptSecret(key, a, 'anthropic')).toBe(ANTHROPIC_KEY);
    expect(await decryptSecret(key, b, 'anthropic')).toBe(ANTHROPIC_KEY);
  });

  it('detects tampering with the ciphertext or the IV', async () => {
    const key = await deriveSettingsKey('sb_secret_one');
    const sealed = await encryptSecret(key, ANTHROPIC_KEY, 'anthropic');
    await expect(
      decryptSecret(key, { ...sealed, ciphertext: flip(sealed.ciphertext, 3) }, 'anthropic'),
    ).rejects.toThrow();
    await expect(decryptSecret(key, { ...sealed, iv: flip(sealed.iv) }, 'anthropic')).rejects.toThrow();
  });

  it('binds a ciphertext to its provider', async () => {
    const key = await deriveSettingsKey('sb_secret_one');
    const sealed = await encryptSecret(key, ANTHROPIC_KEY, 'anthropic');
    await expect(decryptSecret(key, sealed, 'openai')).rejects.toThrow();
  });

  it('fails with a different encryption key (rotation)', async () => {
    const sealed = await encryptSecret(await deriveSettingsKey('old'), ANTHROPIC_KEY, 'anthropic');
    await expect(decryptSecret(await deriveSettingsKey('new'), sealed, 'anthropic')).rejects.toThrow();
  });

  it('material: SETTINGS_ENCRYPTION_KEY when set, else the Supabase secret key', () => {
    expect(settingsKeyMaterial({}, { secretKey: 'sb_secret_x' })).toBe('sb_secret_x');
    expect(
      settingsKeyMaterial({ SETTINGS_ENCRYPTION_KEY: '  own-key  ' }, { secretKey: 'sb_secret_x' }),
    ).toBe('own-key');
    expect(() => settingsKeyMaterial({}, { secretKey: '' })).toThrow();
  });
});

describe('validateApiKey', () => {
  it('trims and accepts plausible keys', () => {
    expect(validateApiKey('anthropic', `  ${ANTHROPIC_KEY}\n`)).toEqual({ ok: true, value: ANTHROPIC_KEY });
    expect(validateApiKey('openrouter', 'sk-or-v1-abcdef123456')).toMatchObject({ ok: true });
    expect(validateApiKey('openai', 'sk-proj-abcdef123456')).toEqual({
      ok: true,
      value: 'sk-proj-abcdef123456',
    });
    expect(validateApiKey('google', 'AIzaSyAbcdef123456')).toMatchObject({ ok: true });
  });

  it('blocks empty, too long, too short and keys with spaces', () => {
    expect(validateApiKey('anthropic', '   ')).toMatchObject({ ok: false });
    expect(validateApiKey('anthropic', `sk-ant-${'x'.repeat(500)}`)).toMatchObject({ ok: false });
    expect(validateApiKey('openai', 'sk-1')).toMatchObject({ ok: false });
    expect(validateApiKey('openai', 'sk-abc def12345')).toMatchObject({ ok: false });
    expect(validateApiKey('openai', 'sk-abc\u0007def12345')).toMatchObject({ ok: false });
  });

  it('warns (never blocks) on a prefix that belongs elsewhere', () => {
    const wrong = validateApiKey('openai', ANTHROPIC_KEY);
    expect(wrong).toMatchObject({ ok: true, value: ANTHROPIC_KEY });
    expect(wrong.ok && wrong.warning).toMatch(/looks like an Anthropic key/);
    const or = validateApiKey('anthropic', 'sk-or-v1-abcdef123456');
    expect(or.ok && or.warning).toMatch(/OpenRouter/);
    const unknown = validateApiKey('anthropic', 'abcdefghijkl');
    expect(unknown.ok && unknown.warning).toMatch(/sk-ant-/);
    const google = validateApiKey('google', 'ya29.abcdefghijk');
    expect(google.ok && google.warning).toMatch(/AIza/);
  });
});

describe('parseStoredAISettings', () => {
  it('drops malformed fields instead of failing', () => {
    expect(parseStoredAISettings(null)).toEqual({ provider: null, model: null, keys: {} });
    expect(
      parseStoredAISettings({
        provider: 'skynet',
        model: 42,
        keys: {
          anthropic: { ciphertext: 'x' },
          mock: { ciphertext: 'a', iv: 'b', last4: 'c', updatedAt: 'd' },
        },
      }),
    ).toEqual({ provider: null, model: null, keys: {} });
    expect(parseStoredAISettings({ provider: 'openai', model: ' gpt-5.4-mini ' })).toMatchObject({
      provider: 'openai',
      model: 'gpt-5.4-mini',
    });
  });
});

describe('createAISettingsService', () => {
  function setup(material = 'sb_secret_test') {
    const store = createMemoryStore();
    let t = Date.UTC(2026, 11, 1, 9);
    const service = createAISettingsService({ store, material, now: () => t });
    return { store, service, tick: () => (t += 60_000) };
  }

  it('stores only ciphertext + last 4, and reads the key back decrypted', async () => {
    const { store, service } = setup();
    const res = await service.write({ provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }, ADMIN);
    expect(res).toMatchObject({ ok: true, warnings: [] });
    const row = store.state.appSettings.get('ai')!;
    expect(row.updatedBy).toBe(ADMIN.id);
    expect(JSON.stringify(row.value)).not.toContain(ANTHROPIC_KEY);
    expect(JSON.stringify(row.value)).not.toContain('SECRETsecret');
    expect(row.value).toMatchObject({
      provider: 'anthropic',
      model: null,
      keys: { anthropic: { last4: '1234', updatedAt: '2026-12-01T09:00:00.000Z' } },
    });
    const read = await service.read();
    expect(read.dashboard).toEqual({
      provider: 'anthropic',
      model: null,
      keys: { anthropic: ANTHROPIC_KEY },
      unreadableKeys: [],
    });
  });

  it('null clears a value; switching provider resets the model unless one is given', async () => {
    const { service } = setup();
    await service.write(
      { provider: 'openai', model: 'gpt-6-luna', keys: { openai: 'sk-proj-abcdef123456' } },
      ADMIN,
    );
    let read = (await service.read()).stored;
    expect(read).toMatchObject({ provider: 'openai', model: 'gpt-6-luna' });
    await service.write({ provider: 'google' }, ADMIN);
    read = (await service.read()).stored;
    expect(read).toMatchObject({ provider: 'google', model: null });
    await service.write({ provider: 'openai', model: 'gpt-5.4-nano' }, ADMIN);
    expect((await service.read()).stored).toMatchObject({ provider: 'openai', model: 'gpt-5.4-nano' });
    await service.write({ provider: null, model: null, keys: { openai: null } }, ADMIN);
    expect((await service.read()).stored).toEqual({ provider: null, model: null, keys: {} });
  });

  it('validates every key before writing anything', async () => {
    const { store, service } = setup();
    const res = await service.write(
      { provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY, openai: 'bad key with spaces' } },
      ADMIN,
    );
    expect(res).toMatchObject({ ok: false });
    expect(store.state.appSettings.size).toBe(0);
  });

  it('returns prefix warnings', async () => {
    const { service } = setup();
    const res = await service.write({ keys: { openai: ANTHROPIC_KEY } }, ADMIN);
    expect(res.ok && res.warnings).toEqual([expect.stringMatching(/Anthropic key, not OpenAI/)]);
  });

  it('fails closed after the encryption key changes: the key reads as unreadable, not as garbage', async () => {
    const { store, service } = setup('old-material');
    await service.write({ provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }, ADMIN);
    const rotated = createAISettingsService({ store, material: 'new-material' });
    const read = await rotated.read();
    expect(read.dashboard).toEqual({
      provider: 'anthropic',
      model: null,
      keys: {},
      unreadableKeys: ['anthropic'],
    });
    // Re-entering it under the new material works again.
    await rotated.write({ keys: { anthropic: ANTHROPIC_KEY } }, ADMIN);
    expect((await rotated.read()).dashboard.keys.anthropic).toBe(ANTHROPIC_KEY);
  });

  it('a tampered stored ciphertext is unreadable', async () => {
    const { store, service } = setup();
    await service.write({ keys: { anthropic: ANTHROPIC_KEY } }, ADMIN);
    const row = store.state.appSettings.get('ai')!;
    const value = row.value as { keys: { anthropic: { ciphertext: string } } };
    value.keys.anthropic.ciphertext = flip(value.keys.anthropic.ciphertext, 5);
    expect((await service.read()).dashboard.unreadableKeys).toEqual(['anthropic']);
  });
});

describe('loadDashboardAI', () => {
  it('null without a backend or before 0002 is applied; throws on other DB errors', async () => {
    expect(await loadDashboardAI(null, {})).toBeNull();
    const backend = createMemoryBackend();
    expect(await loadDashboardAI(backend, {})).toEqual({
      provider: null,
      model: null,
      keys: {},
      unreadableKeys: [],
    });
    backend.memory.state.settingsTableMissing = true;
    expect(await loadDashboardAI(backend, {})).toBeNull();
    backend.memory.state.settingsTableMissing = false;
    backend.memory.state.down = true;
    await expect(loadDashboardAI(backend, {})).rejects.toThrow();
  });
});

describe('buildAISettingsView', () => {
  it('reports key sources and last 4 without key material', async () => {
    const store = createMemoryStore();
    const service = createAISettingsService({ store, material: 'm' });
    await service.write({ provider: 'anthropic', keys: { anthropic: ANTHROPIC_KEY } }, ADMIN);
    const env = { AI_PROVIDER: 'google', GOOGLE_GENERATIVE_AI_API_KEY: 'AIzaEnvKeyValue9876' };
    const view = buildAISettingsView({ env, read: await service.read(), canEdit: true });
    const json = JSON.stringify(view);
    expect(json).not.toContain(ANTHROPIC_KEY);
    expect(json).not.toContain('AIzaEnvKeyValue9876');
    expect(json).not.toContain('ciphertext');
    expect(view.effective).toMatchObject({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      mock: false,
      source: 'dashboard',
      keySource: 'dashboard',
    });
    expect(view.env).toEqual({ provider: 'google', model: null });
    const byId = Object.fromEntries(view.providers.map((p) => [p.id, p.key]));
    expect(byId.anthropic).toMatchObject({ source: 'dashboard', last4: '1234', unreadable: false });
    expect(byId.google).toMatchObject({ source: 'env', last4: '9876' });
    expect(byId.openai).toMatchObject({ source: null, last4: null });
    expect(view.providers.map((p) => p.id)).toEqual(['anthropic', 'google', 'openai', 'openrouter', 'mock']);
  });

  it('a missing table is read-only with a notice', () => {
    const view = buildAISettingsView({ env: {}, read: null, canEdit: true, notice: 'run 0002' });
    expect(view).toMatchObject({ canEdit: false, notice: 'run 0002', saved: { provider: null } });
  });
});

describe('sanitizeProviderError', () => {
  it('removes the key and key-shaped strings, keeps the status and adds a hint', () => {
    const err = Object.assign(new Error(`Invalid x-api-key ${ANTHROPIC_KEY} for request`), {
      statusCode: 401,
    });
    const msg = sanitizeProviderError(err, [ANTHROPIC_KEY]);
    expect(msg).not.toContain('SECRET');
    expect(msg).toMatch(/^HTTP 401: Invalid x-api-key \[redacted\] for request\. Check the API key\.$/);
    expect(sanitizeProviderError(new Error('bad key sk-proj-abcdefghijklmnop'))).toBe('bad key [redacted]');
    expect(sanitizeProviderError(new Error(`token ${'a'.repeat(40)}`))).toBe('token [redacted]');
    expect(
      sanitizeProviderError(new Error('x'.repeat(31) + ' ' + 'y'.repeat(400))).length,
    ).toBeLessThanOrEqual(300);
  });
});

describe('testConfigFor', () => {
  const env = {
    AI_PROVIDER: 'google',
    AI_MODEL: 'gemini-3.8-flash',
    GOOGLE_GENERATIVE_AI_API_KEY: 'AIzaEnv',
  };
  it('defaults to the effective config; a provider override uses its default model', () => {
    expect(testConfigFor(env, null, {})).toMatchObject({ provider: 'google', model: 'gemini-3.8-flash' });
    const dash = { provider: null, model: null, keys: { openai: 'sk-proj-x' } };
    expect(testConfigFor(env, dash, { provider: 'openai' })).toMatchObject({
      provider: 'openai',
      model: 'gpt-5.4-mini',
      apiKey: 'sk-proj-x',
    });
    expect(testConfigFor(env, dash, { model: 'gemini-3.5-flash-lite' })).toMatchObject({
      provider: 'google',
      model: 'gemini-3.5-flash-lite',
    });
    expect(testConfigFor(env, dash, { provider: 'anthropic' })).toMatchObject({
      mock: true,
      chosen: 'anthropic',
    });
  });
});
