/**
 * Typed fetchers for the admin API (`/api/admin/*`). Every response is validated with the contract
 * schemas, so a malformed payload surfaces as an `invalid_response` error instead of a broken screen.
 *
 * Auth: `Authorization: Bearer <token>` from `getAccessToken()`. Base URL: same-origin '' on web, else
 * `getApiBaseUrl()` (EXPO_PUBLIC_API_URL, the Metro host, or the router origin).
 */
import { Platform } from 'react-native';

import { getApiBaseUrl } from '@/ai/fetch';

import {
  AdminStatsSchema,
  AdminUserPatchSchema,
  AdminUserSchema,
  AISettingsPutSchema,
  AISettingsSchema,
  AITestRequestSchema,
  AITestResultSchema,
  ApiErrorCodeSchema,
  type AdminStats,
  type AdminUser,
  type AdminUserPatch,
  type AISettings,
  type AISettingsPut,
  type AITestRequest,
  type AITestResult,
} from './contract';
import { getAccessToken } from './client/session';

export type AdminErrorCode =
  | 'auth_required'
  | 'forbidden'
  | 'not_configured'
  | 'invalid_response'
  | 'invalid_request'
  | 'network'
  | 'http';

export class AdminApiError extends Error {
  readonly code: AdminErrorCode;
  readonly status: number | null;
  constructor(code: AdminErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = 'AdminApiError';
    this.code = code;
    this.status = status;
  }
}

interface FetchResponseLike {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}
export type AdminFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<FetchResponseLike>;

export interface AdminClientOptions {
  baseUrl?: string;
  fetchImpl?: AdminFetch;
  getToken?: () => Promise<string | null>;
}

function defaultBaseUrl(): string {
  return Platform.OS === 'web' ? '' : getApiBaseUrl();
}

const defaultFetch: AdminFetch = (url, init) => globalThis.fetch(url, init);

function codeForStatus(status: number, bodyCode: unknown): AdminErrorCode {
  const parsed = ApiErrorCodeSchema.safeParse(bodyCode);
  if (parsed.success) {
    if (parsed.data === 'auth_required' || parsed.data === 'forbidden' || parsed.data === 'not_configured')
      return parsed.data;
  }
  if (status === 401) return 'auth_required';
  if (status === 403) return 'forbidden';
  if (status === 503) return 'not_configured';
  return 'http';
}

async function request(
  opts: AdminClientOptions,
  method: 'GET' | 'PATCH' | 'PUT' | 'POST',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const token = await (opts.getToken ?? getAccessToken)();
  if (!token) throw new AdminApiError('auth_required', 'Sign in to continue.', 401);
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';

  let res: FetchResponseLike;
  try {
    res = await (opts.fetchImpl ?? defaultFetch)(`${opts.baseUrl ?? defaultBaseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new AdminApiError('network', 'Couldn’t reach the server. Check your connection.');
  }

  const text = await res.text().catch(() => '');
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const obj = (json && typeof json === 'object' ? json : {}) as { error?: unknown; code?: unknown };
    const message =
      typeof obj.error === 'string' && obj.error ? obj.error : `Request failed (${res.status}).`;
    throw new AdminApiError(codeForStatus(res.status, obj.code), message, res.status);
  }
  return json;
}

/** GET /api/admin/stats?days=N */
export async function fetchAdminStats(
  days = 30,
  opts: AdminClientOptions & { signal?: AbortSignal } = {},
): Promise<AdminStats> {
  const json = await request(opts, 'GET', `/api/admin/stats?days=${days}`, undefined, opts.signal);
  const parsed = AdminStatsSchema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError('invalid_response', 'The server sent stats in an unexpected shape.');
  }
  return parsed.data;
}

/** PATCH /api/admin/users/<id> → the updated user. */
export async function patchAdminUser(
  id: string,
  patch: AdminUserPatch,
  opts: AdminClientOptions = {},
): Promise<AdminUser> {
  const body = AdminUserPatchSchema.safeParse(patch);
  if (!body.success) throw new AdminApiError('invalid_request', 'That change isn’t valid.');
  const json = await request(opts, 'PATCH', `/api/admin/users/${encodeURIComponent(id)}`, body.data);
  const parsed = AdminUserSchema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError('invalid_response', 'The server sent the user in an unexpected shape.');
  }
  return parsed.data;
}

/** GET /api/admin/ai-settings: effective provider/model, saved values and key status (never a key). */
export async function fetchAISettings(
  opts: AdminClientOptions & { signal?: AbortSignal } = {},
): Promise<AISettings> {
  const json = await request(opts, 'GET', '/api/admin/ai-settings', undefined, opts.signal);
  const parsed = AISettingsSchema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError('invalid_response', 'The server sent AI settings in an unexpected shape.');
  }
  return parsed.data;
}

/** PUT /api/admin/ai-settings → the new settings (+ `warnings`, e.g. a key prefix that looks off). */
export async function saveAISettings(
  patch: AISettingsPut,
  opts: AdminClientOptions = {},
): Promise<AISettings> {
  const body = AISettingsPutSchema.safeParse(patch);
  if (!body.success) {
    throw new AdminApiError('invalid_request', body.error.issues[0]?.message ?? 'That change isn’t valid.');
  }
  const json = await request(opts, 'PUT', '/api/admin/ai-settings', body.data);
  const parsed = AISettingsSchema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError('invalid_response', 'The server sent AI settings in an unexpected shape.');
  }
  return parsed.data;
}

/** POST /api/admin/ai-settings/test: one tiny prompt through the chosen (or effective) provider. */
export async function testAIConnection(
  input: AITestRequest = {},
  opts: AdminClientOptions = {},
): Promise<AITestResult> {
  const body = AITestRequestSchema.safeParse(input);
  if (!body.success) {
    throw new AdminApiError('invalid_request', body.error.issues[0]?.message ?? 'That test isn’t valid.');
  }
  const json = await request(opts, 'POST', '/api/admin/ai-settings/test', body.data);
  const parsed = AITestResultSchema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError('invalid_response', 'The server sent the test result in an unexpected shape.');
  }
  return parsed.data;
}
