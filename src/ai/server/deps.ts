/**
 * Process-wide handler dependencies for the API routes (server only).
 * Imports `llm.ts` statically, so keep this out of tests and client code.
 *
 * The AI config is the effective one (dashboard settings over env, `effectiveConfig.ts`), re-read at most
 * every 30 s per server instance; saving in the dashboard invalidates it at once in the saving instance.
 */
import { getBackendServer } from '@/backend/server';
import { loadDashboardAI } from '@/backend/server/aiSettings';

import { createEffectiveConfigResolver, type EffectiveAIConfig } from './effectiveConfig';
import { createLLM } from './llm';
import { createRateLimiters } from './rateLimit';
import { createServerDepsSource, type ServerDeps } from './serverDeps';

let source: {
  resolver: ReturnType<typeof createEffectiveConfigResolver>;
  deps: () => Promise<ServerDeps>;
} | null = null;

function init() {
  if (source) return source;
  const env = process.env;
  const backend = getBackendServer(env);
  const resolver = createEffectiveConfigResolver({ env, load: () => loadDashboardAI(backend, env) });
  source = {
    resolver,
    deps: createServerDepsSource({ resolver, createLLM, limiters: createRateLimiters(), backend }),
  };
  return source;
}

export function getServerDeps(): Promise<ServerDeps> {
  return init().deps();
}

export async function getEffectiveAIConfig(): Promise<EffectiveAIConfig> {
  return (await getServerDeps()).config;
}

/** Drop the cached config (after the dashboard saved new settings). */
export function invalidateAIConfig(): void {
  init().resolver.invalidate();
}
