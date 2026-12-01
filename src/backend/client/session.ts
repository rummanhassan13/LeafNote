/**
 * Current Supabase session helpers for code outside React (API client, admin client).
 */
import { getSupabase, readSupabaseEnv } from './supabase';

/** The signed-in user's access token, or null when signed out or accounts are not configured. */
export async function getAccessToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    // getSession refreshes an expired access token when it can.
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** True when EXPO_PUBLIC_SUPABASE_URL and a publishable/anon key are present in the bundle. */
export function isBackendConfigured(): boolean {
  return readSupabaseEnv() != null;
}
