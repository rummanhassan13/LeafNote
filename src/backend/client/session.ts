/**
 * Current Supabase session helpers for code outside React (API client, admin client).
 * STUB: the client/sync engineer replaces the implementation; keep these signatures.
 */

/** The signed-in user's access token, or null when signed out or accounts are not configured. */
export async function getAccessToken(): Promise<string | null> {
  return null;
}

/** True when EXPO_PUBLIC_SUPABASE_URL and a publishable/anon key are present in the bundle. */
export function isBackendConfigured(): boolean {
  return false;
}
