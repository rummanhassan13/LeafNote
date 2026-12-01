/**
 * In-memory fake of the Supabase client slice Leafnote uses (`SupabaseLike`): tables with row level
 * security by `user_id`, email/password auth, and a storage bucket. Never touches the network.
 */
import type { MeResponse } from '../../contract';
import type { AccountApi, AccountResult } from '../api';
import type {
  AuthChangeEvent,
  SbError,
  SbResult,
  SbRow,
  SbSelect,
  SbSession,
  SbUser,
  SupabaseLike,
} from '../types';

export const NETWORK_ERROR: SbError = { message: 'TypeError: Failed to fetch', code: '' };

interface FakeUser {
  id: string;
  email: string;
  password: string;
  confirmed: boolean;
  metadata: Record<string, unknown>;
}

export interface FakeSupabase extends SupabaseLike {
  tables: Record<string, Map<string, SbRow>>;
  objects: Map<string, { size: number; contentType?: string }>;
  calls: { op: string; table: string; count: number }[];
  /** When true, every data/storage call fails like a dropped connection. */
  offline: boolean;
  /** Sign-up leaves the session null until the email is confirmed. */
  requireConfirmation: boolean;
  resetEmails: string[];
  addUser(email: string, password: string, metadata?: Record<string, unknown>): string;
  /** Rows of a table owned by a user (ids as stored remotely). */
  rowsOf(table: string, userId: string): SbRow[];
  /** Insert rows for a user directly (another device's data). */
  insertAs(userId: string, table: string, rows: SbRow[]): void;
  currentUserId(): string | null;
  setSessionUser(userId: string | null): void;
}

let counter = 0;

export function createFakeSupabase(): FakeSupabase {
  const users = new Map<string, FakeUser>();
  const tables: Record<string, Map<string, SbRow>> = {
    profiles: new Map(),
    zones: new Map(),
    plants: new Map(),
    plant_profiles: new Map(),
    care_events: new Map(),
  };
  const listeners = new Set<(event: AuthChangeEvent, session: SbSession | null) => void>();
  let session: SbSession | null = null;

  const uid = () => session?.user.id ?? null;
  const ok = <T>(data: T): SbResult<T> => ({ data, error: null });
  const err = <T>(error: SbError): SbResult<T> => ({ data: null, error });
  const table = (name: string) => (tables[name] ??= new Map());
  const owner = (name: string, row: SbRow) => (name === 'profiles' ? row.id : row.user_id);

  const sbUser = (u: FakeUser): SbUser => ({
    id: u.id,
    email: u.email,
    user_metadata: u.metadata,
    identities: [{}],
  });
  const makeSession = (u: FakeUser): SbSession => ({ access_token: `token-${u.id}`, user: sbUser(u) });
  const emit = (event: AuthChangeEvent) => listeners.forEach((l) => l(event, session));

  function select(name: string): SbSelect {
    const filters: [string, string][] = [];
    let range: [number, number] | null = null;
    const builder: SbSelect = {
      eq(col, v) {
        filters.push([col, v]);
        return builder;
      },
      order() {
        return builder;
      },
      range(from, to) {
        range = [from, to];
        return builder;
      },
      then(resolve, reject) {
        fake.calls.push({ op: 'select', table: name, count: 0 });
        let result: SbResult<SbRow[]>;
        if (fake.offline) result = err(NETWORK_ERROR);
        else {
          const me = uid();
          let rows = [...table(name).values()]
            .filter((r) => me && owner(name, r) === me)
            .filter((r) => filters.every(([c, v]) => r[c] === v))
            .sort((a, b) => String(a.id).localeCompare(String(b.id)));
          if (range) rows = rows.slice(range[0], range[1] + 1);
          result = ok(rows.map((r) => JSON.parse(JSON.stringify(r))));
        }
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  }

  const fake: FakeSupabase = {
    tables,
    objects: new Map(),
    calls: [],
    offline: false,
    requireConfirmation: false,
    resetEmails: [],

    from(name) {
      return {
        select: () => select(name),
        upsert(rows) {
          fake.calls.push({ op: 'upsert', table: name, count: rows.length });
          if (fake.offline) return Promise.resolve(err(NETWORK_ERROR));
          const me = uid();
          if (!me) return Promise.resolve(err({ message: 'JWT required', code: '42501' }));
          for (const r of rows as SbRow[]) {
            const prev = table(name).get(String(r.id));
            if (prev && prev.user_id !== me)
              return Promise.resolve(err({ message: 'new row violates row-level security', code: '42501' }));
          }
          for (const r of rows as SbRow[])
            table(name).set(String(r.id), {
              ...JSON.parse(JSON.stringify(r)),
              user_id: me,
              updated_at: new Date().toISOString(),
            });
          return Promise.resolve(ok(null));
        },
        update(values) {
          return {
            eq(col, v) {
              fake.calls.push({ op: 'update', table: name, count: 1 });
              if (fake.offline) return Promise.resolve(err(NETWORK_ERROR));
              const me = uid();
              for (const [id, r] of table(name))
                if (owner(name, r) === me && r[col] === v) table(name).set(id, { ...r, ...values });
              return Promise.resolve(ok(null));
            },
          };
        },
        delete() {
          return {
            in(col, values) {
              fake.calls.push({ op: 'delete', table: name, count: values.length });
              if (fake.offline) return Promise.resolve(err(NETWORK_ERROR));
              const me = uid();
              for (const [id, r] of table(name))
                if (owner(name, r) === me && values.includes(String(r[col]))) table(name).delete(id);
              return Promise.resolve(ok(null));
            },
          };
        },
      };
    },

    storage: {
      from(bucket) {
        return {
          async upload(path, body, opts) {
            fake.calls.push({ op: 'upload', table: bucket, count: 1 });
            if (fake.offline) return { data: null, error: NETWORK_ERROR };
            if (!uid() || !path.startsWith(`${uid()}/`))
              return { data: null, error: { message: 'RLS', code: '42501', status: 403 } };
            fake.objects.set(`${bucket}/${path}`, { size: body.byteLength, contentType: opts?.contentType });
            return { data: { path }, error: null };
          },
          getPublicUrl(path) {
            return {
              data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${path}` },
            };
          },
        };
      },
    },

    auth: {
      async getSession() {
        return { data: { session }, error: null };
      },
      onAuthStateChange(cb) {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      async signUp({ email, password, options }) {
        if (fake.offline)
          return { data: { user: null, session: null }, error: { message: 'Failed to fetch', status: 0 } };
        if ([...users.values()].some((u) => u.email === email))
          return {
            data: { user: null, session: null },
            error: { message: 'User already registered', code: 'user_already_exists', status: 422 },
          };
        const id = fake.addUser(email, password, options?.data ?? {});
        const u = users.get(id)!;
        u.confirmed = !fake.requireConfirmation;
        if (!u.confirmed) return { data: { user: sbUser(u), session: null }, error: null };
        session = makeSession(u);
        emit('SIGNED_IN');
        return { data: { user: sbUser(u), session }, error: null };
      },
      async signInWithPassword({ email, password }) {
        if (fake.offline)
          return { data: { user: null, session: null }, error: { message: 'Failed to fetch', status: 0 } };
        const u = [...users.values()].find((x) => x.email === email);
        if (!u || u.password !== password)
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
          };
        if (!u.confirmed)
          return {
            data: { user: null, session: null },
            error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 },
          };
        session = makeSession(u);
        emit('SIGNED_IN');
        return { data: { user: sbUser(u), session }, error: null };
      },
      async signOut() {
        session = null;
        emit('SIGNED_OUT');
        return { error: null };
      },
      async resetPasswordForEmail(email) {
        fake.resetEmails.push(email);
        return { data: {}, error: null };
      },
      async updateUser({ password, data }) {
        const me = uid();
        const u = me ? users.get(me) : undefined;
        if (!u)
          return {
            data: { user: null },
            error: { message: 'Auth session missing!', code: 'session_not_found' },
          };
        if (password) {
          if (password === u.password)
            return { data: { user: null }, error: { message: 'same', code: 'same_password', status: 422 } };
          u.password = password;
        }
        if (data) u.metadata = { ...u.metadata, ...data };
        session = makeSession(u);
        return { data: { user: sbUser(u) }, error: null };
      },
      async startAutoRefresh() {},
      async stopAutoRefresh() {},
    },

    addUser(email, password, metadata = {}) {
      const id = `user-${++counter}-${Math.random().toString(36).slice(2, 8)}`;
      users.set(id, { id, email, password, confirmed: true, metadata });
      tables.profiles.set(id, { id, email, display_name: metadata.display_name ?? null, settings: {} });
      return id;
    },
    rowsOf(name, userId) {
      return [...table(name).values()].filter((r) => owner(name, r) === userId);
    },
    insertAs(userId, name, rows) {
      for (const r of rows) table(name).set(String(r.id), { ...r, user_id: userId });
    },
    currentUserId: uid,
    setSessionUser(userId) {
      const u = userId ? users.get(userId) : undefined;
      session = u ? makeSession(u) : null;
    },
  };
  return fake;
}

/** Account API fake: `me` answers from a mutable value; `deleteAccount` records calls. */
export function createFakeAccountApi(me: Partial<MeResponse> | null = null) {
  const state = {
    me: me as MeResponse | null,
    meStatus: 200,
    deleted: [] as string[],
    deleteOk: true,
  };
  const api: AccountApi = {
    async me(token): Promise<AccountResult<MeResponse>> {
      if (state.meStatus !== 200 || !state.me)
        return { ok: false, code: 'not_configured', status: state.meStatus };
      return { ok: true, value: { ...state.me, userId: token.replace(/^token-/, '') } };
    },
    async deleteAccount(token): Promise<AccountResult<true>> {
      state.deleted.push(token);
      return state.deleteOk ? { ok: true, value: true } : { ok: false, code: 'http', status: 500 };
    },
  };
  return { api, state };
}

export const SAMPLE_ME: MeResponse = {
  userId: 'x',
  email: 'ada@example.com',
  displayName: 'Ada',
  isAdmin: false,
  ai: { enabled: true, tokensThisMonth: 12_400, monthlyLimit: 200_000 },
};
