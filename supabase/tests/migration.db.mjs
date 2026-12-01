/**
 * supabase/migrations/0001_init.sql against real Postgres (PGlite, in-process WASM) with stand-ins for
 * Supabase's `auth` and `storage` schemas and its roles. Verifies RLS, column grants, the admin
 * functions and cascades as a signed-in user, anon and service_role would see them.
 *
 * Run: `npm run test:db` (node:test; PGlite needs native ESM, which the jest-expo preset can't load).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import { PGlite } from '@electric-sql/pglite';

/** A tiny `expect` over node:assert, so the assertions read like the Jest suites. */
function expect(actual) {
  return {
    toBe: (v) => assert.equal(actual, v),
    toEqual: (v) => assert.deepEqual(actual, v),
    toBeNull: () => assert.equal(actual, null),
    toHaveLength: (n) => assert.equal(actual.length, n, `expected length ${n}, got ${actual.length}`),
    toBeGreaterThan: (n) => assert.ok(actual > n, `expected ${actual} > ${n}`),
    toMatch: (re) => assert.match(String(actual), re),
    toMatchObject: (o) => {
      for (const [k, v] of Object.entries(o)) assert.deepEqual(actual[k], v, `property ${k}`);
    },
  };
}

const MIGRATION = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_2 = readFileSync(new URL('../migrations/0002_app_settings.sql', import.meta.url), 'utf8');
const MIGRATION_3 = readFileSync(
  new URL('../migrations/0003_ai_usage_test_endpoint.sql', import.meta.url),
  'utf8',
);

const SUPABASE_STANDINS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

/** @type {import('@electric-sql/pglite').PGlite} */
let db;

/** Run `fn` inside a transaction as the given role (rolled back if it throws). */
async function as(who, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      who.role === 'authenticated' ? who.uid : '',
    ]);
    await tx.exec(`set local role ${who.role}`);
    return fn(tx);
  });
}
const asUser = (uid, fn) => as({ role: 'authenticated', uid }, fn);

async function rows(tx, sql, params) {
  return (await tx.query(sql, params)).rows;
}

/** Resolves to the error message; fails if the statement succeeded. */
async function denied(p) {
  try {
    await p;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error('expected the statement to be rejected');
}

async function createUser(id, email, meta = {}) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
    id,
    email,
    JSON.stringify(meta),
  ]);
}

async function seedPlantData(tx, suffix) {
  await tx.query(
    `insert into public.zones (id, name, default_setting, created_at) values ($1, 'Balcony', 'balcony', now())`,
    [`z-${suffix}`],
  );
  await tx.query(
    `insert into public.plants (id, zone_id, nickname, species, placement, created_at)
     values ($1, $2, 'Basil', '{}'::jsonb, '{}'::jsonb, now())`,
    [`p-${suffix}`, `z-${suffix}`],
  );
  await tx.query(
    `insert into public.plant_profiles (id, plant_id, version, data, model, generated_at)
     values ($1, $2, 1, '{}'::jsonb, 'mock', now())`,
    [`pp-${suffix}`, `p-${suffix}`],
  );
  await tx.query(
    `insert into public.care_events (id, plant_id, type, at, source) values ($1, $2, 'watered', now(), 'user')`,
    [`e-${suffix}`, `p-${suffix}`],
  );
}

const USER_TABLES = ['zones', 'plants', 'plant_profiles', 'care_events'];

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STANDINS);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION_2);
  await db.exec(MIGRATION_2); // idempotent
  await createUser(A, 'ada@example.com', { display_name: 'Ada' });
  await createUser(B, 'bo@example.com');
  await asUser(A, (tx) => seedPlantData(tx, 'a'));
  await asUser(B, (tx) => seedPlantData(tx, 'b'));
});

after(async () => {
  await db?.close();
});

describe('migration 0001_init', () => {
  it('applies a second time without errors (idempotent) and keeps data', async () => {
    await db.exec(MIGRATION);
    expect(await rows(db, 'select id from public.profiles order by id')).toHaveLength(2);
    expect(await rows(db, `select id from storage.buckets where id = 'plant-photos'`)).toHaveLength(1);
  });

  it('auto-creates a profile with display_name from metadata and safe defaults', async () => {
    const [a] = await rows(db, 'select * from public.profiles where id = $1', [A]);
    expect(a).toMatchObject({
      email: 'ada@example.com',
      display_name: 'Ada',
      is_admin: false,
      ai_enabled: true,
      ai_monthly_token_limit: null,
    });
    const [b] = await rows(db, 'select display_name from public.profiles where id = $1', [B]);
    expect(b.display_name).toBeNull();
  });

  for (const table of USER_TABLES) {
    it(`${table}: users see and change only their own rows`, async () => {
      await asUser(A, async (tx) => {
        const mine = await rows(tx, `select user_id from public.${table}`);
        expect(mine.length).toBeGreaterThan(0);
        expect(mine.every((r) => r.user_id === A)).toBe(true);
        // Updates/deletes of another user's rows match nothing.
        const upd = await tx.query(`update public.${table} set updated_at = now() where user_id = $1`, [B]);
        expect(upd.affectedRows).toBe(0);
        const del = await tx.query(`delete from public.${table} where user_id = $1`, [B]);
        expect(del.affectedRows).toBe(0);
      });
      // Inserting a row owned by someone else violates the policy.
      const msg = await denied(
        asUser(A, (tx) =>
          tx.query(
            table === 'zones'
              ? `insert into public.zones (id, user_id, name, default_setting, created_at) values ('zx', $1, 'X', 'indoor', now())`
              : table === 'plants'
                ? `insert into public.plants (id, user_id, zone_id, nickname, species, placement, created_at) values ('px', $1, 'z', 'X', '{}', '{}', now())`
                : table === 'plant_profiles'
                  ? `insert into public.plant_profiles (id, user_id, plant_id, version, data, model, generated_at) values ('ppx', $1, 'p', 1, '{}', 'm', now())`
                  : `insert into public.care_events (id, user_id, plant_id, type, at, source) values ('ex', $1, 'p', 'watered', now(), 'user')`,
            [B],
          ),
        ),
      );
      expect(msg).toMatch(/row-level security/);
      // Moving an own row to another user is refused too.
      const moved = await denied(
        asUser(A, (tx) => tx.query(`update public.${table} set user_id = $1 where user_id = $2`, [B, A])),
      );
      expect(moved).toMatch(/row-level security/);
      // B's data is untouched.
      expect(await rows(db, `select id from public.${table} where user_id = $1`, [B])).toHaveLength(1);
    });
  }

  it('anon sees nothing and cannot write', async () => {
    for (const t of [...USER_TABLES, 'profiles', 'ai_usage']) {
      // Either no privilege at all, or (profiles keeps Supabase's default anon SELECT) RLS yields no rows.
      let visible = [];
      let error = '';
      try {
        visible = await as({ role: 'anon' }, (tx) => rows(tx, `select * from public.${t}`));
      } catch (e) {
        error = e.message;
      }
      if (error) expect(error).toMatch(/permission denied/);
      else expect(visible).toHaveLength(0);
      const write = await denied(as({ role: 'anon' }, (tx) => tx.query(`delete from public.${t}`)));
      expect(write).toMatch(/permission denied/);
    }
    const insert = await denied(
      as({ role: 'anon' }, (tx) =>
        tx.query(
          `insert into public.zones (id, user_id, name, default_setting, created_at) values ('za', $1, 'X', 'indoor', now())`,
          [A],
        ),
      ),
    );
    expect(insert).toMatch(/permission denied/);
  });

  it('profiles: users read only their own and may change display_name/settings/last_seen_at only', async () => {
    await asUser(A, async (tx) => {
      const seen = await rows(tx, 'select id from public.profiles');
      expect(seen.map((r) => r.id)).toEqual([A]);
      const res = await tx.query(
        `update public.profiles set display_name = 'Ada L', settings = '{"units":"imperial"}', last_seen_at = now() where id = $1`,
        [A],
      );
      expect(res.affectedRows).toBe(1);
      expect(
        (await tx.query(`update public.profiles set display_name = 'X' where id = $1`, [B])).affectedRows,
      ).toBe(0);
    });
    for (const column of ['is_admin = true', 'ai_enabled = false', 'ai_monthly_token_limit = 999999999']) {
      const msg = await denied(
        asUser(A, (tx) => tx.query(`update public.profiles set ${column} where id = $1`, [A])),
      );
      expect(msg).toMatch(/permission denied/);
    }
    expect(
      await denied(asUser(A, (tx) => tx.query(`delete from public.profiles where id = $1`, [A]))),
    ).toMatch(/permission denied/);
    expect(
      await denied(
        asUser(A, (tx) => tx.query(`insert into public.profiles (id) values (gen_random_uuid())`)),
      ),
    ).toMatch(/permission denied/);
    const [a] = await rows(
      db,
      'select display_name, is_admin, ai_enabled from public.profiles where id = $1',
      [A],
    );
    expect(a).toEqual({ display_name: 'Ada L', is_admin: false, ai_enabled: true });
  });

  it('ai_usage: users read their own rows but cannot insert/update/delete', async () => {
    await as({ role: 'service_role' }, (tx) =>
      tx.query(
        `insert into public.ai_usage (user_id, endpoint, provider, model, total_tokens) values ($1, 'chat', 'google', 'g', 10), ($2, 'chat', 'google', 'g', 20)`,
        [A, B],
      ),
    );
    await asUser(A, async (tx) => {
      const mine = await rows(tx, 'select user_id from public.ai_usage');
      expect(mine.every((r) => r.user_id === A)).toBe(true);
    });
    expect(
      await denied(
        asUser(A, (tx) =>
          tx.query(
            `insert into public.ai_usage (user_id, endpoint, provider, model) values ($1, 'chat', 'x', 'y')`,
            [A],
          ),
        ),
      ),
    ).toMatch(/permission denied/);
    expect(await denied(asUser(A, (tx) => tx.query('update public.ai_usage set total_tokens = 0')))).toMatch(
      /permission denied/,
    );
    expect(await denied(asUser(A, (tx) => tx.query('delete from public.ai_usage')))).toMatch(
      /permission denied/,
    );
    await db.exec('delete from public.ai_usage');
  });

  it('admin and quota functions are denied to anon/authenticated', async () => {
    for (const call of [
      `select public.ai_tokens_this_month('${A}')`,
      'select * from public.admin_user_stats()',
      'select * from public.admin_daily(7)',
      'select * from public.admin_ai_by_model()',
    ]) {
      expect(await denied(asUser(A, (tx) => tx.query(call)))).toMatch(/permission denied/);
      expect(await denied(as({ role: 'anon' }, (tx) => tx.query(call)))).toMatch(/permission denied/);
    }
  });

  it('service_role: quota respects the UTC month boundary', async () => {
    await db.query(
      `insert into public.ai_usage (user_id, endpoint, provider, model, input_tokens, output_tokens, total_tokens, ok, created_at) values
        ($1, 'chat', 'google', 'gemini', 50, 50, 100, true, date_trunc('month', now() at time zone 'utc') at time zone 'utc'),
        ($1, 'identify', 'google', 'gemini', 20, 5, 25, false, now()),
        ($1, 'brief', 'google', 'gemini', 400, 600, 1000, true, (date_trunc('month', now() at time zone 'utc') at time zone 'utc') - interval '1 second'),
        ($2, 'profile', 'openai', 'gpt', 1, 1, 7, true, now())`,
      [A, B],
    );
    const [{ n }] = await as({ role: 'service_role' }, (tx) =>
      rows(tx, `select public.ai_tokens_this_month($1) as n`, [A]),
    );
    expect(Number(n)).toBe(125);
  });

  it('service_role: admin_user_stats aggregates per user', async () => {
    const stats = await as({ role: 'service_role' }, (tx) =>
      rows(tx, 'select * from public.admin_user_stats()'),
    );
    const a = stats.find((r) => r.id === A);
    expect(a).toMatchObject({ email: 'ada@example.com', display_name: 'Ada L', is_admin: false });
    expect(Number(a.plants)).toBe(1);
    expect(Number(a.care_events)).toBe(1);
    expect(Number(a.ai_calls_month)).toBe(2);
    expect(Number(a.tokens_month)).toBe(125);
    expect(Number(a.tokens_total)).toBe(1125);
    const b = stats.find((r) => r.id === B);
    expect(Number(b.tokens_month)).toBe(7);
  });

  it('service_role: admin_daily is zero-filled, ordered and counts today', async () => {
    const days = await as({ role: 'service_role' }, (tx) => rows(tx, 'select * from public.admin_daily(7)'));
    expect(days).toHaveLength(7);
    const iso = days.map((d) => (d.day instanceof Date ? d.day.toISOString().slice(0, 10) : String(d.day)));
    expect([...iso].sort()).toEqual(iso);
    const today = new Date().toISOString().slice(0, 10);
    expect(iso[6]).toBe(today);
    const last = days[6];
    expect(Number(last.signups)).toBe(2);
    expect(Number(last.active_users)).toBe(2);
    // Today's rows: A's identify (25) + B's profile (7); the month-start row is today only on the 1st.
    const monthStartIsToday = today.endsWith('-01');
    expect(Number(last.ai_calls)).toBe(monthStartIsToday ? 3 : 2);
    expect(Number(last.tokens)).toBe(monthStartIsToday ? 132 : 32);
    for (const d of days.slice(0, 5)) {
      // At most the previous-month row (1 s before the month began) lands on day 6 (yesterday).
      expect(Number(d.signups)).toBe(0);
      expect(Number(d.active_users)).toBe(0);
    }
    expect(
      await as({ role: 'service_role' }, (tx) => rows(tx, 'select * from public.admin_daily(0)')),
    ).toHaveLength(1);
  });

  it('service_role: admin_ai_by_model groups this month by provider/model with failures', async () => {
    const byModel = await as({ role: 'service_role' }, (tx) =>
      rows(tx, 'select * from public.admin_ai_by_model()'),
    );
    expect(
      byModel.map((r) => ({
        ...r,
        calls: Number(r.calls),
        tokens: Number(r.tokens),
        failures: Number(r.failures),
      })),
    ).toEqual([
      { provider: 'google', model: 'gemini', calls: 2, tokens: 125, failures: 1 },
      { provider: 'openai', model: 'gpt', calls: 1, tokens: 7, failures: 0 },
    ]);
  });

  it('service_role can change admin/AI columns', async () => {
    await as({ role: 'service_role' }, (tx) =>
      tx.query(`update public.profiles set ai_enabled = false, ai_monthly_token_limit = 0 where id = $1`, [
        B,
      ]),
    );
    const [b] = await rows(
      db,
      'select ai_enabled, ai_monthly_token_limit from public.profiles where id = $1',
      [B],
    );
    expect(b).toEqual({ ai_enabled: false, ai_monthly_token_limit: 0 });
  });

  it('photo storage: owners write only under their own folder', async () => {
    await asUser(A, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name, owner) values ('plant-photos', $1, $2)`, [
        `${A}/p-a/1.jpg`,
        A,
      ]),
    );
    expect(
      await denied(
        asUser(A, (tx) =>
          tx.query(`insert into storage.objects (bucket_id, name, owner) values ('plant-photos', $1, $2)`, [
            `${B}/x.jpg`,
            A,
          ]),
        ),
      ),
    ).toMatch(/row-level security/);
    expect(
      await denied(
        asUser(A, (tx) =>
          tx.query(
            `insert into storage.objects (bucket_id, name, owner) values ('plant-photos', 'loose.jpg', $1)`,
            [A],
          ),
        ),
      ),
    ).toMatch(/row-level security/);
  });

  it('deleting the auth user cascades to every user table', async () => {
    await db.query('delete from storage.objects where name like $1', [`${A}/%`]);
    await db.query('delete from auth.users where id = $1', [A]);
    for (const t of ['profiles', ...USER_TABLES, 'ai_usage']) {
      const col = t === 'profiles' ? 'id' : 'user_id';
      expect(await rows(db, `select 1 from public.${t} where ${col} = $1`, [A])).toHaveLength(0);
    }
    expect(await rows(db, 'select 1 from public.plants where user_id = $1', [B])).toHaveLength(1);
    expect(await rows(db, 'select 1 from public.ai_usage where user_id = $1', [B])).toHaveLength(1);
  });

  it('app_settings: only the server can read or write it', async () => {
    await db.query(`insert into public.app_settings (key, value) values ('ai', '{"provider":"anthropic"}')`);
    for (const who of [{ role: 'authenticated', uid: B }, { role: 'anon' }]) {
      expect(await denied(as(who, (tx) => tx.query('select * from public.app_settings')))).toMatch(
        /permission denied/,
      );
      expect(
        await denied(
          as(who, (tx) => tx.query(`update public.app_settings set value = '{}' where key = 'ai'`)),
        ),
      ).toMatch(/permission denied/);
      expect(
        await denied(as(who, (tx) => tx.query(`insert into public.app_settings (key) values ('x')`))),
      ).toMatch(/permission denied/);
    }
    const viaService = await as({ role: 'service_role' }, (tx) =>
      rows(tx, `select value->>'provider' as provider from public.app_settings where key = 'ai'`),
    );
    expect(viaService[0].provider).toBe('anthropic');
  });

  it('0003: ai_usage accepts the dashboard test endpoint, still rejects unknown ones, and re-runs', async () => {
    const insert = (endpoint) =>
      db.query(
        `insert into public.ai_usage (user_id, endpoint, provider, model, total_tokens) values ($1, $2, 'anthropic', 'm', 3)`,
        [B, endpoint],
      );
    // Before 0003 the original constraint (from 0001) rejects 'test'.
    expect(await denied(insert('test'))).toMatch(/ai_usage_endpoint_check/);
    await db.exec(MIGRATION_3);
    await db.exec(MIGRATION_3); // idempotent
    await insert('test');
    await insert('chat');
    expect(await denied(insert('other'))).toMatch(/ai_usage_endpoint_check/);
    const tested = await rows(db, `select 1 from public.ai_usage where user_id = $1 and endpoint = 'test'`, [
      B,
    ]);
    expect(tested).toHaveLength(1);
    // Re-running 0001 afterwards keeps the widened constraint (create table if not exists).
    await db.exec(MIGRATION);
    await insert('test');
  });
});
