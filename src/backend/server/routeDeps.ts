/** Process-wide deps for the account routes (server only: loads supabase-js, the AI config and llm.ts). */
import { getServerDeps, invalidateAIConfig } from '@/ai/server/deps';
import { pingModel } from '@/ai/server/llm';
import { createRateLimiter } from '@/ai/server/rateLimit';

import { getBackendServer } from './index';
import type { RouteDeps } from './routes';

let cached: RouteDeps | null = null;

export function getRouteDeps(): RouteDeps {
  if (cached) return cached;
  cached = {
    backend: getBackendServer(process.env),
    // The effective config (dashboard over env); reflects a model that failed to initialise (then mock).
    aiConfig: async () => (await getServerDeps()).config,
    aiSettings: {
      env: process.env,
      invalidate: invalidateAIConfig,
      ping: pingModel,
      testLimiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    },
  };
  return cached;
}
