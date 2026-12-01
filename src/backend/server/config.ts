/**
 * Server-side backend (Supabase) configuration from env. Pure: no Supabase import here.
 * Missing URL or secret key → `configured: false`, and every route behaves as the local-only prototype.
 */
import { DEFAULT_MONTHLY_TOKENS, SERVER_ENV } from '../contract';

export interface BackendConfig {
  configured: boolean;
  url: string;
  /** Secret key (`sb_secret_…`) or the legacy service_role JWT. Server only. */
  secretKey: string;
  /** Lower-cased, trimmed. */
  adminEmails: string[];
  defaultMonthlyTokens: number;
  /** Real AI calls need a signed-in account (default true when configured). */
  requireAccount: boolean;
}

type Env = Record<string, string | undefined>;

const FALSE = new Set(['false', '0', 'no', 'off']);

export function parseAdminEmails(raw: string | undefined): string[] {
  return [
    ...new Set(
      (raw ?? '')
        .split(/[,;\s]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@')),
    ),
  ];
}

function parseTokens(raw: string | undefined): number {
  const n = Number((raw ?? '').replace(/[_\s]/g, ''));
  return raw?.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_MONTHLY_TOKENS;
}

export function resolveBackendConfig(env: Env = process.env): BackendConfig {
  const url = (env[SERVER_ENV.url] ?? '').trim().replace(/\/+$/, '');
  const secretKey = (env[SERVER_ENV.secretKey] || env[SERVER_ENV.legacyServiceRoleKey] || '').trim();
  const configured = Boolean(url && secretKey && /^https?:\/\//.test(url));
  const requireRaw = (env[SERVER_ENV.requireAccount] ?? '').trim().toLowerCase();
  return {
    configured,
    url: configured ? url : '',
    secretKey: configured ? secretKey : '',
    adminEmails: parseAdminEmails(env[SERVER_ENV.adminEmails]),
    defaultMonthlyTokens: parseTokens(env[SERVER_ENV.defaultMonthlyTokens]),
    requireAccount: configured && !FALSE.has(requireRaw),
  };
}
