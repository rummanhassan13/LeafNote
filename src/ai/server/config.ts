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
  if (!(raw in DEFAULT_MODELS)) {
    return { provider: 'mock', model: 'mock', mock: true, reason: `Unknown AI_PROVIDER "${raw}"` };
  }
  const provider = raw as RealProvider;
  const apiKey = env[KEY_ENV[provider]]?.trim();
  if (!apiKey) {
    return { provider: 'mock', model: 'mock', mock: true, reason: `${KEY_ENV[provider]} is not set` };
  }
  const model = env.AI_MODEL?.trim() || DEFAULT_MODELS[provider];
  return { provider, model, mock: false, apiKey };
}
