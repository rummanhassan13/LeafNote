/** Pure copy helpers for the account surfaces (unit-tested). */
import type { ApiErrorCode, MeResponse } from '@/backend/contract';
import type { SyncStatus } from '@/data/syncRepo';

const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} waiting`;

export function relativeTime(iso: string, nowMs: number): string {
  const diff = Math.max(0, nowMs - new Date(iso).getTime());
  if (diff < 60_000) return 'just now';
  const min = Math.round(diff / 60_000);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** "Synced · just now", "Offline — 3 changes waiting", … */
export function syncLabel(sync: SyncStatus, nowMs: number): string {
  switch (sync.phase) {
    case 'pulling':
    case 'pushing':
      return 'Syncing…';
    case 'needsChoice':
      return 'Waiting for your choice';
    case 'offline':
      return sync.pending ? `Offline — ${changes(sync.pending)}` : 'Offline';
    case 'error':
      return sync.pending ? `Couldn’t sync — ${changes(sync.pending)}` : 'Couldn’t sync';
    case 'stopped':
      return 'Not syncing';
    default:
      if (sync.pending) return changes(sync.pending);
      return sync.lastSyncedAt ? `Synced · ${relativeTime(sync.lastSyncedAt, nowMs)}` : 'Synced';
  }
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 100_000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

/** The "AI this month" line: usage, or why AI is off. */
export function aiUsageLabel(
  me: MeResponse | null,
  notice: ApiErrorCode | null,
): { value: string; tone: 'normal' | 'warn' } {
  if (me && !me.ai.enabled) return { value: 'AI is turned off for your account', tone: 'warn' };
  if (!me && notice === 'ai_disabled') return { value: 'AI is turned off for your account', tone: 'warn' };
  if (me && me.ai.monthlyLimit > 0 && me.ai.tokensThisMonth >= me.ai.monthlyLimit)
    return { value: 'This month’s AI allowance is used up', tone: 'warn' };
  if (me && me.ai.monthlyLimit === 0) return { value: 'No AI allowance on your account', tone: 'warn' };
  if (!me && notice === 'quota_exceeded')
    return { value: 'This month’s AI allowance is used up', tone: 'warn' };
  if (!me) return { value: 'Not available', tone: 'normal' };
  return {
    value: `${formatTokens(me.ai.tokensThisMonth)} of ${formatTokens(me.ai.monthlyLimit)} tokens`,
    tone: 'normal',
  };
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export const MIN_PASSWORD = 8;

/** Web only: the error Supabase appends to an expired/invalid email link (`#error_description=…`). */
export function authLinkError(href: string): string | null {
  const q = href.includes('#') ? href.slice(href.indexOf('#') + 1) : (href.split('?')[1] ?? '');
  const params = new URLSearchParams(q);
  const code = params.get('error_code');
  const desc = params.get('error_description');
  if (!code && !desc) return null;
  if (code === 'otp_expired') return 'That link has expired or was already used. Ask for a new one.';
  return desc ? desc.replace(/\+/g, ' ') : 'That link didn’t work. Ask for a new one.';
}
