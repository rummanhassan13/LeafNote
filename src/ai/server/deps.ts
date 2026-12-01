/**
 * Process-wide handler dependencies for the API routes (server only).
 * Imports `llm.ts` statically, so keep this out of tests and client code.
 */
import { getBackendServer } from '@/backend/server';

import { resolveAIConfig } from './config';
import type { HandlerDeps } from './handlers';
import { createLLM } from './llm';
import { createRateLimiters } from './rateLimit';

let cached: HandlerDeps | null = null;

export function getServerDeps(): HandlerDeps {
  if (cached) return cached;
  let config = resolveAIConfig(process.env);
  let llm: HandlerDeps['llm'] = null;
  if (!config.mock) {
    try {
      llm = createLLM(config);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn('[ai] could not create model, using mock:', message);
      config = { provider: 'mock', model: 'mock', mock: true, reason: `Model setup failed: ${message}` };
    }
  }
  cached = { config, llm, limiters: createRateLimiters(), backend: getBackendServer(process.env) };
  return cached;
}
