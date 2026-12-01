/** Admin and AI-access rules (pure decisions + one store read). */
import type { ApiErrorCode } from '../contract';
import type { BackendConfig } from './config';
import type { AIAccess, AuthUser, BackendStore, ProfileRecord } from './types';

/** Admin = email listed in ADMIN_EMAILS (case-insensitive) OR profiles.is_admin. */
export function isAdmin(
  user: Pick<AuthUser, 'email'> | null,
  profile: Pick<ProfileRecord, 'isAdmin' | 'email'> | null,
  config: Pick<BackendConfig, 'adminEmails'>,
): boolean {
  if (profile?.isAdmin) return true;
  return isEnvAdmin(user?.email ?? profile?.email ?? null, config);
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
