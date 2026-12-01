/**
 * Process-wide backend for the API routes (server only; imports supabase-js). Tests use
 * `createMemoryBackend` from `./memory` instead.
 */
import { getAdminClient } from './admin';
import { resolveBackendConfig } from './config';
import { createBackendServer } from './server';
import { createSupabaseStore } from './supabaseStore';
import type { BackendServer } from './types';

let cached: { backend: BackendServer | null } | null = null;

/** The Supabase-backed server, or null when SUPABASE_URL / SUPABASE_SECRET_KEY are not set. */
export function getBackendServer(
  env: Record<string, string | undefined> = process.env,
): BackendServer | null {
  if (cached) return cached.backend;
  const config = resolveBackendConfig(env);
  const backend = config.configured
    ? createBackendServer(
        config,
        createSupabaseStore(() => getAdminClient(config)),
      )
    : null;
  cached = { backend };
  return backend;
}

export { resolveBackendConfig } from './config';
export type { BackendServer } from './types';
