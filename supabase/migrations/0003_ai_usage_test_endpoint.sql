-- Leafnote: allow ai_usage rows for the admin dashboard's "Test connection" (endpoint = 'test').
--
-- Run after 0001_init.sql (safe to run again). Without it, test calls still work; only their usage row
-- is rejected by the check constraint (the server logs that and carries on).

alter table public.ai_usage drop constraint if exists ai_usage_endpoint_check;
alter table public.ai_usage
  add constraint ai_usage_endpoint_check
  check (endpoint in ('identify', 'profile', 'brief', 'alert-copy', 'chat', 'test'));
