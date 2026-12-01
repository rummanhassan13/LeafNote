/** JSON response helpers shared by the account routes and the AI handlers. */
import type { ApiErrorCode } from '../contract';

export const NO_STORE = { 'cache-control': 'no-store' } as const;

/** `{ error, code }` with `cache-control: no-store`. */
export function apiError(
  status: number,
  code: ApiErrorCode | null,
  error: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(code ? { error, code } : { error }, { status, headers: { ...NO_STORE, ...headers } });
}

export const MESSAGES = {
  auth_required: 'Sign in to use this feature.',
  ai_disabled: 'AI features are turned off for this account.',
  quota_exceeded: "You've used this month's AI allowance. It resets on the 1st (UTC).",
  forbidden: 'Admins only.',
  not_configured: 'Accounts are not set up on this server.',
  unavailable: 'The account service is unavailable. Please try again shortly.',
} as const;
