/**
 * Bearer-token authentication for API routes. Verification is delegated to the store (Supabase
 * `auth.getClaims`), cached in memory per server instance, and bumps `profiles.last_seen_at` sparingly.
 */
import { AUTH_HEADER } from '../contract';
import type { AuthResult, BackendStore, VerifiedToken } from './types';

export const TOKEN_CACHE_MS = 60_000;
export const LAST_SEEN_INTERVAL_MS = 10 * 60_000;
const MAX_CACHE = 2_000;

/** `Authorization: Bearer <token>` → token, else null. */
export function bearerToken(headers: Headers): string | null {
  const raw = headers.get(AUTH_HEADER)?.trim();
  if (!raw) return null;
  const m = raw.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : null;
}

export interface AuthCache {
  tokens: Map<string, { verified: VerifiedToken; until: number }>;
  lastSeen: Map<string, number>;
}

export function createAuthCache(): AuthCache {
  return { tokens: new Map(), lastSeen: new Map() };
}

/** Drop everything cached for a user (e.g. after deleting the account). */
export function forgetUser(cache: AuthCache, userId: string): void {
  for (const [token, entry] of cache.tokens)
    if (entry.verified.user.id === userId) cache.tokens.delete(token);
  cache.lastSeen.delete(userId);
}

export interface AuthDeps {
  store: Pick<BackendStore, 'verifyToken' | 'touchLastSeen'> &
    Partial<Pick<BackendStore, 'isEmailConfirmed'>>;
  /** Lower-cased ADMIN_EMAILS; for these callers the email confirmation is looked up and cached. */
  adminEmails?: string[];
  cache: AuthCache;
  now?: () => number;
  log?: (message: string, error?: unknown) => void;
}

function evict(map: Map<string, unknown>) {
  // Maps iterate in insertion order: drop the oldest quarter.
  let n = Math.ceil(map.size / 4);
  for (const key of map.keys()) {
    if (n-- <= 0) break;
    map.delete(key);
  }
}

/**
 * Resolve the caller. No/invalid/expired token → `{ user: null }`.
 * Throws `BackendUnavailableError` when the token can't be checked (Supabase unreachable).
 */
export async function authenticate(request: Request, deps: AuthDeps): Promise<AuthResult> {
  const token = bearerToken(request.headers);
  if (!token) return { user: null };
  const now = (deps.now ?? Date.now)();
  const { cache } = deps;

  let verified: VerifiedToken | null;
  const hit = cache.tokens.get(token);
  if (hit && hit.until > now) {
    verified = hit.verified;
  } else {
    if (hit) cache.tokens.delete(token);
    verified = await deps.store.verifyToken(token);
    if (verified) {
      const email = verified.user.email?.trim().toLowerCase();
      if (email && deps.adminEmails?.includes(email)) {
        let confirmed = false;
        try {
          confirmed = (await deps.store.isEmailConfirmed?.(verified.user.id)) ?? false;
        } catch (e) {
          (deps.log ?? console.warn)(
            '[backend] email confirmation check failed',
            e instanceof Error ? e.message : e,
          );
        }
        verified = { ...verified, user: { ...verified.user, emailConfirmed: confirmed } };
      }
      const until = Math.min(now + TOKEN_CACHE_MS, verified.expiresAt ?? Infinity);
      if (until > now) {
        if (cache.tokens.size >= MAX_CACHE) evict(cache.tokens);
        cache.tokens.set(token, { verified, until });
      }
    }
  }
  if (!verified || (verified.expiresAt !== undefined && verified.expiresAt <= now)) return { user: null };

  const { user } = verified;
  const seen = cache.lastSeen.get(user.id);
  if (seen === undefined || now - seen >= LAST_SEEN_INTERVAL_MS) {
    if (cache.lastSeen.size >= MAX_CACHE) evict(cache.lastSeen);
    cache.lastSeen.set(user.id, now);
    try {
      await deps.store.touchLastSeen(user.id, new Date(now));
    } catch (e) {
      (deps.log ?? console.warn)('[backend] last_seen_at update failed', e instanceof Error ? e.message : e);
    }
  }
  return { user: { ...user } };
}
