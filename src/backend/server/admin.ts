/**
 * The service-role Supabase client (secret key; bypasses RLS). Server only: never import from app code
 * outside `app/api`. Created lazily and reused per server instance.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { BackendConfig } from './config';

let cached: { key: string; client: SupabaseClient } | null = null;

export function getAdminClient(
  config: Pick<BackendConfig, 'configured' | 'url' | 'secretKey'>,
): SupabaseClient {
  if (!config.configured) throw new Error('Supabase is not configured (SUPABASE_URL / SUPABASE_SECRET_KEY).');
  const key = `${config.url}\n${config.secretKey}`;
  if (cached?.key === key) return cached.client;
  const client = createClient(config.url, config.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  cached = { key, client };
  return client;
}
