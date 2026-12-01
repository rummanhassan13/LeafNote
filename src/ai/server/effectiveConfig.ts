/**
 * The AI configuration the routes actually use: the admin dashboard's saved settings layered over the
 * env (`resolveAIConfig`). Pure precedence in `combineAIConfig`; `createEffectiveConfigResolver` adds a
 * short per-instance cache. No `ai` import, so tests and route handlers can load it.
 *
 * Precedence, per field:
 *   provider = dashboard ?? AI_PROVIDER (unset → mock)
 *   model    = dashboard ?? AI_MODEL (only when the provider is AI_PROVIDER's) ?? DEFAULT_MODELS[provider]
 *   key      = dashboard key for that provider ?? its env var; none → mock with a reason.
 */
import type { AIProvider } from '../schemas';
import {
  DEFAULT_MODELS,
  KEY_ENV,
  PROVIDER_LABELS,
  isRealProvider,
  resolveAIConfig,
  type AIConfig,
  type RealProvider,
} from './config';

type Env = Record<string, string | undefined>;

export type SettingSource = 'dashboard' | 'env' | 'default';

/** The dashboard layer with keys decrypted. Lives in server memory only; never serialised. */
export interface DashboardAI {
  provider: AIProvider | null;
  model: string | null;
  keys: Partial<Record<RealProvider, string>>;
  /** Providers whose saved key could not be decrypted (encryption key changed or data tampered). */
  unreadableKeys?: RealProvider[];
}

export interface EffectiveAIConfig extends AIConfig {
  /** The provider that was asked for (dashboard or env), even when the mock runs for lack of a key. */
  chosen: AIProvider;
  source: SettingSource;
  modelSource: SettingSource;
  keySource: 'dashboard' | 'env' | null;
}

export const EMPTY_DASHBOARD: DashboardAI = { provider: null, model: null, keys: {} };

/** The env's provider choice: null when unset; 'unknown' for an unrecognised value. */
export function envProviderOf(env: Env): AIProvider | 'unknown' | null {
  const raw = (env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'mock' || isRealProvider(raw)) return raw;
  return 'unknown';
}

function envOnly(env: Env): EffectiveAIConfig {
  const base = resolveAIConfig(env);
  const envProvider = envProviderOf(env);
  const chosen: AIProvider = envProvider && envProvider !== 'unknown' ? envProvider : 'mock';
  return {
    ...base,
    chosen,
    source: envProvider ? 'env' : 'default',
    modelSource: base.mock ? 'default' : env.AI_MODEL?.trim() ? 'env' : 'default',
    keySource: base.mock ? null : 'env',
  };
}

/**
 * Pure precedence. `dashboard === null` means the dashboard layer is unavailable (no Supabase, table
 * missing, DB error) and gives exactly `resolveAIConfig(env)`, today's behaviour.
 */
export function combineAIConfig(env: Env, dashboard: DashboardAI | null): EffectiveAIConfig {
  if (!dashboard) return envOnly(env);
  if (dashboard.provider == null) {
    // Provider from env; a dashboard model or key may still apply to it.
    const envProvider = envProviderOf(env);
    if (!envProvider)
      return { ...envOnly(env), reason: 'No provider chosen: pick one in the dashboard or set AI_PROVIDER' };
    if (envProvider === 'mock' || envProvider === 'unknown') return envOnly(env);
    return forProvider(env, dashboard, envProvider, 'env');
  }
  if (dashboard.provider === 'mock') {
    return {
      provider: 'mock',
      model: 'mock',
      mock: true,
      reason: 'Mock selected in the dashboard',
      chosen: 'mock',
      source: 'dashboard',
      modelSource: 'default',
      keySource: null,
    };
  }
  return forProvider(env, dashboard, dashboard.provider, 'dashboard');
}

function forProvider(
  env: Env,
  dashboard: DashboardAI,
  provider: RealProvider,
  source: 'dashboard' | 'env',
): EffectiveAIConfig {
  const envModel = envProviderOf(env) === provider ? env.AI_MODEL?.trim() : undefined;
  const model = dashboard.model?.trim() || envModel || DEFAULT_MODELS[provider];
  const modelSource: SettingSource = dashboard.model?.trim() ? 'dashboard' : envModel ? 'env' : 'default';

  const saved = dashboard.keys[provider]?.trim();
  const fromEnv = env[KEY_ENV[provider]]?.trim();
  const apiKey = saved || fromEnv;
  if (!apiKey) {
    const label = PROVIDER_LABELS[provider];
    const reason = dashboard.unreadableKeys?.includes(provider)
      ? `The saved ${label} key can't be decrypted (the encryption key changed). Paste it again in the dashboard or set ${KEY_ENV[provider]}.`
      : `No ${label} API key: paste one in the dashboard or set ${KEY_ENV[provider]}.`;
    return {
      provider: 'mock',
      model: 'mock',
      mock: true,
      reason,
      chosen: provider,
      source,
      modelSource: 'default',
      keySource: null,
    };
  }
  return {
    provider,
    model,
    mock: false,
    apiKey,
    chosen: provider,
    source,
    modelSource,
    keySource: saved ? 'dashboard' : 'env',
  };
}

/* -------------------------------------------------------------------------- */
/* Per-instance cache                                                          */
/* -------------------------------------------------------------------------- */

export const EFFECTIVE_CONFIG_TTL_MS = 30_000;

export interface EffectiveConfigResolver {
  /** Cached for `ttlMs`; a failing `load` falls back to the env (and is cached too, so a DB outage costs one read per TTL). */
  resolve(): Promise<EffectiveAIConfig>;
  /** Forget the cache now (the instance that saved settings uses them on its next request). */
  invalidate(): void;
}

export function createEffectiveConfigResolver(opts: {
  env: Env;
  /** The decrypted dashboard layer; null = unavailable (env only). May throw: treated as null. */
  load: () => Promise<DashboardAI | null>;
  ttlMs?: number;
  now?: () => number;
  log?: (message: string, error?: unknown) => void;
}): EffectiveConfigResolver {
  const ttl = opts.ttlMs ?? EFFECTIVE_CONFIG_TTL_MS;
  const now = opts.now ?? Date.now;
  const log =
    opts.log ?? ((m: string, e?: unknown) => console.warn(m, e instanceof Error ? e.message : (e ?? '')));
  let cache: { at: number; value: EffectiveAIConfig } | null = null;
  let inflight: Promise<EffectiveAIConfig> | null = null;
  let generation = 0;

  return {
    resolve() {
      if (cache && now() - cache.at < ttl) return Promise.resolve(cache.value);
      if (inflight) return inflight;
      const gen = generation;
      const run = (async () => {
        let dashboard: DashboardAI | null = null;
        try {
          dashboard = await opts.load();
        } catch (e) {
          log('[ai] reading the dashboard AI settings failed; using the env', e);
        }
        const value = combineAIConfig(opts.env, dashboard);
        if (gen === generation) cache = { at: now(), value };
        return value;
      })();
      inflight = run;
      void run.finally(() => {
        if (inflight === run) inflight = null;
      });
      return run;
    },
    invalidate() {
      generation += 1;
      cache = null;
      inflight = null;
    },
  };
}
