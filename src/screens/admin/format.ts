/** Pure formatting and sorting helpers for the admin dashboard. */
import type { AdminUser } from '@/backend/contract';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY = 86_400_000;

/** 1,284 under 10,000; 12.9K; 4.2M. */
export function compact(n: number): string {
  const abs = Math.abs(n);
  if (abs < 10_000) return Math.round(n).toLocaleString('en-US');
  if (abs < 1_000_000) return `${trim(n / 1_000)}K`;
  return `${trim(n / 1_000_000)}M`;
}

function trim(v: number): string {
  const fixed = Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1);
  return fixed.replace(/\.0$/, '');
}

/** Full number with thousands separators. */
export function full(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** "12 Nov 2026" (UTC). */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Tue 24 Nov" for a YYYY-MM-DD day. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS[date.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

/** "24 Nov" for a YYYY-MM-DD day. */
export function dayShort(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "just now", "3 h ago", "yesterday", "5 days ago", else a date. `now` is explicit (determinism). */
export function relative(iso: string | null, now: string): string {
  if (!iso) return 'Never';
  const t = new Date(iso).getTime();
  const n = new Date(now).getTime();
  if (Number.isNaN(t) || Number.isNaN(n)) return '—';
  const diff = Math.max(0, n - t);
  if (diff < 60 * 60_000) return 'Just now';
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)} h ago`;
  const days = Math.floor(diff / DAY);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return shortDate(iso);
}

/** "09:30 UTC" for an instant. */
export function timeUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

export function displayName(u: Pick<AdminUser, 'displayName' | 'email' | 'id'>): string {
  return u.displayName?.trim() || u.email?.split('@')[0] || `User ${u.id.slice(0, 6)}`;
}

/** Effective monthly allowance: the user's limit or the server default. */
export function allowanceFor(u: Pick<AdminUser, 'aiMonthlyTokenLimit'>, defaultTokens: number): number {
  return u.aiMonthlyTokenLimit ?? defaultTokens;
}

/** Share of the allowance used (0…∞). An allowance of 0 counts any use as over. */
export function usageRatio(tokens: number, allowance: number): number {
  if (allowance <= 0) return tokens > 0 ? Infinity : 0;
  return tokens / allowance;
}

export const NEAR_LIMIT = 0.8;

export type UserSort = 'joined' | 'lastSeen' | 'tokens';

/** Case-insensitive search over email and name, then sort (newest / most recent / most tokens first). */
export function filterAndSortUsers(users: readonly AdminUser[], query: string, sort: UserSort): AdminUser[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? users.filter(
        (u) =>
          (u.email ?? '').toLowerCase().includes(q) || (u.displayName ?? '').toLowerCase().includes(q),
      )
    : [...users];
  const time = (iso: string | null) => (iso ? new Date(iso).getTime() || 0 : 0);
  const by: Record<UserSort, (a: AdminUser, b: AdminUser) => number> = {
    joined: (a, b) => time(b.createdAt) - time(a.createdAt),
    lastSeen: (a, b) => time(b.lastSeenAt) - time(a.lastSeenAt),
    tokens: (a, b) => b.tokensMonth - a.tokensMonth,
  };
  return filtered.sort((a, b) => by[sort](a, b) || a.id.localeCompare(b.id));
}

/** Rounded "nice" axis maximum and ticks (0 plus 2–4 steps). */
export function niceTicks(max: number, target = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}
