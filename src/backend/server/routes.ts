/**
 * Framework-free handlers for the account routes (`app/api/me`, `account`, `admin/stats`,
 * `admin/users/[id]`, `admin/ai-settings`). Every response is JSON with `cache-control: no-store`;
 * errors are `{ error, code }`.
 */
import type { z } from 'zod';

import type { AIConfig } from '@/ai/server/config';
import type { RateLimiter } from '@/ai/server/rateLimit';
import { createUsageMeter, usageFromError, type TokenUsage } from '@/ai/server/usage';

import {
  AdminStatsSchema,
  AdminUserPatchSchema,
  AdminUserSchema,
  AISettingsPutSchema,
  AISettingsSchema,
  AITestRequestSchema,
  AITestResultSchema,
  DeleteAccountResponseSchema,
  MeResponseSchema,
  type AdminStats,
  type AISettings,
  type AITestResult,
} from '../contract';
import { isConfirmedEnvAdmin } from './access';
import {
  buildAISettingsView,
  createAISettingsService,
  sanitizeProviderError,
  settingsKeyMaterial,
  SETTINGS_TABLE_NOTICE,
  TEST_PROMPT,
  TEST_TIMEOUT_MS,
  testConfigFor,
  type AISettingsRead,
} from './aiSettings';
import { apiError, MESSAGES, NO_STORE } from './http';
import { clampDays } from './server';
import {
  BackendUnavailableError,
  SettingsTableMissingError,
  type AuthUser,
  type BackendServer,
  type ProfileRecord,
} from './types';

type AIConfigSummary = { provider: string; model: string; mock: boolean };

/** What the AI settings routes need besides the backend (`routeDeps.ts` wires the real ones). */
export interface AISettingsDeps {
  /** Server env: the env layer (AI_PROVIDER, AI_MODEL, *_API_KEY) and SETTINGS_ENCRYPTION_KEY. */
  env: Record<string, string | undefined>;
  /** Drop this instance's cached effective config after a save. */
  invalidate: () => void;
  /** One model call for Test connection (`pingModel` in llm.ts; a fake in tests). */
  ping: (
    config: AIConfig,
    prompt: string,
    signal: AbortSignal,
  ) => Promise<{ text: string; usage?: TokenUsage }>;
  /** Limits Test connection per admin (each test costs tokens). */
  testLimiter?: RateLimiter;
  testTimeoutMs?: number;
  now?: () => number;
}

export interface RouteDeps {
  /** null when SUPABASE_URL / secret key are missing. */
  backend: BackendServer | null;
  /** Active (effective) AI configuration (no keys are read from it). */
  aiConfig: () => AIConfigSummary | Promise<AIConfigSummary>;
  /** Dashboard-managed AI settings; absent → those routes answer 503. */
  aiSettings?: AISettingsDeps;
  log?: (message: string, error?: unknown) => void;
}

type Caller =
  | { ok: true; backend: BackendServer; user: AuthUser; profile: ProfileRecord }
  | { ok: false; response: Response };

function logError(deps: RouteDeps, what: string, e: unknown) {
  (deps.log ?? console.warn)(`[backend] ${what} failed`, e instanceof Error ? e.message : e);
}

/** Any unexpected failure → 503 (backend down) or 500. */
function failure(deps: RouteDeps, what: string, e: unknown): Response {
  logError(deps, what, e);
  if (e instanceof BackendUnavailableError) return apiError(503, 'not_configured', MESSAGES.unavailable);
  return apiError(500, null, 'Something went wrong. Please try again.');
}

async function resolveCaller(request: Request, deps: RouteDeps): Promise<Caller> {
  const backend = deps.backend;
  if (!backend?.config.configured) {
    return { ok: false, response: apiError(503, 'not_configured', MESSAGES.not_configured) };
  }
  try {
    const { user } = await backend.authenticate(request);
    if (!user) return { ok: false, response: apiError(401, 'auth_required', MESSAGES.auth_required) };
    const profile = await backend.getProfile(user.id);
    // A verified token whose account no longer exists (deleted) counts as signed out.
    if (!profile) return { ok: false, response: apiError(401, 'auth_required', MESSAGES.auth_required) };
    return { ok: true, backend, user, profile };
  } catch (e) {
    return { ok: false, response: failure(deps, 'authentication', e) };
  }
}

async function resolveAdmin(request: Request, deps: RouteDeps): Promise<Caller> {
  const caller = await resolveCaller(request, deps);
  if (!caller.ok) return caller;
  if (!caller.backend.isAdmin(caller.user, caller.profile)) {
    return { ok: false, response: apiError(403, 'forbidden', MESSAGES.forbidden) };
  }
  return caller;
}

function ok<S extends z.ZodType>(schema: S, value: z.input<S>): Response {
  return Response.json(schema.parse(value), { headers: NO_STORE });
}

function zodMessage(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`)
    .join('; ');
}

async function readJson(
  request: Request,
): Promise<{ ok: true; json: unknown } | { ok: false; response: Response }> {
  try {
    const text = await request.text();
    return { ok: true, json: text.trim() ? JSON.parse(text) : {} };
  } catch {
    return { ok: false, response: apiError(400, null, 'Request body must be valid JSON.') };
  }
}

/* GET /api/me ----------------------------------------------------------------------------------- */

export async function handleMe(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveCaller(request, deps);
  if (!caller.ok) return caller.response;
  const { backend, user, profile } = caller;
  try {
    const access = await backend.getAIAccess(user.id, profile);
    if (!access) return apiError(401, 'auth_required', MESSAGES.auth_required);
    return ok(MeResponseSchema, {
      userId: user.id,
      email: user.email ?? profile.email,
      displayName: profile.displayName,
      isAdmin: backend.isAdmin(user, profile),
      ai: access,
    });
  } catch (e) {
    return failure(deps, 'me', e);
  }
}

/* GET /api/admin/stats?days=30 ------------------------------------------------------------------ */

export async function handleAdminStats(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveAdmin(request, deps);
  if (!caller.ok) return caller.response;
  const days = clampDays(new URL(request.url).searchParams.get('days'));
  try {
    const { provider, model, mock } = await deps.aiConfig();
    const ai: AdminStats['ai'] = {
      provider,
      model,
      mock,
      defaultMonthlyTokens: caller.backend.config.defaultMonthlyTokens,
    };
    return ok(AdminStatsSchema, await caller.backend.adminStats({ days, ai }));
  } catch (e) {
    return failure(deps, 'admin stats', e);
  }
}

/* PATCH /api/admin/users/<id> ------------------------------------------------------------------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleAdminUserPatch(
  request: Request,
  userId: string | undefined,
  deps: RouteDeps,
): Promise<Response> {
  const caller = await resolveAdmin(request, deps);
  if (!caller.ok) return caller.response;
  if (!userId || !UUID.test(userId)) return apiError(404, null, 'No such user.');
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return apiError(400, null, 'Request body must be valid JSON.');
  }
  const parsed = AdminUserPatchSchema.safeParse(json);
  if (!parsed.success) {
    const msg = parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`)
      .join('; ');
    return apiError(400, null, `Invalid request: ${msg}`);
  }
  try {
    const result = await caller.backend.patchUser(caller.user, userId.toLowerCase(), parsed.data);
    if (!result.ok) return apiError(result.status, result.code ?? null, result.error);
    return ok(AdminUserSchema, result.user);
  } catch (e) {
    return failure(deps, 'admin user update', e);
  }
}

/* DELETE /api/account --------------------------------------------------------------------------- */

export async function handleDeleteAccount(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveCaller(request, deps);
  if (!caller.ok) return caller.response;
  try {
    await caller.backend.deleteAccount(caller.user.id);
    return ok(DeleteAccountResponseSchema, { deleted: true });
  } catch (e) {
    return failure(deps, 'account deletion', e);
  }
}

/* /api/admin/ai-settings ------------------------------------------------------------------------- */

export const MESSAGES_AI = {
  view_only:
    'Only admins listed in ADMIN_EMAILS can change AI settings. Admins made in the dashboard can view them.',
  unavailable: 'AI settings are not available on this server.',
} as const;

/** Only ADMIN_EMAILS admins may change AI settings (smaller blast radius than every profiles.is_admin). */
function canEditAI(caller: { backend: BackendServer; user: AuthUser; profile: ProfileRecord }): boolean {
  return isConfirmedEnvAdmin(caller.user, caller.backend.config);
}

function settingsService(backend: BackendServer, ai: AISettingsDeps) {
  return createAISettingsService({
    store: backend.store,
    material: settingsKeyMaterial(ai.env, backend.config),
    now: ai.now,
  });
}

async function updatedByEmail(backend: BackendServer, read: AISettingsRead | null): Promise<string | null> {
  const id = read?.record?.updatedBy;
  if (!id) return null;
  try {
    return (await backend.store.getProfile(id))?.email ?? null;
  } catch {
    return null;
  }
}

/** The GET payload; a missing app_settings table is a notice (env only), not an error. */
async function aiSettingsPayload(
  caller: { backend: BackendServer; user: AuthUser; profile: ProfileRecord },
  ai: AISettingsDeps,
  extra: { read?: AISettingsRead; warnings?: string[] } = {},
): Promise<AISettings> {
  const canEdit = canEditAI(caller);
  let read: AISettingsRead | null;
  try {
    read = extra.read ?? (await settingsService(caller.backend, ai).read());
  } catch (e) {
    if (!(e instanceof SettingsTableMissingError)) throw e;
    return buildAISettingsView({ env: ai.env, read: null, canEdit, notice: SETTINGS_TABLE_NOTICE });
  }
  return buildAISettingsView({
    env: ai.env,
    read,
    canEdit,
    updatedByEmail: await updatedByEmail(caller.backend, read),
    warnings: extra.warnings,
  });
}

/** GET /api/admin/ai-settings (any admin). Never contains a key or ciphertext. */
export async function handleAISettingsGet(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveAdmin(request, deps);
  if (!caller.ok) return caller.response;
  if (!deps.aiSettings) return apiError(503, 'not_configured', MESSAGES_AI.unavailable);
  try {
    return ok(AISettingsSchema, await aiSettingsPayload(caller, deps.aiSettings));
  } catch (e) {
    return failure(deps, 'AI settings read', e);
  }
}

/** PUT /api/admin/ai-settings (ADMIN_EMAILS admins). Body `AISettingsPutSchema`; returns the GET payload. */
export async function handleAISettingsPut(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveAdmin(request, deps);
  if (!caller.ok) return caller.response;
  const ai = deps.aiSettings;
  if (!ai) return apiError(503, 'not_configured', MESSAGES_AI.unavailable);
  if (!canEditAI(caller)) return apiError(403, 'forbidden', MESSAGES_AI.view_only);
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const parsed = AISettingsPutSchema.safeParse(body.json);
  if (!parsed.success) return apiError(400, null, `Invalid request: ${zodMessage(parsed.error)}`);
  try {
    const result = await settingsService(caller.backend, ai).write(parsed.data, caller.user);
    if (!result.ok) return apiError(400, null, result.error);
    ai.invalidate();
    return ok(
      AISettingsSchema,
      await aiSettingsPayload(caller, ai, { read: result.read, warnings: result.warnings }),
    );
  } catch (e) {
    if (e instanceof SettingsTableMissingError) {
      return apiError(503, 'not_configured', SETTINGS_TABLE_NOTICE);
    }
    return failure(deps, 'AI settings save', e);
  }
}

/** Rejects after `ms`, aborting `ctrl` (a provider that ignores the signal still times out). */
function timeout(ms: number, ctrl: AbortController): { promise: Promise<never>; clear: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new Error(`No answer within ${Math.round(ms / 1000)} s.`));
    }, ms);
  });
  return { promise, clear: () => clearTimeout(timer) };
}

/**
 * POST /api/admin/ai-settings/test (ADMIN_EMAILS admins). Body `{ provider?, model? }` (default: the
 * effective config). One tiny prompt, 20 s timeout; recorded as one `ai_usage` row (endpoint 'test').
 * Always 200 once the test ran: `ok: false` with a sanitised `error` when the provider failed.
 */
export async function handleAISettingsTest(request: Request, deps: RouteDeps): Promise<Response> {
  const caller = await resolveAdmin(request, deps);
  if (!caller.ok) return caller.response;
  const ai = deps.aiSettings;
  if (!ai) return apiError(503, 'not_configured', MESSAGES_AI.unavailable);
  if (!canEditAI(caller)) return apiError(403, 'forbidden', MESSAGES_AI.view_only);
  const limited = ai.testLimiter?.check(`u:${caller.user.id}`);
  if (limited && !limited.ok) {
    return apiError(429, null, 'Too many tests. Please wait a moment and try again.', {
      'retry-after': String(limited.retryAfterSec),
    });
  }
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const parsed = AITestRequestSchema.safeParse(body.json);
  if (!parsed.success) return apiError(400, null, `Invalid request: ${zodMessage(parsed.error)}`);

  let read: AISettingsRead | null = null;
  try {
    read = await settingsService(caller.backend, ai).read();
  } catch (e) {
    if (!(e instanceof SettingsTableMissingError)) return failure(deps, 'AI settings read', e);
  }
  const config = testConfigFor(ai.env, read?.dashboard ?? null, parsed.data);
  if (config.mock) {
    const result: AITestResult = {
      ok: false,
      provider: config.chosen,
      model: config.model,
      latencyMs: 0,
      error: config.reason ?? 'The mock is active, so there is no provider to test.',
    };
    return ok(AITestResultSchema, result);
  }

  const now = ai.now ?? Date.now;
  const started = now();
  const ctrl = new AbortController();
  const limit = timeout(ai.testTimeoutMs ?? TEST_TIMEOUT_MS, ctrl);
  const meter = createUsageMeter();
  let result: AITestResult;
  try {
    const out = await Promise.race([ai.ping(config, TEST_PROMPT, ctrl.signal), limit.promise]);
    meter.add(out.usage);
    result = {
      ok: true,
      provider: config.provider,
      model: config.model,
      latencyMs: Math.max(0, Math.round(now() - started)),
      reply: sanitizeProviderError(out.text.trim() || '(empty reply)', [config.apiKey]).slice(0, 200),
    };
  } catch (e) {
    meter.add(usageFromError(e));
    result = {
      ok: false,
      provider: config.provider,
      model: config.model,
      latencyMs: Math.max(0, Math.round(now() - started)),
      error: sanitizeProviderError(e, [config.apiKey]),
    };
  } finally {
    limit.clear();
  }
  await caller.backend.recordUsage({
    userId: caller.user.id,
    endpoint: 'test',
    provider: config.provider,
    model: config.model,
    ...meter.totals,
    ok: result.ok,
  });
  return ok(AITestResultSchema, result);
}
