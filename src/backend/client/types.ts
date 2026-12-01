/**
 * The slice of the Supabase JS client that Leafnote uses. The sync engine and the auth store depend on
 * this interface (not on `SupabaseClient`'s deep generics) so tests can pass a small in-memory fake.
 */

export interface SbError {
  message: string;
  /** PostgREST / Auth error code, e.g. `invalid_credentials`, `23514`. */
  code?: string;
  status?: number;
  name?: string;
}

export interface SbResult<T> {
  data: T | null;
  error: SbError | null;
}

export interface SbUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
  /** Present on sign-up; empty when the email already belongs to an account (confirmation on). */
  identities?: unknown[] | null;
}

export interface SbSession {
  access_token: string;
  user: SbUser;
}

export type SbRow = Record<string, unknown>;

/** Thenable filter builder returned by `select()`. */
export interface SbSelect extends PromiseLike<SbResult<SbRow[]>> {
  eq(column: string, value: string): SbSelect;
  order(column: string, opts?: { ascending?: boolean }): SbSelect;
  range(from: number, to: number): SbSelect;
}

export interface SbTable {
  select(columns?: string): SbSelect;
  upsert(rows: object[], opts?: { onConflict?: string }): PromiseLike<SbResult<unknown>>;
  update(values: object): { eq(column: string, value: string): PromiseLike<SbResult<unknown>> };
  delete(): { in(column: string, values: string[]): PromiseLike<SbResult<unknown>> };
}

export type AuthChangeEvent =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED'
  | 'PASSWORD_RECOVERY'
  | (string & {});

export interface SbAuth {
  getSession(): Promise<{ data: { session: SbSession | null }; error: SbError | null }>;
  onAuthStateChange(cb: (event: AuthChangeEvent, session: SbSession | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  signUp(credentials: {
    email: string;
    password: string;
    options?: { data?: Record<string, unknown>; emailRedirectTo?: string };
  }): Promise<{ data: { user: SbUser | null; session: SbSession | null }; error: SbError | null }>;
  signInWithPassword(credentials: {
    email: string;
    password: string;
  }): Promise<{ data: { user: SbUser | null; session: SbSession | null }; error: SbError | null }>;
  signOut(opts?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error: SbError | null }>;
  resetPasswordForEmail(
    email: string,
    opts?: { redirectTo?: string },
  ): Promise<{ data: unknown; error: SbError | null }>;
  updateUser(attributes: {
    password?: string;
    data?: Record<string, unknown>;
  }): Promise<{ data: { user: SbUser | null }; error: SbError | null }>;
  startAutoRefresh(): Promise<void>;
  stopAutoRefresh(): Promise<void>;
}

export interface SbBucket {
  upload(
    path: string,
    body: ArrayBuffer,
    opts?: { contentType?: string; upsert?: boolean; cacheControl?: string },
  ): Promise<{ data: unknown; error: SbError | null }>;
  getPublicUrl(path: string): { data: { publicUrl: string } };
}

export interface SupabaseLike {
  auth: SbAuth;
  from(table: string): SbTable;
  storage: { from(bucket: string): SbBucket };
}
