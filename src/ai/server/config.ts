import type { AIProvider } from '../schemas';

export type RealProvider = Exclude<AIProvider, 'mock'>;

export interface AIConfig {
  provider: AIProvider;
  model: string;
  mock: boolean;
  /** Why the mock is active (missing key, unknown provider…). */
  reason?: string;
  apiKey?: string;
}

/** Fast, vision-capable defaults (ids taken from the installed provider packages' model unions). */
export const DEFAULT_MODELS: Record<RealProvider, string> = {
  google: 'gemini-3.5-flash',
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-5.4-mini',
  /** Any OpenRouter id (vendor/model) works; this one handles images, tools and JSON output. */
  openrouter: 'google/gemini-3.5-flash',
};

export const KEY_ENV: Record<RealProvider, string> = {
  google: 'GOOGLE_GENERATIVE_AI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

/** Names shown in the admin dashboard. */
export const PROVIDER_LABELS: Record<AIProvider, string> = {
  anthropic: 'Anthropic',
  google: 'Google Gemini',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  mock: 'Mock',
};

/**
 * Model suggestions for the dashboard (free text is always allowed). Direct providers: ids from the
 * installed `@ai-sdk/*` model unions; OpenRouter: ids its /api/v1/models lists with image input, tools and
 * structured outputs. Default first.
 */
export const SUGGESTED_MODELS: Record<RealProvider, string[]> = {
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
  google: ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  openai: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-6-luna', 'gpt-6.2-sol'],
  openrouter: [
    'google/gemini-3.5-flash',
    'anthropic/claude-haiku-5.5',
    'openai/gpt-5.4-mini',
    'google/gemini-3.8-flash',
    'openai/gpt-6-luna',
  ],
};

export const REAL_PROVIDERS = Object.keys(DEFAULT_MODELS) as RealProvider[];

export function isRealProvider(value: unknown): value is RealProvider {
  return typeof value === 'string' && Object.hasOwn(DEFAULT_MODELS, value);
}

type Env = Record<string, string | undefined>;

/** Resolve provider/model from env. Falls back to the mock when the provider is unset/unknown or its key is missing. */
export function resolveAIConfig(env: Env = process.env): AIConfig {
  const raw = (env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (!raw || raw === 'mock') {
    return {
      provider: 'mock',
      model: 'mock',
      mock: true,
      reason: raw ? 'AI_PROVIDER=mock' : 'AI_PROVIDER not set',
    };
  }
  if (!isRealProvider(raw)) {
    return { provider: 'mock', model: 'mock', mock: true, reason: `Unknown AI_PROVIDER "${raw}"` };
  }
  const provider = raw;
  const apiKey = env[KEY_ENV[provider]]?.trim();
  if (!apiKey) {
    return { provider: 'mock', model: 'mock', mock: true, reason: `${KEY_ENV[provider]} is not set` };
  }
  const model = env.AI_MODEL?.trim() || DEFAULT_MODELS[provider];
  return { provider, model, mock: false, apiKey };
}
