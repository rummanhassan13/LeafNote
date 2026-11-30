/**
 * Platform defaults for the AI client: streaming-capable fetch and API base URL.
 * Kept separate from `client.ts` so tests can inject a fetch without loading Expo modules.
 */
import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';

import { createAIClient, type AIClient, type FetchLike } from './client';

/**
 * Web: '' (same-origin relative `/api/*`), or EXPO_PUBLIC_API_URL if set.
 * Native: EXPO_PUBLIC_API_URL, else the dev server host (`http://<hostUri>`), else '' (→ mock fallback).
 */
export function getApiBaseUrl(): string {
  const env = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (env) return env;
  if (Platform.OS === 'web') return '';
  const hostUri = Constants.expoConfig?.hostUri;
  return hostUri ? `http://${hostUri}` : '';
}

/** Web uses the browser fetch (streams natively); native uses expo/fetch (streams `response.body`). */
export const defaultFetch: FetchLike =
  Platform.OS === 'web'
    ? (url, init) => globalThis.fetch(url, init)
    : (url, init) => expoFetch(url, init) as unknown as ReturnType<FetchLike>;

let shared: { deviceId: string; client: AIClient } | null = null;

/** App-wide client for the given device id (memoized). */
export function getAIClient(deviceId: string): AIClient {
  if (shared?.deviceId === deviceId) return shared.client;
  const client = createAIClient({ baseUrl: getApiBaseUrl(), deviceId, fetchImpl: defaultFetch });
  shared = { deviceId, client };
  return client;
}
