-- Leafnote: accounts, per-user plant data, AI usage and admin stats.
--
-- Run once in the Supabase SQL editor (or `supabase db push`). Idempotent where practical.
-- Security model:
--   * Every user table has row level security; a signed-in user can only see and change rows whose
--     user_id = auth.uid(). The publishable/anon key in the app can never read another user's data.
--   * profiles.is_admin / ai_enabled / ai_monthly_token_limit are not writable by users (column grants).
--   * ai_usage rows are written only by the server (secret/service-role key bypasses RLS).
--   * admin_* functions are executable by service_role only; the admin API calls them server-side.
--   * No foreign keys between plant tables: the app syncs offline-first and rows may arrive in any order.

-- ---------------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Profiles (one per auth user, created automatically on sign-up)
-- ---------------------------------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  is_admin boolean not null default false,
  ai_enabled boolean not null default true,
  -- null = use the server default (AI_DEFAULT_MONTHLY_TOKENS); 0 = no AI.
  ai_monthly_token_limit integer check (ai_monthly_token_limit is null or ai_monthly_token_limit >= 0),
  -- Synced app settings: { location, briefTime, units, theme }.
  settings jsonb not null default '{}'::jsonb
);

create or replace trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Users may only change these columns; admin and AI-quota columns are server-managed.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, last_seen_at, settings) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------------------------------
-- Plant data (mirrors src/core/types.ts; ids are client-generated strings)
-- ---------------------------------------------------------------------------------------------------

create table if not exists public.zones (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  default_setting text not null
    check (default_setting in ('indoor', 'indoor_window', 'balcony', 'outdoor_ground', 'outdoor_pot')),
  created_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.plants (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  zone_id text not null,
  nickname text not null check (char_length(nickname) between 1 and 80),
  species jsonb not null,
  placement jsonb not null,
  photo_uris jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.plant_profiles (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plant_id text not null,
  version integer not null check (version >= 1),
  -- The full PlantProfile object.
  data jsonb not null,
  model text not null,
  generated_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.care_events (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plant_id text not null,
  type text not null check (
    type in ('watered', 'checked', 'fertilized', 'rotated', 'repotted', 'moved', 'photo', 'rain_credit', 'snoozed')
  ),
  soil_reading text check (soil_reading is null or soil_reading in ('bone_dry', 'dry', 'slightly_damp', 'still_wet')),
  note text,
  at timestamptz not null,
  source text not null check (source in ('user', 'assistant', 'auto')),
  days integer,
  updated_at timestamptz not null default now()
);

create index if not exists zones_user_idx on public.zones (user_id);
create index if not exists plants_user_idx on public.plants (user_id);
create index if not exists plant_profiles_user_idx on public.plant_profiles (user_id, plant_id);
create index if not exists care_events_user_idx on public.care_events (user_id, plant_id, at desc);

do $$
declare
  t text;
begin
  foreach t in array array['zones', 'plants', 'plant_profiles', 'care_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: own rows" on public.%I', t, t);
    execute format(
      'create policy "%s: own rows" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t, t
    );
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create or replace trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_updated_at', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- AI usage (written by the server only)
-- ---------------------------------------------------------------------------------------------------

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  endpoint text not null check (endpoint in ('identify', 'profile', 'brief', 'alert-copy', 'chat')),
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_month_idx on public.ai_usage (user_id, created_at desc);
create index if not exists ai_usage_created_idx on public.ai_usage (created_at desc);

alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage: read own" on public.ai_usage;
create policy "ai_usage: read own" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.ai_usage from anon;
revoke insert, update, delete on public.ai_usage from authenticated;
grant select on public.ai_usage to authenticated;

-- ---------------------------------------------------------------------------------------------------
-- Server-only functions (quota + admin dashboard)
-- ---------------------------------------------------------------------------------------------------

-- Tokens a user has used since the start of the current UTC month.
create or replace function public.ai_tokens_this_month(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(total_tokens), 0)::bigint
  from public.ai_usage
  where user_id = p_user and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;

create or replace function public.admin_user_stats()
returns table (
  id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  last_seen_at timestamptz,
  is_admin boolean,
  ai_enabled boolean,
  ai_monthly_token_limit integer,
  plants bigint,
  care_events bigint,
  ai_calls_month bigint,
  tokens_month bigint,
  tokens_total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.email, p.display_name, p.created_at, p.last_seen_at, p.is_admin, p.ai_enabled,
    p.ai_monthly_token_limit,
    (select count(*) from public.plants pl where pl.user_id = p.id and pl.status = 'active'),
    (select count(*) from public.care_events ce where ce.user_id = p.id),
    (select count(*) from public.ai_usage u
      where u.user_id = p.id and u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'),
    public.ai_tokens_this_month(p.id),
    (select coalesce(sum(u.total_tokens), 0)::bigint from public.ai_usage u where u.user_id = p.id)
  from public.profiles p
  order by p.created_at desc;
$$;

-- Daily sign-ups and AI usage for the last p_days days (UTC), one row per day, zero-filled.
create or replace function public.admin_daily(p_days integer default 30)
returns table (day date, signups bigint, ai_calls bigint, tokens bigint, active_users bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select generate_series(
      (now() at time zone 'utc')::date - (greatest(p_days, 1) - 1),
      (now() at time zone 'utc')::date,
      interval '1 day'
    )::date as day
  )
  select
    d.day,
    (select count(*) from public.profiles p where (p.created_at at time zone 'utc')::date = d.day),
    (select count(*) from public.ai_usage u where (u.created_at at time zone 'utc')::date = d.day),
    (select coalesce(sum(u.total_tokens), 0)::bigint from public.ai_usage u
      where (u.created_at at time zone 'utc')::date = d.day),
    (select count(distinct ce.user_id) from public.care_events ce where (ce.at at time zone 'utc')::date = d.day)
  from days d
  order by d.day;
$$;

-- AI usage this month grouped by provider and model.
create or replace function public.admin_ai_by_model()
returns table (provider text, model text, calls bigint, tokens bigint, failures bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select u.provider, u.model, count(*), coalesce(sum(u.total_tokens), 0)::bigint, count(*) filter (where not u.ok)
  from public.ai_usage u
  where u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
  group by u.provider, u.model
  order by 4 desc;
$$;

revoke all on function public.ai_tokens_this_month(uuid) from public, anon, authenticated;
revoke all on function public.admin_user_stats() from public, anon, authenticated;
revoke all on function public.admin_daily(integer) from public, anon, authenticated;
revoke all on function public.admin_ai_by_model() from public, anon, authenticated;
grant execute on function public.ai_tokens_this_month(uuid) to service_role;
grant execute on function public.admin_user_stats() to service_role;
grant execute on function public.admin_daily(integer) to service_role;
grant execute on function public.admin_ai_by_model() to service_role;

-- ---------------------------------------------------------------------------------------------------
-- Photo storage: public-read bucket, unguessable paths, owner-only writes under <user_id>/...
-- ---------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plant-photos', 'plant-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "plant-photos: owner insert" on storage.objects;
create policy "plant-photos: owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'plant-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "plant-photos: owner update" on storage.objects;
create policy "plant-photos: owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'plant-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "plant-photos: owner delete" on storage.objects;
create policy "plant-photos: owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'plant-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
