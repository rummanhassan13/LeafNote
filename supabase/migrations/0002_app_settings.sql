-- Leafnote: app-wide settings editable from the admin dashboard (AI provider, model, encrypted API keys).
--
-- Run after 0001_init.sql (safe to run again).
-- Security model:
--   * Row level security is ON with NO policies, and all privileges are revoked from anon/authenticated:
--     only the server (secret/service-role key) can read or write this table.
--   * API keys are stored encrypted (AES-256-GCM) by the server; the database never sees plaintext keys,
--     and the admin API never returns them (only the last 4 characters).

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create or replace trigger app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update, delete on public.app_settings to service_role;
