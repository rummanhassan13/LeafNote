/** Process-wide deps for the account routes (server only: loads supabase-js and the AI config). */
import { getServerDeps } from '@/ai/server/deps';

import { getBackendServer } from './index';
import type { RouteDeps } from './routes';

let cached: RouteDeps | null = null;

export function getRouteDeps(): RouteDeps {
  if (cached) return cached;
  cached = {
    backend: getBackendServer(process.env),
    // The AI deps' config reflects a model that failed to initialise (then mock), unlike raw env.
    aiConfig: () => getServerDeps().config,
  };
  return cached;
}
