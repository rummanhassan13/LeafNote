/**
 * Server-side backend types. `BackendStore` is the thin data-access layer (Supabase in production,
 * in-memory in tests); `BackendServer` adds caching and the access rules on top of any store.
 */
import type { AdminStats, AdminUser, AdminUserPatch } from '../contract';
import type { BackendConfig } from './config';

export interface AuthUser {
  id: string;
  email: string | null;
  /**
   * Whether the email is confirmed in Supabase Auth. Only looked up for emails listed in ADMIN_EMAILS
   * (undefined otherwise): env-admin rights require a confirmed email.
   */
  emailConfirmed?: boolean;
}

export interface AuthResult {
  user: AuthUser | null;
}

/** A verified access token. `expiresAt` (ms) bounds how long the verification may be cached. */
export interface VerifiedToken {
  user: AuthUser;
  expiresAt?: number;
}

export interface ProfileRecord {
  id: string;
  email: string | null;
  displayName: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  isAdmin: boolean;
  aiEnabled: boolean;
  /** null = server default. */
  aiMonthlyTokenLimit: number | null;
}

export interface AIAccess {
  enabled: boolean;
  tokensThisMonth: number;
  /** Effective allowance: the profile's limit, else the server default. */
  monthlyLimit: number;
}

/** `test` = the dashboard's "Test connection" (needs 0003_ai_usage_test_endpoint.sql). */
export type AIEndpoint = 'identify' | 'profile' | 'brief' | 'alert-copy' | 'chat' | 'test';

export interface UsageRecord {
  userId: string | null;
  endpoint: AIEndpoint;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  ok: boolean;
}

/** Row of `admin_user_stats()`; PostgREST may return bigint columns as numbers or strings. */
export interface AdminUserStatsRow {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_seen_at: string | null;
  is_admin: boolean;
  ai_enabled: boolean;
  ai_monthly_token_limit: number | null;
  plants: number | string;
  care_events: number | string;
  ai_calls_month: number | string;
  tokens_month: number | string;
  tokens_total: number | string;
}

export interface AdminDailyRow {
  day: string;
  signups: number | string;
  ai_calls: number | string;
  tokens: number | string;
  active_users: number | string;
}

export interface AdminByModelRow {
  provider: string;
  model: string;
  calls: number | string;
  tokens: number | string;
  failures: number | string;
}

export interface ProfileFlagsPatch {
  is_admin?: boolean;
  ai_enabled?: boolean;
  ai_monthly_token_limit?: number | null;
}

/** Thrown when Supabase can't be reached or answers with a server error (→ 503). */
export class BackendUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BackendUnavailableError';
  }
}

/** A row of `app_settings` (server-only table, 0002_app_settings.sql). */
export interface AppSettingRecord {
  key: string;
  value: unknown;
  updatedAt: string;
  /** auth user id of the admin who saved it (null once that account is deleted). */
  updatedBy: string | null;
}

/** Thrown when `app_settings` doesn't exist yet (0002_app_settings.sql not run). */
export class SettingsTableMissingError extends BackendUnavailableError {
  constructor(options?: { cause?: unknown }) {
    super('The app_settings table is missing: run supabase/migrations/0002_app_settings.sql.', options);
    this.name = 'SettingsTableMissingError';
  }
}

/** Data access. Implementations may throw `BackendUnavailableError`; "not found" is `null`/`false`. */
export interface BackendStore {
  /** Verify a Supabase access token. Invalid/expired → null; unreachable → throws. */
  verifyToken(token: string): Promise<VerifiedToken | null>;
  getProfile(userId: string): Promise<ProfileRecord | null>;
  /** True when the auth user's email is confirmed (`email_confirmed_at` set). */
  isEmailConfirmed(userId: string): Promise<boolean>;
  touchLastSeen(userId: string, at: Date): Promise<void>;
  tokensThisMonth(userId: string): Promise<number>;
  insertUsage(row: UsageRecord): Promise<void>;
  adminUserStats(): Promise<AdminUserStatsRow[]>;
  adminDaily(days: number): Promise<AdminDailyRow[]>;
  adminAIByModel(): Promise<AdminByModelRow[]>;
  /** false when no such profile. */
  updateProfileFlags(userId: string, patch: ProfileFlagsPatch): Promise<boolean>;
  /** Removes every object under `plant-photos/<userId>/`; returns the count. */
  deleteUserPhotos(userId: string): Promise<number>;
  /** Deletes the auth user; every user row cascades. */
  deleteAuthUser(userId: string): Promise<void>;
  /** null when no row. Throws `SettingsTableMissingError` before 0002 is applied. */
  getAppSetting(key: string): Promise<AppSettingRecord | null>;
  /** Upsert; returns the stored row. */
  putAppSetting(key: string, value: unknown, updatedBy: string | null): Promise<AppSettingRecord>;
}

export type AdminPatchResult =
  { ok: true; user: AdminUser } | { ok: false; status: 400 | 403 | 404; error: string; code?: 'forbidden' };

export interface BackendServer {
  readonly config: BackendConfig;
  readonly store: BackendStore;
  /** Verifies `Authorization: Bearer <token>` (cached ~60 s); bumps last_seen_at at most every 10 min. */
  authenticate(request: Request): Promise<AuthResult>;
  getProfile(userId: string): Promise<ProfileRecord | null>;
  isAdmin(user: AuthUser, profile: ProfileRecord | null): boolean;
  /** null when the user has no profile (deleted account). */
  getAIAccess(userId: string, profile?: ProfileRecord | null): Promise<AIAccess | null>;
  /** Never throws. */
  recordUsage(usage: UsageRecord): Promise<void>;
  adminStats(opts: { days: number; ai: AdminStats['ai'] }): Promise<AdminStats>;
  patchUser(actor: AuthUser, userId: string, patch: AdminUserPatch): Promise<AdminPatchResult>;
  deleteAccount(userId: string): Promise<void>;
}
