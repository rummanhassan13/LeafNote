/** In-memory sliding-window rate limiter keyed by device id (per server instance). */

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  /** Seconds until the next request would be allowed (0 when ok). */
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
  reset(): void;
}

export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const hits = new Map<string, number[]>();
  const maxKeys = opts.maxKeys ?? 10_000;

  function prune(now: number) {
    for (const [k, list] of hits) {
      if (!list.length || list[list.length - 1] <= now - opts.windowMs) hits.delete(k);
    }
  }

  return {
    check(key, now = Date.now()) {
      const cutoff = now - opts.windowMs;
      const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
      if (list.length >= opts.limit) {
        hits.set(key, list);
        return {
          ok: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((list[0] + opts.windowMs - now) / 1000)),
        };
      }
      list.push(now);
      hits.set(key, list);
      if (hits.size > maxKeys) prune(now);
      return { ok: true, remaining: opts.limit - list.length, retryAfterSec: 0 };
    },
    reset() {
      hits.clear();
    },
  };
}

export type RateBucket = 'chat' | 'identify' | 'profile' | 'brief' | 'alertCopy';

const TEN_MIN = 10 * 60 * 1000;

export const RATE_LIMITS: Record<RateBucket, { limit: number; windowMs: number }> = {
  chat: { limit: 30, windowMs: TEN_MIN },
  identify: { limit: 20, windowMs: TEN_MIN },
  profile: { limit: 20, windowMs: TEN_MIN },
  brief: { limit: 30, windowMs: TEN_MIN },
  alertCopy: { limit: 30, windowMs: TEN_MIN },
};

export type RateLimiters = Record<RateBucket, RateLimiter>;

export function createRateLimiters(): RateLimiters {
  return {
    chat: createRateLimiter(RATE_LIMITS.chat),
    identify: createRateLimiter(RATE_LIMITS.identify),
    profile: createRateLimiter(RATE_LIMITS.profile),
    brief: createRateLimiter(RATE_LIMITS.brief),
    alertCopy: createRateLimiter(RATE_LIMITS.alertCopy),
  };
}

/** Device id from `x-device-id` (sanitized), else the first forwarded IP, else a shared bucket. */
export function rateLimitKey(headers: Headers): string {
  const device = headers.get('x-device-id')?.trim();
  if (device && /^[A-Za-z0-9_-]{4,128}$/.test(device)) return `d:${device}`;
  const ip = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return ip ? `ip:${ip}` : 'anonymous';
}
