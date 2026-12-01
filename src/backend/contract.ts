/**
 * Accounts + cloud backend contract (Supabase). Shared by the client sync layer, the API routes and the
 * admin dashboard. Pure TypeScript + Zod: no Supabase or React imports here.
 *
 * Everything is optional at runtime: when the Supabase env vars are missing, the app runs exactly as the
 * local-only prototype (no sign-in, data on the device, AI not account-gated).
 */
import { z } from 'zod';

import { ProviderSchema } from '../ai/schemas';

/* -------------------------------------------------------------------------- */
/* Environment                                                                 */
/* -------------------------------------------------------------------------- */

/** Client (inlined into the app bundle; safe to be public — RLS protects data). */
export const CLIENT_ENV = {
  url: 'EXPO_PUBLIC_SUPABASE_URL',
  /** New Supabase "publishable" key; the legacy anon key also works. */
  publishableKey: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  legacyAnonKey: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  /** "1" lets people use the app (demo, local plants) without an account. Default: allowed. */
  allowGuest: 'EXPO_PUBLIC_ALLOW_GUEST',
} as const;

/** Server only (API routes). Never prefix with EXPO_PUBLIC_. */
export const SERVER_ENV = {
  url: 'SUPABASE_URL',
  /** New Supabase "secret" key; the legacy service_role key also works. Bypasses RLS. */
  secretKey: 'SUPABASE_SECRET_KEY',
  legacyServiceRoleKey: 'SUPABASE_SERVICE_ROLE_KEY',
  /** Comma-separated emails that are admins (in addition to profiles.is_admin). */
  adminEmails: 'ADMIN_EMAILS',
  /** Default monthly token allowance per user when profiles.ai_monthly_token_limit is null. */
  defaultMonthlyTokens: 'AI_DEFAULT_MONTHLY_TOKENS',
  /** "false" lets signed-out visitors use the real AI provider (not recommended). Default: account required. */
  requireAccount: 'AI_REQUIRE_ACCOUNT',
  /**
   * Optional: encrypts API keys saved from the dashboard. Default: derived from the Supabase secret key.
   * Changing it (or the secret key, when unset) makes saved keys unreadable; they must be re-entered.
   */
  settingsEncryptionKey: 'SETTINGS_ENCRYPTION_KEY',
} as const;

export const DEFAULT_MONTHLY_TOKENS = 200_000;

/* -------------------------------------------------------------------------- */
/* Tables (see supabase/migrations/0001_init.sql)                              */
/* -------------------------------------------------------------------------- */

export const TABLES = {
  profiles: 'profiles',
  zones: 'zones',
  plants: 'plants',
  plantProfiles: 'plant_profiles',
  careEvents: 'care_events',
  aiUsage: 'ai_usage',
  /** Server-only key/value settings (0002_app_settings.sql); no client access at all. */
  appSettings: 'app_settings',
} as const;

/** `app_settings.key` of the dashboard-managed AI settings. */
export const AI_SETTINGS_KEY = 'ai';

export const PHOTO_BUCKET = 'plant-photos';

/** Collections of AppData that sync to the cloud. Alerts, brief, inbox and the undo log stay on the device. */
export const SYNCED_COLLECTIONS = ['zones', 'plants', 'profiles', 'events'] as const;
export type SyncedCollection = (typeof SYNCED_COLLECTIONS)[number];

/** Settings fields stored in profiles.settings (the rest are per-device). */
export const SYNCED_SETTINGS = ['location', 'briefTime', 'units', 'theme'] as const;

/** Row shapes as stored in Postgres (snake_case). `user_id` is filled by the DB default (auth.uid()). */
export interface ZoneRow {
  id: string;
  user_id?: string;
  name: string;
  default_setting: string;
  created_at: string;
}
export interface PlantRow {
  id: string;
  user_id?: string;
  zone_id: string;
  nickname: string;
  species: unknown;
  placement: unknown;
  photo_uris: string[];
  status: 'active' | 'archived';
  created_at: string;
}
export interface PlantProfileRow {
  id: string;
  user_id?: string;
  plant_id: string;
  version: number;
  data: unknown;
  model: string;
  generated_at: string;
}
export interface CareEventRow {
  id: string;
  user_id?: string;
  plant_id: string;
  type: string;
  soil_reading: string | null;
  note: string | null;
  at: string;
  source: string;
  days: number | null;
}

/* -------------------------------------------------------------------------- */
/* API: auth header                                                            */
/* -------------------------------------------------------------------------- */

/** Signed-in clients send `Authorization: Bearer <supabase access token>` on every /api/* call. */
export const AUTH_HEADER = 'authorization';

/** Error codes returned as `{ error, code }` by account-gated endpoints. */
export const ApiErrorCodeSchema = z.enum([
  'auth_required', // 401: no/invalid token while accounts are required
  'ai_disabled', // 403: admin turned AI off for this account
  'quota_exceeded', // 429: monthly token allowance used up
  'forbidden', // 403: not an admin
  'not_configured', // 503: Supabase server env missing
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

/* -------------------------------------------------------------------------- */
/* API: GET /api/me                                                            */
/* -------------------------------------------------------------------------- */

export const MeResponseSchema = z.object({
  userId: z.string(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  isAdmin: z.boolean(),
  ai: z.object({
    enabled: z.boolean(),
    tokensThisMonth: z.number().int().nonnegative(),
    /** Effective monthly allowance (profile limit or server default). */
    monthlyLimit: z.number().int().nonnegative(),
  }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/* -------------------------------------------------------------------------- */
/* API: GET /api/admin/stats (admins only)                                     */
/* -------------------------------------------------------------------------- */

export const AdminUserSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string().nullable(),
  isAdmin: z.boolean(),
  aiEnabled: z.boolean(),
  /** null = server default applies. */
  aiMonthlyTokenLimit: z.number().int().nullable(),
  plants: z.number().int(),
  careEvents: z.number().int(),
  aiCallsMonth: z.number().int(),
  tokensMonth: z.number().int(),
  tokensTotal: z.number().int(),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const AdminDaySchema = z.object({
  day: z.string(), // YYYY-MM-DD (UTC)
  signups: z.number().int(),
  aiCalls: z.number().int(),
  tokens: z.number().int(),
  activeUsers: z.number().int(),
});
export type AdminDay = z.infer<typeof AdminDaySchema>;

export const AdminModelUsageSchema = z.object({
  provider: z.string(),
  model: z.string(),
  calls: z.number().int(),
  tokens: z.number().int(),
  failures: z.number().int(),
});

export const AdminStatsSchema = z.object({
  generatedAt: z.string(),
  totals: z.object({
    users: z.number().int(),
    newUsers7d: z.number().int(),
    activeUsers7d: z.number().int(),
    plants: z.number().int(),
    aiCallsMonth: z.number().int(),
    tokensMonth: z.number().int(),
  }),
  /** Active AI configuration on the server (no keys). */
  ai: z.object({
    provider: z.string(),
    model: z.string(),
    mock: z.boolean(),
    defaultMonthlyTokens: z.number().int(),
  }),
  daily: z.array(AdminDaySchema),
  byModel: z.array(AdminModelUsageSchema),
  users: z.array(AdminUserSchema),
});
export type AdminStats = z.infer<typeof AdminStatsSchema>;

/* -------------------------------------------------------------------------- */
/* API: PATCH /api/admin/users/<id> (admins only)                              */
/* -------------------------------------------------------------------------- */

export const AdminUserPatchSchema = z
  .object({
    aiEnabled: z.boolean().optional(),
    /** null resets to the server default. */
    aiMonthlyTokenLimit: z.number().int().min(0).max(100_000_000).nullable().optional(),
    isAdmin: z.boolean().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Nothing to update');
export type AdminUserPatch = z.infer<typeof AdminUserPatchSchema>;

/* -------------------------------------------------------------------------- */
/* API: DELETE /api/account (signed-in user deletes their own account)        */
/* -------------------------------------------------------------------------- */

export const DeleteAccountResponseSchema = z.object({ deleted: z.literal(true) });

/* -------------------------------------------------------------------------- */
/* API: /api/admin/ai-settings (admins only; editing: ADMIN_EMAILS admins)     */
/* -------------------------------------------------------------------------- */

export const AIProviderIdSchema = ProviderSchema;
export type AIProviderId = z.infer<typeof AIProviderIdSchema>;
/** Providers that need an API key (everything but the mock), in the dashboard's display order. */
export const KEYED_PROVIDERS = ['anthropic', 'google', 'openai', 'openrouter'] as const;
export type KeyedProvider = (typeof KEYED_PROVIDERS)[number];

/** Where a setting comes from: saved in the dashboard, the server env, or the built-in default. */
export const AISettingSourceSchema = z.enum(['dashboard', 'env', 'default']);
export type AISettingSource = z.infer<typeof AISettingSourceSchema>;

/** Model ids: free text, but no spaces or control characters (e.g. `anthropic/claude-haiku-5.5`). */
export const AIModelIdSchema = z
  .string()
  .trim()
  .min(1, 'Enter a model id')
  .max(200, 'Model ids are at most 200 characters')
  .regex(/^[A-Za-z0-9._:/@+~-]+$/, 'Model ids have no spaces (e.g. claude-haiku-5-5)');

/** A pasted API key (validated loosely on the server; see `validateApiKey`). */
export const AIKeyInputSchema = z.string().max(500, 'API keys are at most 500 characters');

export const AIProviderStatusSchema = z.object({
  id: AIProviderIdSchema,
  label: z.string(),
  defaultModel: z.string(),
  suggestedModels: z.array(z.string()),
  /** Env var the key falls back to (null for the mock). */
  keyEnv: z.string().nullable(),
  key: z.object({
    /** The key the server would use for this provider: dashboard first, then env. */
    source: z.enum(['dashboard', 'env']).nullable(),
    /** Last 4 characters only. Never the key. */
    last4: z.string().nullable(),
    /** When the dashboard key was saved. */
    updatedAt: z.string().nullable(),
    /** A dashboard key exists but can't be decrypted (encryption key changed): re-enter it. */
    unreadable: z.boolean(),
  }),
});
export type AIProviderStatus = z.infer<typeof AIProviderStatusSchema>;

export const AISettingsSchema = z.object({
  /** What the AI routes use right now (within ~30 s on other server instances). */
  effective: z.object({
    provider: AIProviderIdSchema,
    model: z.string(),
    mock: z.boolean(),
    reason: z.string().optional(),
    /** The provider asked for (dashboard or env), also when the mock runs for lack of a key. */
    chosen: AIProviderIdSchema,
    /** Where the provider choice comes from ('default' = nothing set anywhere → mock). */
    source: AISettingSourceSchema,
    modelSource: AISettingSourceSchema,
    keySource: z.enum(['dashboard', 'env']).nullable(),
  }),
  /** The dashboard layer only (null = not set here, the env applies). */
  saved: z.object({
    provider: AIProviderIdSchema.nullable(),
    model: z.string().nullable(),
    updatedAt: z.string().nullable(),
    updatedBy: z.string().nullable(),
  }),
  /** The env layer (AI_PROVIDER / AI_MODEL; not secret), used when the dashboard value is cleared. */
  env: z.object({ provider: AIProviderIdSchema.nullable(), model: z.string().nullable() }),
  providers: z.array(AIProviderStatusSchema),
  /** Only ADMIN_EMAILS admins may change settings; profiles.is_admin admins can view. */
  canEdit: z.boolean(),
  /** Setup problem to show (e.g. the app_settings table is missing). Saving is off while set. */
  notice: z.string().optional(),
  /** Non-blocking warnings about the last save (e.g. a key prefix that doesn't match the provider). */
  warnings: z.array(z.string()).optional(),
});
export type AISettings = z.infer<typeof AISettingsSchema>;

export const AISettingsKeysPatchSchema = z
  .object({
    anthropic: AIKeyInputSchema.nullable().optional(),
    google: AIKeyInputSchema.nullable().optional(),
    openai: AIKeyInputSchema.nullable().optional(),
    openrouter: AIKeyInputSchema.nullable().optional(),
  })
  .strict();

/** PUT body. Absent = unchanged; null = clear the dashboard value (the env applies again). */
export const AISettingsPutSchema = z
  .object({
    provider: AIProviderIdSchema.nullable().optional(),
    model: AIModelIdSchema.nullable().optional(),
    keys: AISettingsKeysPatchSchema.optional(),
  })
  .strict()
  .refine(
    (p) => p.provider !== undefined || p.model !== undefined || Object.keys(p.keys ?? {}).length > 0,
    'Nothing to update',
  );
export type AISettingsPut = z.infer<typeof AISettingsPutSchema>;

/** POST /api/admin/ai-settings/test. Both default to the effective configuration. */
export const AITestRequestSchema = z
  .object({ provider: AIProviderIdSchema.optional(), model: AIModelIdSchema.optional() })
  .strict();
export type AITestRequest = z.infer<typeof AITestRequestSchema>;

export const AITestResultSchema = z.object({
  ok: z.boolean(),
  provider: AIProviderIdSchema,
  model: z.string(),
  latencyMs: z.number().int().nonnegative(),
  reply: z.string().optional(),
  /** Sanitised: never contains the key. */
  error: z.string().optional(),
});
export type AITestResult = z.infer<typeof AITestResultSchema>;
