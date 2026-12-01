/** Admin and AI-access rules (pure decisions + one store read). */
import type { ApiErrorCode } from '../contract';
import type { BackendConfig } from './config';
import type { AIAccess, AuthUser, BackendStore, ProfileRecord } from './types';

/**
 * Admin = profiles.is_admin, OR the caller's *confirmed* email is listed in ADMIN_EMAILS (case-insensitive).
 * Requiring confirmation stops someone signing up with an owner's address before the owner does.
 */
export function isAdmin(
  user: Pick<AuthUser, 'email' | 'emailConfirmed'> | null,
  profile: Pick<ProfileRecord, 'isAdmin' | 'email'> | null,
  config: Pick<BackendConfig, 'adminEmails'>,
): boolean {
  if (profile?.isAdmin) return true;
  return isConfirmedEnvAdmin(user, config);
}

/** ADMIN_EMAILS match on the caller's token email, only when that email is confirmed. */
export function isConfirmedEnvAdmin(
  user: Pick<AuthUser, 'email' | 'emailConfirmed'> | null,
  config: Pick<BackendConfig, 'adminEmails'>,
): boolean {
  return Boolean(user && user.emailConfirmed === true && isEnvAdmin(user.email, config));
}

export function isEnvAdmin(
  email: string | null | undefined,
  config: Pick<BackendConfig, 'adminEmails'>,
): boolean {
  const e = email?.trim().toLowerCase();
  return Boolean(e && config.adminEmails.includes(e));
}

export function effectiveMonthlyLimit(
  profile: Pick<ProfileRecord, 'aiMonthlyTokenLimit'>,
  config: Pick<BackendConfig, 'defaultMonthlyTokens'>,
): number {
  return profile.aiMonthlyTokenLimit ?? config.defaultMonthlyTokens;
}

/** null when the profile is missing (account deleted or not provisioned). */
export async function getAIAccess(
  userId: string,
  deps: {
    store: Pick<BackendStore, 'getProfile' | 'tokensThisMonth'>;
    config: Pick<BackendConfig, 'defaultMonthlyTokens'>;
    profile?: ProfileRecord | null;
  },
): Promise<AIAccess | null> {
  const profile = deps.profile !== undefined ? deps.profile : await deps.store.getProfile(userId);
  if (!profile) return null;
  const tokensThisMonth = Math.max(0, Math.floor(await deps.store.tokensThisMonth(userId)));
  return {
    enabled: profile.aiEnabled,
    tokensThisMonth,
    monthlyLimit: effectiveMonthlyLimit(profile, deps.config),
  };
}

/** The gate for a real-LLM call: null = allowed. A limit of 0 means "no AI". */
export function aiAccessError(
  access: AIAccess,
): Extract<ApiErrorCode, 'ai_disabled' | 'quota_exceeded'> | null {
  if (!access.enabled) return 'ai_disabled';
  if (access.tokensThisMonth >= access.monthlyLimit) return 'quota_exceeded';
  return null;
}
