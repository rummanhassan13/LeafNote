/**
 * `createBackendServer(config, store)`: the account rules on top of any `BackendStore` (Supabase in
 * production, `createMemoryStore` in tests). Framework-free; no Supabase import.
 */
import type { AdminDay, AdminStats, AdminUser, AdminUserPatch } from '../contract';
import { getAIAccess, isAdmin, isEnvAdmin } from './access';
import { authenticate, createAuthCache, forgetUser } from './auth';
import type { BackendConfig } from './config';
import type {
  AdminByModelRow,
  AdminDailyRow,
  AdminUserStatsRow,
  BackendServer,
  BackendStore,
  ProfileFlagsPatch,
} from './types';
import { recordUsage } from './usage';

const DAY_MS = 86_400_000;
export const MAX_STATS_DAYS = 365;

/** bigint columns arrive as numbers or strings; anything else → 0. */
export function toInt(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

const iso = (value: string | null): string | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
};

export function mapAdminUser(row: AdminUserStatsRow, config: Pick<BackendConfig, 'adminEmails'>): AdminUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: iso(row.created_at) ?? row.created_at,
    lastSeenAt: iso(row.last_seen_at),
    // Effective admin (flag or ADMIN_EMAILS), so the dashboard shows who can actually get in.
    isAdmin: Boolean(row.is_admin) || isEnvAdmin(row.email, config),
    aiEnabled: Boolean(row.ai_enabled),
    aiMonthlyTokenLimit: row.ai_monthly_token_limit == null ? null : toInt(row.ai_monthly_token_limit),
    plants: toInt(row.plants),
    careEvents: toInt(row.care_events),
    aiCallsMonth: toInt(row.ai_calls_month),
    tokensMonth: toInt(row.tokens_month),
    tokensTotal: toInt(row.tokens_total),
  };
}

export function mapAdminDay(row: AdminDailyRow): AdminDay {
  return {
    day: String(row.day).slice(0, 10),
    signups: toInt(row.signups),
    aiCalls: toInt(row.ai_calls),
    tokens: toInt(row.tokens),
    activeUsers: toInt(row.active_users),
  };
}

export function mapByModel(row: AdminByModelRow): AdminStats['byModel'][number] {
  return {
    provider: row.provider,
    model: row.model,
    calls: toInt(row.calls),
    tokens: toInt(row.tokens),
    failures: toInt(row.failures),
  };
}

export function clampDays(raw: unknown, fallback = 30): number {
  const n = typeof raw === 'string' && raw.trim() ? Number(raw) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_STATS_DAYS, Math.max(1, Math.trunc(n)));
}

export interface BackendServerOptions {
  now?: () => number;
  log?: (message: string, error?: unknown) => void;
}

export function createBackendServer(
  config: BackendConfig,
  store: BackendStore,
  opts: BackendServerOptions = {},
): BackendServer {
  const now = opts.now ?? Date.now;
  const cache = createAuthCache();
  const log = opts.log;

  return {
    config,
    store,

    authenticate: (request) =>
      authenticate(request, { store, cache, now, log, adminEmails: config.adminEmails }),

    getProfile: (userId) => store.getProfile(userId),

    isAdmin: (user, profile) => isAdmin(user, profile, config),

    getAIAccess: (userId, profile) => getAIAccess(userId, { store, config, profile }),

    recordUsage: (usage) => recordUsage(usage, { store, log }),

    async adminStats({ days, ai }) {
      const span = clampDays(days);
      const [rows, dailyRows, modelRows] = await Promise.all([
        store.adminUserStats(),
        store.adminDaily(Math.max(span, 7)),
        store.adminAIByModel(),
      ]);
      const t = now();
      const users = rows.map((r) => mapAdminUser(r, config));
      const allDays = dailyRows.map(mapAdminDay).sort((a, b) => a.day.localeCompare(b.day));
      const byModel = modelRows.map(mapByModel);
      const weekAgo = t - 7 * DAY_MS;
      const since = (s: string | null) => (s ? Date.parse(s) >= weekAgo : false);
      // Distinct users seen by the API in 7 days; per-day active counts can only give a lower bound,
      // so take whichever is larger (see DECISIONS.md).
      const seen7d = users.filter((u) => since(u.lastSeenAt)).length;
      const dailyPeak7d = Math.max(0, ...allDays.slice(-7).map((d) => d.activeUsers));
      return {
        generatedAt: new Date(t).toISOString(),
        totals: {
          users: users.length,
          newUsers7d: users.filter((u) => since(u.createdAt)).length,
          activeUsers7d: Math.max(seen7d, dailyPeak7d),
          plants: users.reduce((s, u) => s + u.plants, 0),
          // From ai_usage directly, so calls without an account (AI_REQUIRE_ACCOUNT=false) count too.
          aiCallsMonth: byModel.reduce((s, m) => s + m.calls, 0),
          tokensMonth: byModel.reduce((s, m) => s + m.tokens, 0),
        },
        ai,
        daily: allDays.slice(-span),
        byModel,
        users,
      };
    },

    async patchUser(actor, userId, patch: AdminUserPatch) {
      if (patch.isAdmin === false && userId === actor.id) {
        return {
          ok: false,
          status: 403,
          code: 'forbidden',
          error: "You can't remove your own admin access. Ask another admin.",
        };
      }
      const target = await store.getProfile(userId);
      if (!target) return { ok: false, status: 404, error: 'No such user.' };
      if (patch.isAdmin === false && isEnvAdmin(target.email, config)) {
        return {
          ok: false,
          status: 403,
          code: 'forbidden',
          error: 'This admin is listed in ADMIN_EMAILS; remove them there.',
        };
      }
      const flags: ProfileFlagsPatch = {};
      if (patch.aiEnabled !== undefined) flags.ai_enabled = patch.aiEnabled;
      if (patch.aiMonthlyTokenLimit !== undefined) flags.ai_monthly_token_limit = patch.aiMonthlyTokenLimit;
      if (patch.isAdmin !== undefined) flags.is_admin = patch.isAdmin;
      if (!(await store.updateProfileFlags(userId, flags))) {
        return { ok: false, status: 404, error: 'No such user.' };
      }
      const row = (await store.adminUserStats()).find((r) => r.id === userId);
      if (!row) return { ok: false, status: 404, error: 'No such user.' };
      return { ok: true, user: mapAdminUser(row, config) };
    },

    async deleteAccount(userId) {
      // Photos first: Supabase refuses to delete a user who still owns storage objects.
      await store.deleteUserPhotos(userId);
      await store.deleteAuthUser(userId);
      forgetUser(cache, userId);
    },
  };
}
