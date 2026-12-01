/**
 * Builds the handler deps for each request from the effective AI config (dashboard over env, cached
 * ~30 s by the resolver). The model adapter is memoised per provider/model/key, so a settings change
 * swaps it without a redeploy. No `ai` import: `createLLM` is injected (`deps.ts` passes the real one).
 */
import type { BackendServer } from '@/backend/server/types';

import type { AIConfig } from './config';
import type { EffectiveAIConfig, EffectiveConfigResolver } from './effectiveConfig';
import type { HandlerDeps, LLM } from './handlers';
import type { RateLimiters } from './rateLimit';

export interface ServerDepsOptions {
  resolver: EffectiveConfigResolver;
  createLLM: (config: AIConfig) => LLM;
  limiters?: RateLimiters;
  backend?: BackendServer | null;
  log?: (message: string, error?: unknown) => void;
}

export type ServerDeps = HandlerDeps & { config: EffectiveAIConfig };

export function createServerDepsSource(opts: ServerDepsOptions): () => Promise<ServerDeps> {
  const log =
    opts.log ?? ((m: string, e?: unknown) => console.warn(m, e instanceof Error ? e.message : (e ?? '')));
  // Keyed by provider/model/key; the key stays in this instance's memory only.
  let memo: { id: string; config: EffectiveAIConfig; llm: LLM | null } | null = null;

  return async function getDeps(): Promise<ServerDeps> {
    const effective = await opts.resolver.resolve();
    let config = effective;
    let llm: LLM | null = null;
    if (!effective.mock) {
      const id = `${effective.provider}\n${effective.model}\n${effective.apiKey ?? ''}`;
      if (memo?.id !== id) {
        try {
          memo = { id, config: effective, llm: opts.createLLM(effective) };
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          log('[ai] could not create model, using mock:', message);
          memo = {
            id,
            config: {
              ...effective,
              provider: 'mock',
              model: 'mock',
              mock: true,
              apiKey: undefined,
              keySource: null,
              reason: `Model setup failed: ${message}`,
            },
            llm: null,
          };
        }
      }
      llm = memo.llm;
      config = llm ? effective : memo.config;
    }
    return {
      config,
      llm,
      limiters: opts.limiters,
      backend: opts.backend ?? null,
      ...(opts.log ? { log: opts.log } : {}),
    };
  };
}
