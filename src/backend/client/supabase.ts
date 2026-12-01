/**
 * The app's Supabase client: a lazy singleton, or `null` when the bundle has no Supabase env (then the
 * app is the local-only prototype). Env is read with literal `process.env.EXPO_PUBLIC_…` accesses
 * because Expo only inlines literal references.
 *
 * Session persistence: AsyncStorage on every platform (localStorage on web). `detectSessionInUrl` is on
 * for web only, so email-confirmation and password-reset links sign the browser in.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { SupabaseLike } from './types';

export interface SupabaseEnv {
  url: string;
  key: string;
}

/** Supabase URL + publishable (or legacy anon) key from the bundle, or null when either is missing. */
export function readSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || !/^https?:\/\//i.test(url)) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

/** People may use the app without an account unless EXPO_PUBLIC_ALLOW_GUEST is "0"/"false". */
export function isGuestAllowed(): boolean {
  const v = process.env.EXPO_PUBLIC_ALLOW_GUEST?.trim().toLowerCase();
  return v !== '0' && v !== 'false';
}

let client: SupabaseLike | null | undefined;
let initialUrl: string | null = null;

/** Web: the URL the app opened with, captured before Supabase consumes an email link's `#…` fragment. */
export function getInitialUrl(): string | null {
  if (initialUrl == null && typeof window !== 'undefined' && window.location)
    initialUrl = window.location.href;
  return initialUrl;
}

/**
 * The shared client, created on first use. Returns null when not configured, and during web static
 * rendering (no window) without caching, so the browser still creates it.
 */
export function getSupabase(): SupabaseLike | null {
  if (client !== undefined) return client;
  const env = readSupabaseEnv();
  if (!env) {
    client = null;
    return null;
  }
  if (Platform.OS === 'web' && typeof window === 'undefined') return null;
  if (Platform.OS === 'web') getInitialUrl();
  client = createClient(env.url, env.key, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
      flowType: 'implicit',
    },
  }) as unknown as SupabaseLike;
  if (Platform.OS !== 'web') {
    // Native: refresh tokens only while the app is in the foreground (Supabase's recommendation).
    const sb = client;
    AppState.addEventListener('change', (state) => {
      if (state === 'active') void sb.auth.startAutoRefresh();
      else void sb.auth.stopAutoRefresh();
    });
  }
  return client;
}

/** Tests: inject a fake client (or null to force "not configured"); `undefined` resets to lazy creation. */
export function setSupabaseClient(next: SupabaseLike | null | undefined): void {
  client = next;
}
