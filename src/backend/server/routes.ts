/**
 * Framework-free handlers for the account routes (`app/api/me`, `account`, `admin/stats`,
 * `admin/users/[id]`). Every response is JSON with `cache-control: no-store`; errors are `{ error, code }`.
 */
import type { z } from 'zod';

import {
  AdminStatsSchema,
  AdminUserPatchSchema,
  AdminUserSchema,
  DeleteAccountResponseSchema,
  MeResponseSchema,
  type AdminStats,
} from '../contract';
import { apiError, MESSAGES, NO_STORE } from './http';
import { clampDays } from './server';
import {
  BackendUnavailableError,
  type AuthUser,
  type BackendServer,
  type ProfileRecord,
} from './types';

export interface RouteDeps {
  /** null when SUPABASE_URL / secret key are missing. */
  backend: BackendServer | null;
  /** Active AI configuration (no keys are read from it). */
  aiConfig: () => { provider: string; model: string; mock: boolean };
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
    const { provider, model, mock } = deps.aiConfig();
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
