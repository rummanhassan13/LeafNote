/**
 * `BackendStore` on Supabase with the service-role client. Every Postgres/Storage/Auth failure other
 * than "not found" or "invalid token" becomes `BackendUnavailableError` (→ 503 at the route).
 */
import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';

import { PHOTO_BUCKET, TABLES } from '../contract';
import type {
  AdminByModelRow,
  AdminDailyRow,
  AdminUserStatsRow,
  AppSettingRecord,
  BackendStore,
  ProfileRecord,
  VerifiedToken,
} from './types';
import { BackendUnavailableError, SettingsTableMissingError } from './types';

const PROFILE_COLUMNS =
  'id, email, display_name, created_at, last_seen_at, is_admin, ai_enabled, ai_monthly_token_limit';
const PAGE = 1000;

interface ProfileRow {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_seen_at: string | null;
  is_admin: boolean;
  ai_enabled: boolean;
  ai_monthly_token_limit: number | null;
}

function unavailable(what: string, error: unknown): never {
  const message =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
  throw new BackendUnavailableError(`Supabase ${what} failed: ${message}`, { cause: error });
}

function mapProfile(row: ProfileRow): ProfileRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    isAdmin: Boolean(row.is_admin),
    aiEnabled: Boolean(row.ai_enabled),
    aiMonthlyTokenLimit: row.ai_monthly_token_limit,
  };
}

interface AppSettingRow {
  key: string;
  value: unknown;
  updated_at: string;
  updated_by: string | null;
}

const APP_SETTING_COLUMNS = 'key, value, updated_at, updated_by';

const mapAppSetting = (row: AppSettingRow): AppSettingRecord => ({
  key: row.key,
  value: row.value,
  updatedAt: row.updated_at,
  updatedBy: row.updated_by,
});

/** Postgres "undefined table" or PostgREST "table not in the schema cache" (0002 not run yet). */
export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String(error.code) : '';
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = 'message' in error ? String(error.message) : '';
  return /app_settings/.test(message) && /does not exist|could not find/i.test(message);
}

function settingsFailure(what: string, error: unknown): never {
  if (isMissingTableError(error)) throw new SettingsTableMissingError({ cause: error });
  unavailable(what, error);
}

function statusOf(error: unknown): number {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    ? error.status
    : 0;
}

export function createSupabaseStore(client: () => SupabaseClient): BackendStore {
  async function selectProfile(userId: string): Promise<ProfileRecord | null> {
    const { data, error } = await client()
      .from(TABLES.profiles)
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .maybeSingle<ProfileRow>();
    if (error) unavailable('profile read', error);
    return data ? mapProfile(data) : null;
  }

  async function rpcAll<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client()
        .rpc(fn, args)
        .range(from, from + PAGE - 1);
      if (error) unavailable(fn, error);
      const rows = (data ?? []) as T[];
      out.push(...rows);
      if (rows.length < PAGE) return out;
    }
  }

  return {
    async verifyToken(token): Promise<VerifiedToken | null> {
      let result: Awaited<ReturnType<SupabaseClient['auth']['getClaims']>>;
      try {
        result = await client().auth.getClaims(token);
      } catch (e) {
        unavailable('token check', e);
      }
      const { data, error } = result;
      if (error) {
        if (isAuthRetryableFetchError(error) || statusOf(error) >= 500) unavailable('token check', error);
        return null;
      }
      const claims = data?.claims;
      if (!claims?.sub || claims.role !== 'authenticated' || claims.is_anonymous === true) return null;
      return {
        user: {
          id: claims.sub,
          email: typeof claims.email === 'string' && claims.email ? claims.email : null,
        },
        expiresAt: typeof claims.exp === 'number' ? claims.exp * 1000 : undefined,
      };
    },

    async isEmailConfirmed(userId) {
      const { data, error } = await client().auth.admin.getUserById(userId);
      if (error) {
        if (isAuthRetryableFetchError(error) || statusOf(error) >= 500) unavailable('email check', error);
        return false;
      }
      return Boolean(data?.user?.email_confirmed_at);
    },

    async getProfile(userId) {
      const existing = await selectProfile(userId);
      if (existing) return existing;
      // Users created before the migration ran have no profile row: provision it if the auth user exists.
      const { data, error } = await client().auth.admin.getUserById(userId);
      if (error) {
        const status = statusOf(error);
        if (status === 404 || status === 400 || status === 403) return null;
        unavailable('user lookup', error);
      }
      if (!data?.user) return null;
      const meta = data.user.user_metadata as Record<string, unknown> | undefined;
      const displayName =
        typeof meta?.display_name === 'string' && meta.display_name ? meta.display_name : null;
      const { error: insertError } = await client()
        .from(TABLES.profiles)
        .upsert(
          { id: userId, email: data.user.email ?? null, display_name: displayName },
          { onConflict: 'id', ignoreDuplicates: true },
        );
      if (insertError) unavailable('profile provisioning', insertError);
      return selectProfile(userId);
    },

    async touchLastSeen(userId, at) {
      const { error } = await client()
        .from(TABLES.profiles)
        .update({ last_seen_at: at.toISOString() })
        .eq('id', userId);
      if (error) unavailable('last_seen_at update', error);
    },

    async tokensThisMonth(userId) {
      const { data, error } = await client().rpc('ai_tokens_this_month', { p_user: userId });
      if (error) unavailable('ai_tokens_this_month', error);
      const n = Number(data ?? 0);
      return Number.isFinite(n) ? n : 0;
    },

    async insertUsage(row) {
      const { error } = await client().from(TABLES.aiUsage).insert({
        user_id: row.userId,
        endpoint: row.endpoint,
        provider: row.provider,
        model: row.model,
        input_tokens: row.inputTokens,
        output_tokens: row.outputTokens,
        total_tokens: row.totalTokens,
        ok: row.ok,
      });
      if (error) unavailable('ai_usage insert', error);
    },

    adminUserStats: () => rpcAll<AdminUserStatsRow>('admin_user_stats'),

    adminDaily: (days) => rpcAll<AdminDailyRow>('admin_daily', { p_days: days }),

    adminAIByModel: () => rpcAll<AdminByModelRow>('admin_ai_by_model'),

    async updateProfileFlags(userId, patch) {
      const { data, error } = await client()
        .from(TABLES.profiles)
        .update(patch)
        .eq('id', userId)
        .select('id');
      if (error) unavailable('profile update', error);
      return (data ?? []).length > 0;
    },

    async deleteUserPhotos(userId) {
      const bucket = client().storage.from(PHOTO_BUCKET);
      const files: string[] = [];
      const walk = async (prefix: string, depth: number): Promise<void> => {
        for (let offset = 0; ; offset += PAGE) {
          const { data, error } = await bucket.list(prefix, { limit: PAGE, offset });
          if (error) unavailable('photo listing', error);
          const items = data ?? [];
          for (const item of items) {
            const path = `${prefix}/${item.name}`;
            // Folders have no id; recurse (bounded) into them.
            if (item.id === null) {
              if (depth < 5) await walk(path, depth + 1);
            } else files.push(path);
          }
          if (items.length < PAGE) return;
        }
      };
      await walk(userId, 0);
      for (let i = 0; i < files.length; i += PAGE) {
        const { error } = await bucket.remove(files.slice(i, i + PAGE));
        if (error) unavailable('photo removal', error);
      }
      return files.length;
    },

    async deleteAuthUser(userId) {
      const { error } = await client().auth.admin.deleteUser(userId);
      if (error && statusOf(error) !== 404) unavailable('user deletion', error);
    },

    async getAppSetting(key) {
      const { data, error } = await client()
        .from(TABLES.appSettings)
        .select(APP_SETTING_COLUMNS)
        .eq('key', key)
        .maybeSingle<AppSettingRow>();
      if (error) settingsFailure('settings read', error);
      return data ? mapAppSetting(data) : null;
    },

    async putAppSetting(key, value, updatedBy) {
      const { data, error } = await client()
        .from(TABLES.appSettings)
        .upsert({ key, value, updated_by: updatedBy }, { onConflict: 'key' })
        .select(APP_SETTING_COLUMNS)
        .single<AppSettingRow>();
      if (error) settingsFailure('settings write', error);
      return mapAppSetting(data);
    },
  };
}
