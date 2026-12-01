/**
 * Dashboard-managed AI settings (`app_settings` row `'ai'`): provider, model and per-provider API keys.
 *
 * Keys are encrypted with AES-256-GCM (Web Crypto, so the same code runs on Vercel's Node runtime and in
 * Jest). The 256-bit key is SHA-256("leafnote-settings:" + material), where material is
 * SETTINGS_ENCRYPTION_KEY when set, else the Supabase secret key: no extra setup. Each ciphertext is bound
 * to its provider id (AES-GCM additional data), so a ciphertext copied to another provider fails too.
 * Rotating the material makes saved keys unreadable: reads fail closed (that key is ignored and the env
 * key, if any, applies) until the key is pasted again. Plaintext keys never leave server memory: the
 * admin API returns the last 4 characters only, and nothing here logs a key.
 */
import { z } from 'zod';

import {
  DEFAULT_MODELS,
  KEY_ENV,
  PROVIDER_LABELS,
  SUGGESTED_MODELS,
  type RealProvider,
} from '@/ai/server/config';
import {
  combineAIConfig,
  envProviderOf,
  type DashboardAI,
  type EffectiveAIConfig,
} from '@/ai/server/effectiveConfig';

import {
  AI_SETTINGS_KEY,
  AIProviderIdSchema,
  KEYED_PROVIDERS,
  SERVER_ENV,
  type AIProviderId,
  type AISettings,
  type AISettingsPut,
  type KeyedProvider,
} from '../contract';
import type { BackendConfig } from './config';
import type { AppSettingRecord, AuthUser, BackendServer, BackendStore } from './types';
import { SettingsTableMissingError } from './types';

type Env = Record<string, string | undefined>;

/* -------------------------------------------------------------------------- */
/* Stored shape                                                                */
/* -------------------------------------------------------------------------- */

export const StoredKeySchema = z.object({
  /** base64 AES-GCM output (ciphertext + 16-byte tag). */
  ciphertext: z.string().min(1),
  /** base64 96-bit nonce, fresh per encryption. */
  iv: z.string().min(1),
  last4: z.string(),
  updatedAt: z.string(),
});
export type StoredKey = z.infer<typeof StoredKeySchema>;

export interface StoredAISettings {
  provider: AIProviderId | null;
  model: string | null;
  keys: Partial<Record<KeyedProvider, StoredKey>>;
}

export const EMPTY_STORED: StoredAISettings = { provider: null, model: null, keys: {} };

/** Lenient parse of the jsonb value: unknown or malformed fields are dropped, never fatal. */
export function parseStoredAISettings(value: unknown): StoredAISettings {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const provider = AIProviderIdSchema.safeParse(obj.provider);
  const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim() : null;
  const rawKeys = (obj.keys && typeof obj.keys === 'object' ? obj.keys : {}) as Record<string, unknown>;
  const keys: StoredAISettings['keys'] = {};
  for (const id of KEYED_PROVIDERS) {
    const k = StoredKeySchema.safeParse(rawKeys[id]);
    if (k.success) keys[id] = k.data;
  }
  return { provider: provider.success ? provider.data : null, model, keys };
}

/* -------------------------------------------------------------------------- */
/* Crypto (AES-256-GCM via Web Crypto)                                         */
/* -------------------------------------------------------------------------- */

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Web Crypto (crypto.subtle) is not available in this runtime.');
  return s;
}

const utf8 = (s: string) => new TextEncoder().encode(s);

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** SETTINGS_ENCRYPTION_KEY when set, else the Supabase secret key (both server-only). */
export function settingsKeyMaterial(env: Env, config: Pick<BackendConfig, 'secretKey'>): string {
  const material = env[SERVER_ENV.settingsEncryptionKey]?.trim() || config.secretKey;
  if (!material) throw new Error('No key material for settings encryption (Supabase is not configured).');
  return material;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

/** AES-256-GCM key = SHA-256("leafnote-settings:" + material). Non-extractable; cached per material. */
export function deriveSettingsKey(material: string): Promise<CryptoKey> {
  const cached = keyCache.get(material);
  if (cached) return cached;
  const key = (async () => {
    const digest = await subtle().digest('SHA-256', utf8(`leafnote-settings:${material}`));
    return subtle().importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  })();
  keyCache.set(material, key);
  // Never cache a failure.
  key.catch(() => keyCache.delete(material));
  return key;
}

const aad = (provider: string) => utf8(`leafnote:ai-key:${provider}`);

export async function encryptSecret(
  key: CryptoKey,
  plaintext: string,
  provider: string,
): Promise<{ ciphertext: string; iv: string }> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(provider) },
    key,
    utf8(plaintext),
  );
  return { ciphertext: toBase64(new Uint8Array(ct)), iv: toBase64(iv) };
}

/** Throws on a wrong key, a tampered ciphertext/iv, or a ciphertext saved for another provider. */
export async function decryptSecret(
  key: CryptoKey,
  stored: Pick<StoredKey, 'ciphertext' | 'iv'>,
  provider: string,
): Promise<string> {
  const pt = await subtle().decrypt(
    { name: 'AES-GCM', iv: fromBase64(stored.iv), additionalData: aad(provider) },
    key,
    fromBase64(stored.ciphertext),
  );
  return new TextDecoder().decode(pt);
}

/** Decrypt every saved key; unreadable ones are reported, never thrown (fail closed per key). */
export async function decryptStored(stored: StoredAISettings, key: CryptoKey | null): Promise<DashboardAI> {
  const keys: DashboardAI['keys'] = {};
  const unreadableKeys: RealProvider[] = [];
  for (const id of KEYED_PROVIDERS) {
    const s = stored.keys[id];
    if (!s) continue;
    if (!key) {
      unreadableKeys.push(id);
      continue;
    }
    try {
      keys[id] = await decryptSecret(key, s, id);
    } catch {
      unreadableKeys.push(id);
    }
  }
  return { provider: stored.provider, model: stored.model, keys, unreadableKeys };
}

/* -------------------------------------------------------------------------- */
/* Key validation (loose)                                                      */
/* -------------------------------------------------------------------------- */

export const MAX_KEY_LENGTH = 500;

const PREFIXES: Record<KeyedProvider, { prefix: string; hint: string }> = {
  anthropic: { prefix: 'sk-ant-', hint: 'Anthropic keys usually start with "sk-ant-".' },
  openrouter: { prefix: 'sk-or-', hint: 'OpenRouter keys usually start with "sk-or-".' },
  openai: { prefix: 'sk-', hint: 'OpenAI keys usually start with "sk-".' },
  google: { prefix: 'AIza', hint: 'Google AI Studio keys usually start with "AIza".' },
};

export type KeyValidation = { ok: true; value: string; warning?: string } | { ok: false; error: string };

/** Non-empty, ≤ 500 chars, no spaces/control characters. A prefix mismatch only warns. */
export function validateApiKey(provider: KeyedProvider, raw: string): KeyValidation {
  const label = PROVIDER_LABELS[provider];
  const value = raw.trim();
  if (!value) return { ok: false, error: `Paste the ${label} key, or remove the saved one.` };
  if (value.length > MAX_KEY_LENGTH) {
    return { ok: false, error: `That ${label} key is longer than ${MAX_KEY_LENGTH} characters.` };
  }
  if (/[\s\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, error: `API keys have no spaces or line breaks. Copy the ${label} key again.` };
  }
  if (value.length < 8) return { ok: false, error: `That ${label} key looks too short.` };
  // The provider whose prefix matches longest (sk-ant- beats sk-), if any.
  const match = (KEYED_PROVIDERS as readonly KeyedProvider[])
    .filter((p) => value.startsWith(PREFIXES[p].prefix))
    .sort((a, b) => PREFIXES[b].prefix.length - PREFIXES[a].prefix.length)[0];
  let warning: string | undefined;
  if (match && match !== provider) {
    const other = PROVIDER_LABELS[match];
    warning = `This looks like ${/^[AEIOU]/.test(other) ? 'an' : 'a'} ${other} key, not ${label}. Saved anyway; use Test connection to check.`;
  } else if (!match) {
    warning = `${PREFIXES[provider].hint} Saved anyway; use Test connection to check.`;
  }
  return warning ? { ok: true, value, warning } : { ok: true, value };
}

/* -------------------------------------------------------------------------- */
/* Read / write                                                                */
/* -------------------------------------------------------------------------- */

export interface AISettingsRead {
  record: AppSettingRecord | null;
  stored: StoredAISettings;
  dashboard: DashboardAI;
}

export interface AISettingsService {
  /** Throws on DB errors (`SettingsTableMissingError` before 0002 is applied). */
  read(): Promise<AISettingsRead>;
  /** Validates every key first (nothing is written on an error), then upserts the row. */
  write(
    patch: AISettingsPut,
    actor: Pick<AuthUser, 'id'>,
  ): Promise<{ ok: true; read: AISettingsRead; warnings: string[] } | { ok: false; error: string }>;
}

export function createAISettingsService(deps: {
  store: Pick<BackendStore, 'getAppSetting' | 'putAppSetting'>;
  /** Key material (see `settingsKeyMaterial`). */
  material: string;
  now?: () => number;
}): AISettingsService {
  const now = deps.now ?? Date.now;
  const cryptoKey = () => deriveSettingsKey(deps.material);

  async function fromRecord(record: AppSettingRecord | null): Promise<AISettingsRead> {
    const stored = record ? parseStoredAISettings(record.value) : EMPTY_STORED;
    let key: CryptoKey | null = null;
    if (Object.keys(stored.keys).length) {
      try {
        key = await cryptoKey();
      } catch {
        key = null; // every saved key reads as unreadable → env fallback
      }
    }
    return { record, stored, dashboard: await decryptStored(stored, key) };
  }

  return {
    async read() {
      return fromRecord(await deps.store.getAppSetting(AI_SETTINGS_KEY));
    },

    async write(patch, actor) {
      const current = await deps.store.getAppSetting(AI_SETTINGS_KEY);
      const stored = current ? parseStoredAISettings(current.value) : EMPTY_STORED;
      const next: StoredAISettings = { ...stored, keys: { ...stored.keys } };
      const warnings: string[] = [];

      if (patch.provider !== undefined) {
        // A model id belongs to one provider: switching providers without a model resets it to the default.
        if (patch.provider !== stored.provider && patch.model === undefined) next.model = null;
        next.provider = patch.provider;
      }
      if (patch.model !== undefined) next.model = patch.model;

      const updatedAt = new Date(now()).toISOString();
      const entries = Object.entries(patch.keys ?? {}) as [KeyedProvider, string | null | undefined][];
      const validated: [KeyedProvider, string | null][] = [];
      for (const [id, raw] of entries) {
        if (raw === undefined) continue;
        if (raw === null) {
          validated.push([id, null]);
          continue;
        }
        const v = validateApiKey(id, raw);
        if (!v.ok) return { ok: false, error: v.error };
        if (v.warning) warnings.push(v.warning);
        validated.push([id, v.value]);
      }
      if (validated.some(([, v]) => v !== null)) {
        const key = await cryptoKey();
        for (const [id, value] of validated) {
          if (value === null) continue;
          const sealed = await encryptSecret(key, value, id);
          next.keys[id] = { ...sealed, last4: value.slice(-4), updatedAt };
        }
      }
      for (const [id, value] of validated) if (value === null) delete next.keys[id];

      const record = await deps.store.putAppSetting(AI_SETTINGS_KEY, next, actor.id);
      return { ok: true, read: await fromRecord(record), warnings };
    },
  };
}

/** The decrypted dashboard layer for the AI routes. null = unavailable (no backend / no table) → env only. */
export async function loadDashboardAI(backend: BackendServer | null, env: Env): Promise<DashboardAI | null> {
  if (!backend?.config.configured) return null;
  const service = createAISettingsService({
    store: backend.store,
    material: settingsKeyMaterial(env, backend.config),
  });
  try {
    return (await service.read()).dashboard;
  } catch (e) {
    if (e instanceof SettingsTableMissingError) return null; // 0002 not run yet: quietly env-only
    throw e;
  }
}

/* -------------------------------------------------------------------------- */
/* Admin view (never contains key material)                                    */
/* -------------------------------------------------------------------------- */

export const SETTINGS_TABLE_NOTICE =
  'Saving AI settings here needs the app_settings table: run supabase/migrations/0002_app_settings.sql in the Supabase SQL editor. Until then the server environment applies.';

const last4Of = (s: string | undefined) => (s ? s.trim().slice(-4) : null);

export function buildAISettingsView(opts: {
  env: Env;
  /** null = the dashboard layer is unavailable (table missing). */
  read: AISettingsRead | null;
  canEdit: boolean;
  updatedByEmail?: string | null;
  notice?: string;
  warnings?: string[];
}): AISettings {
  const { env, read } = opts;
  const effective: EffectiveAIConfig = combineAIConfig(env, read?.dashboard ?? null);
  const stored = read?.stored ?? EMPTY_STORED;
  const unreadable = new Set(read?.dashboard.unreadableKeys ?? []);
  const envProvider = envProviderOf(env);

  const providers: AISettings['providers'] = KEYED_PROVIDERS.map((id) => {
    const saved = stored.keys[id];
    const readable = saved && !unreadable.has(id);
    const envKey = env[KEY_ENV[id]]?.trim();
    return {
      id,
      label: PROVIDER_LABELS[id],
      defaultModel: DEFAULT_MODELS[id],
      suggestedModels: SUGGESTED_MODELS[id],
      keyEnv: KEY_ENV[id],
      key: readable
        ? { source: 'dashboard' as const, last4: saved.last4, updatedAt: saved.updatedAt, unreadable: false }
        : {
            source: envKey ? ('env' as const) : null,
            last4: envKey ? last4Of(envKey) : null,
            updatedAt: saved?.updatedAt ?? null,
            unreadable: Boolean(saved),
          },
    };
  });
  providers.push({
    id: 'mock',
    label: PROVIDER_LABELS.mock,
    defaultModel: 'mock',
    suggestedModels: [],
    keyEnv: null,
    key: { source: null, last4: null, updatedAt: null, unreadable: false },
  });

  const view: AISettings = {
    effective: {
      provider: effective.provider,
      model: effective.model,
      mock: effective.mock,
      ...(effective.reason ? { reason: effective.reason } : {}),
      chosen: effective.chosen,
      source: effective.source,
      modelSource: effective.modelSource,
      keySource: effective.keySource,
    },
    saved: {
      provider: stored.provider,
      model: stored.model,
      updatedAt: read?.record?.updatedAt ?? null,
      updatedBy: opts.updatedByEmail ?? null,
    },
    env: {
      provider: envProvider === 'unknown' ? null : envProvider,
      model: env.AI_MODEL?.trim() || null,
    },
    providers,
    canEdit: opts.canEdit && read !== null,
  };
  if (opts.notice) view.notice = opts.notice;
  if (opts.warnings?.length) view.warnings = opts.warnings;
  return view;
}

/* -------------------------------------------------------------------------- */
/* Test connection                                                             */
/* -------------------------------------------------------------------------- */

export const TEST_PROMPT = 'Reply with the single word OK';
export const TEST_TIMEOUT_MS = 20_000;

/**
 * Provider error → a short message safe to show: the key (and anything key-shaped) is removed, long
 * opaque tokens are redacted, and the HTTP status is kept.
 */
export function sanitizeProviderError(e: unknown, secrets: (string | undefined)[] = []): string {
  let message = e instanceof Error ? e.message : typeof e === 'string' ? e : 'The provider call failed.';
  for (const s of secrets) {
    const t = s?.trim();
    if (t && t.length >= 4) message = message.split(t).join('[redacted]');
  }
  message = message
    .replace(/\b(?:sk-ant-|sk-or-|sk-proj-|sk-|AIza)[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .replace(/[A-Za-z0-9_]{32,}/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  const status =
    e && typeof e === 'object' && 'statusCode' in e && typeof e.statusCode === 'number' ? e.statusCode : null;
  let hint = '';
  if (status === 401 || status === 403) hint = ' Check the API key.';
  else if (status === 404) hint = ' Check the model id.';
  else if (status === 429) hint = ' The provider is rate limiting or out of credit.';
  const base = message || 'The provider call failed.';
  const out = `${status ? `HTTP ${status}: ` : ''}${base}${hint && !/[.!?…]$/.test(base) ? '.' : ''}${hint}`;
  return out.length > 300 ? `${out.slice(0, 297)}…` : out;
}

/**
 * The config a test runs with: the effective one, or the given provider/model over the saved settings
 * (a provider other than the saved one uses its default model unless a model is given).
 */
export function testConfigFor(
  env: Env,
  dashboard: DashboardAI | null,
  body: { provider?: AIProviderId; model?: string },
): EffectiveAIConfig {
  if (!body.provider && !body.model) return combineAIConfig(env, dashboard);
  const base = dashboard ?? { provider: null, model: null, keys: {} };
  const provider = body.provider ?? base.provider;
  const sameProvider = provider === base.provider;
  return combineAIConfig(env, {
    ...base,
    provider,
    model: body.model ?? (sameProvider ? base.model : null),
  });
}
