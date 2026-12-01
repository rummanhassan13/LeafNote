/**
 * In-memory `BackendStore` for tests and local experiments: tokens map to users, aggregates are computed
 * in JS with the same rules as the SQL functions (UTC month, zero-filled days).
 */
import type { BackendConfig } from './config';
import { createBackendServer, type BackendServerOptions } from './server';
import type {
  AdminByModelRow,
  AdminDailyRow,
  AdminUserStatsRow,
  AppSettingRecord,
  AuthUser,
  BackendServer,
  BackendStore,
  ProfileRecord,
  UsageRecord,
} from './types';
import { BackendUnavailableError, SettingsTableMissingError } from './types';

export interface MemoryUsageRow extends UsageRecord {
  createdAt: string;
}

export interface MemoryState {
  /** access token → user (+ optional expiry, ms). */
  tokens: Map<string, { user: AuthUser; expiresAt?: number }>;
  profiles: Map<string, ProfileRecord>;
  usage: MemoryUsageRow[];
  /** userId → active plant count / care event dates (ISO). */
  plants: Map<string, number>;
  careEvents: Map<string, string[]>;
  /** Paths inside the photo bucket (`<uid>/…`). */
  photos: Set<string>;
  /** Calls per method, for assertions. */
  calls: Record<string, number>;
  /** When set, every call throws `BackendUnavailableError`. */
  down: boolean;
  /** `app_settings` rows by key. */
  appSettings: Map<string, AppSettingRecord>;
  /** When set, app_settings calls throw `SettingsTableMissingError` (0002 not run). */
  settingsTableMissing: boolean;
  /** userId → email confirmed. */
  confirmed: Map<string, boolean>;
}

export interface MemoryUserSeed {
  id: string;
  email?: string | null;
  token?: string;
  displayName?: string | null;
  isAdmin?: boolean;
  aiEnabled?: boolean;
  aiMonthlyTokenLimit?: number | null;
  createdAt?: string;
  lastSeenAt?: string | null;
  plants?: number;
  /** Email confirmed in auth (default true). */
  emailConfirmed?: boolean;
}

const monthStart = (now: number) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};
const utcDay = (iso: string) => new Date(iso).toISOString().slice(0, 10);

export function createMemoryStore(
  seed: MemoryUserSeed[] = [],
  opts: { now?: () => number } = {},
): BackendStore & { state: MemoryState; addUser(u: MemoryUserSeed): void } {
  const now = opts.now ?? Date.now;
  const state: MemoryState = {
    tokens: new Map(),
    profiles: new Map(),
    usage: [],
    plants: new Map(),
    careEvents: new Map(),
    photos: new Set(),
    calls: {},
    down: false,
    appSettings: new Map(),
    settingsTableMissing: false,
    confirmed: new Map(),
  };

  function addUser(u: MemoryUserSeed) {
    const email = u.email === undefined ? `${u.id}@example.com` : u.email;
    if (u.token) state.tokens.set(u.token, { user: { id: u.id, email } });
    state.confirmed.set(u.id, u.emailConfirmed ?? true);
    state.profiles.set(u.id, {
      id: u.id,
      email,
      displayName: u.displayName ?? null,
      createdAt: u.createdAt ?? new Date(now()).toISOString(),
      lastSeenAt: u.lastSeenAt ?? null,
      isAdmin: u.isAdmin ?? false,
      aiEnabled: u.aiEnabled ?? true,
      aiMonthlyTokenLimit: u.aiMonthlyTokenLimit ?? null,
    });
    if (u.plants) state.plants.set(u.id, u.plants);
  }
  seed.forEach(addUser);

  function enter(method: string) {
    state.calls[method] = (state.calls[method] ?? 0) + 1;
    if (state.down) throw new BackendUnavailableError(`memory store is down (${method})`);
  }

  const tokensSince = (userId: string | null, since: number) =>
    state.usage
      .filter((u) => (userId === null || u.userId === userId) && Date.parse(u.createdAt) >= since)
      .reduce((s, u) => s + u.totalTokens, 0);

  return {
    state,
    addUser,

    async verifyToken(token) {
      enter('verifyToken');
      const hit = state.tokens.get(token);
      // Unknown, expired, or the auth user was deleted.
      if (!hit || !state.profiles.has(hit.user.id)) return null;
      if (hit.expiresAt !== undefined && hit.expiresAt <= now()) return null;
      return { user: { ...hit.user }, expiresAt: hit.expiresAt };
    },

    async isEmailConfirmed(userId) {
      enter('isEmailConfirmed');
      return state.confirmed.get(userId) ?? false;
    },

    async getProfile(userId) {
      enter('getProfile');
      const p = state.profiles.get(userId);
      return p ? { ...p } : null;
    },

    async touchLastSeen(userId, at) {
      enter('touchLastSeen');
      const p = state.profiles.get(userId);
      if (p) p.lastSeenAt = at.toISOString();
    },

    async tokensThisMonth(userId) {
      enter('tokensThisMonth');
      return tokensSince(userId, monthStart(now()));
    },

    async insertUsage(row) {
      enter('insertUsage');
      state.usage.push({ ...row, createdAt: new Date(now()).toISOString() });
    },

    async adminUserStats(): Promise<AdminUserStatsRow[]> {
      enter('adminUserStats');
      const since = monthStart(now());
      return [...state.profiles.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((p) => ({
          id: p.id,
          email: p.email,
          display_name: p.displayName,
          created_at: p.createdAt,
          last_seen_at: p.lastSeenAt,
          is_admin: p.isAdmin,
          ai_enabled: p.aiEnabled,
          ai_monthly_token_limit: p.aiMonthlyTokenLimit,
          plants: state.plants.get(p.id) ?? 0,
          care_events: String(state.careEvents.get(p.id)?.length ?? 0),
          ai_calls_month: state.usage.filter((u) => u.userId === p.id && Date.parse(u.createdAt) >= since)
            .length,
          tokens_month: String(tokensSince(p.id, since)),
          tokens_total: String(tokensSince(p.id, 0)),
        }));
    },

    async adminDaily(days): Promise<AdminDailyRow[]> {
      enter('adminDaily');
      const today = Date.parse(`${utcDay(new Date(now()).toISOString())}T00:00:00Z`);
      const out: AdminDailyRow[] = [];
      for (let i = Math.max(days, 1) - 1; i >= 0; i--) {
        const day = utcDay(new Date(today - i * 86_400_000).toISOString());
        const usage = state.usage.filter((u) => utcDay(u.createdAt) === day);
        const active = [...state.careEvents].filter(([, ats]) => ats.some((a) => utcDay(a) === day)).length;
        out.push({
          day,
          signups: [...state.profiles.values()].filter((p) => utcDay(p.createdAt) === day).length,
          ai_calls: usage.length,
          tokens: String(usage.reduce((s, u) => s + u.totalTokens, 0)),
          active_users: active,
        });
      }
      return out;
    },

    async adminAIByModel(): Promise<AdminByModelRow[]> {
      enter('adminAIByModel');
      const since = monthStart(now());
      const groups = new Map<string, AdminByModelRow & { tokens: number; calls: number; failures: number }>();
      for (const u of state.usage) {
        if (Date.parse(u.createdAt) < since) continue;
        const key = `${u.provider}\n${u.model}`;
        const g = groups.get(key) ?? {
          provider: u.provider,
          model: u.model,
          calls: 0,
          tokens: 0,
          failures: 0,
        };
        g.calls += 1;
        g.tokens += u.totalTokens;
        if (!u.ok) g.failures += 1;
        groups.set(key, g);
      }
      return [...groups.values()].sort((a, b) => b.tokens - a.tokens);
    },

    async updateProfileFlags(userId, patch) {
      enter('updateProfileFlags');
      const p = state.profiles.get(userId);
      if (!p) return false;
      if (patch.is_admin !== undefined) p.isAdmin = patch.is_admin;
      if (patch.ai_enabled !== undefined) p.aiEnabled = patch.ai_enabled;
      if (patch.ai_monthly_token_limit !== undefined) p.aiMonthlyTokenLimit = patch.ai_monthly_token_limit;
      return true;
    },

    async deleteUserPhotos(userId) {
      enter('deleteUserPhotos');
      let n = 0;
      for (const path of [...state.photos]) {
        if (path.startsWith(`${userId}/`)) {
          state.photos.delete(path);
          n++;
        }
      }
      return n;
    },

    async deleteAuthUser(userId) {
      enter('deleteAuthUser');
      if ([...state.photos].some((p) => p.startsWith(`${userId}/`))) {
        throw new BackendUnavailableError('user still owns storage objects');
      }
      state.profiles.delete(userId);
      state.plants.delete(userId);
      state.careEvents.delete(userId);
      state.usage = state.usage.filter((u) => u.userId !== userId);
      for (const [token, t] of state.tokens) if (t.user.id === userId) state.tokens.delete(token);
    },

    async getAppSetting(key) {
      enter('getAppSetting');
      if (state.settingsTableMissing) throw new SettingsTableMissingError();
      const row = state.appSettings.get(key);
      return row ? structuredClone(row) : null;
    },

    async putAppSetting(key, value, updatedBy) {
      enter('putAppSetting');
      if (state.settingsTableMissing) throw new SettingsTableMissingError();
      // jsonb round trip: the stored value is a copy, as it would be in Postgres.
      const row: AppSettingRecord = {
        key,
        value: JSON.parse(JSON.stringify(value ?? {})),
        updatedAt: new Date(now()).toISOString(),
        updatedBy,
      };
      state.appSettings.set(key, row);
      return structuredClone(row);
    },
  };
}

/** A `BackendServer` over a fresh memory store (tests). */
export function createMemoryBackend(
  config: Partial<BackendConfig> = {},
  seed: MemoryUserSeed[] = [],
  opts: BackendServerOptions = {},
): BackendServer & { memory: ReturnType<typeof createMemoryStore> } {
  const store = createMemoryStore(seed, { now: opts.now });
  const full: BackendConfig = {
    configured: true,
    url: 'https://example.supabase.co',
    secretKey: 'sb_secret_test',
    adminEmails: [],
    defaultMonthlyTokens: 200_000,
    requireAccount: true,
    ...config,
  };
  return { ...createBackendServer(full, store, opts), memory: store };
}
