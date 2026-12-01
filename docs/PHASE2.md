# Phase 2: full stack plan

Phase 1 is local-first: data in AsyncStorage behind `src/data/repo.ts`, AI behind Expo Router API routes,
notifications scheduled locally. Phase 2 makes Leafnote a multi-device, multi-user product without
rewriting screens or the care engine. **Build only when asked.**

## Guiding constraints

- Screens keep talking to `Repo` and the Zustand store; only the `Repo` implementation changes.
- `src/core` stays pure TypeScript and runs unchanged in Deno (Supabase Edge Functions) — it already has no
  React Native imports (enforced by ESLint).
- No exact coordinates leave the device: locations remain rounded to 1 decimal (~11 km).
- The AI still runs only on events, never per reminder.

## 1. Supabase

### Auth

Email magic link, Google and Apple (required on iOS when Google is offered). Use `@supabase/supabase-js` with
`expo-secure-store` for session persistence on native and `localStorage` on web.

### Schema (Postgres, mirrors `src/core/types.ts`)

| Table               | Key columns                                                                                                   | Notes                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `households`        | id, name, created_by                                                                                          | Sharing unit                           |
| `household_members` | household_id, user_id, role (`owner`/`member`)                                                                |                                        |
| `profiles_user`     | user_id, location_label, lat_1dp, lon_1dp, timezone, hemisphere, brief_time, units, theme                     | One row per user                       |
| `zones`             | id, household_id, name, default_setting                                                                       |                                        |
| `plants`            | id, household_id, zone_id, nickname, species jsonb, placement jsonb, status, created_at                       |                                        |
| `plant_photos`      | id, plant_id, storage_path, taken_at                                                                          | Supabase Storage bucket `plant-photos` |
| `plant_profiles`    | id, plant_id, version, data jsonb, model, generated_at                                                        | Unique (plant_id, version)             |
| `care_events`       | id, plant_id, type, soil_reading, note, at, source, days, created_by                                          | Append-only                            |
| `alerts`            | id (`type:zone:date`), household_id, type, severity, zone_ids, plant_ids, valid_for, copy jsonb, dismissed_at |                                        |
| `briefs`            | user_id, date, headline, sentences, items jsonb, generated_by                                                 | Unique (user_id, date)                 |
| `action_log`        | id, user_id, action, label, before, after, undo jsonb, at, undone_at                                          |                                        |
| `push_tokens`       | id, user_id, kind (`expo`/`webpush`), token/subscription jsonb, device_label                                  |                                        |
| `weather_cache`     | location_key, fetched_at, payload jsonb                                                                       | One row per rounded location           |

### Row-level security (on every table)

- Helper `is_member(household_id)` → `exists (select 1 from household_members where user_id = auth.uid() …)`.
- `zones`, `plants`, `alerts`: `using (is_member(household_id))`.
- `plant_photos`, `plant_profiles`, `care_events`: join through `plants.household_id`.
- `profiles_user`, `briefs`, `action_log`, `push_tokens`: `using (user_id = auth.uid())`.
- `weather_cache`: no client access; service role only.
- Storage bucket policies check plant membership from the path prefix `household_id/plant_id/…`.

### Migration of local data

On first sign-in: `repo.exportAll()` → upload photos (data/file URIs → Storage) → insert rows with the
existing ids (UUID-shaped already) in one RPC (`import_local_bundle(bundle jsonb)`) → switch the app to
`SupabaseRepo`. Keep the local bundle until the server confirms, then clear it.

### `SupabaseRepo`

Implements the same `Repo` interface. Reads are served from an in-memory/AsyncStorage mirror; writes go to
an **offline queue** (see §4) and are flushed to Supabase. Realtime subscriptions on `care_events`, `plants`
and `alerts` keep household members in sync and drive `subscribe()`.

## 2. Server logic: Edge Functions

Move `app/api/*` handlers to Supabase Edge Functions (`identify`, `profile`, `brief`, `alert-copy`, `chat`).
`src/ai/server/handlers.ts` is already framework-free (`(body, deps) → Response`) and the AI SDK runs on Deno,
so each function is a thin `Deno.serve` wrapper. Keys move to Supabase secrets. Rate limiting moves from
memory to a Postgres table (`rate_limits(user_id, endpoint, window_start, count)`) or Upstash.

## 3. Scheduled jobs (pg_cron)

Every 15 minutes, `pg_cron` calls the `daily-run` Edge Function, which picks users whose **local** brief
time falls in the window (by `profiles_user.timezone`) and for each:

1. Fetch weather once per rounded `location_key` (shared via `weather_cache`, 3 h TTL).
2. Run `computeDashboard` from `src/core` (unchanged), persist new `rain_credit` events and `alerts`.
3. Compose the brief: AI copy from `brief` (falls back to `templateBrief`), store in `briefs`.
4. Push: Expo Push API for native tokens; Web Push with VAPID keys (`web-push` compatible library on Deno)
   for PWA subscriptions. Watering reminders keep the "How was the soil?" actions; responses hit a
   `care-event` endpoint authenticated by a short-lived signed token.

Idempotency: job writes are keyed by `(user_id, date)`; re-runs are no-ops.

## 4. Offline queue and sync

- Local mutations are written to the mirror immediately (UI stays instant) and appended to a persisted queue
  of `RepoPatch`es with client timestamps.
- A sync worker flushes on reconnect/foreground; care events are append-only so conflicts are rare.
- Plant/zone edits: last-writer-wins per field using `updated_at`; profiles are versioned so concurrent
  regenerations both survive and the highest version wins.
- Undo stays local-first: applying `log.undo` enqueues the inverse patch like any other write.

## 5. Accounts features

- **Household sharing:** invite by link/email to a household (or a single zone via `zone_shares`); members
  see the same plants and care log; receipts show who did what.
- **Vacation mode:** generate a time-boxed share link for a sitter (no account required): read-only plant
  list + one-tap "Watered" and soil readings, writing `care_events` with `source = 'sitter'`; expires
  automatically; the owner gets a summary when it ends.

## 6. Release

- **Expo Build (EAS Build)** profiles: `development` (dev client), `preview` (internal), `production` (stores).
  `eas.json` sets `EXPO_PUBLIC_API_URL`/Supabase URL per profile; `EXPO_UNSTABLE_DEPLOY_SERVER=1` links API
  routes with Expo Hosting where still needed.
- **Expo Hosting** for the PWA and any remaining API routes (`npx expo export -p web && eas deploy`).
- **Privacy policy:** what is stored (plants, photos, rounded location, care log), what goes to AI providers
  (species, placement, city-level climate, photos for identification only), retention and deletion
  (account deletion cascades through RLS-protected tables + storage).
- **Analytics** with no personal text: event names + counts only (e.g. `plant_added`, `watered`,
  `soil_reading{value}`), no nicknames, notes, chat text or coordinates. PostHog/Amplitude with
  IP anonymisation, opt-out in Settings.

## 7. Later features

- **Plant doctor:** photo diagnosis that sends the photo + profile + last 30 days of care events + recent
  weather to a vision model; structured output `{ likelyIssues[{name, confidence, evidence}], actions[],
seeExpert }`; always recommends a local nursery for serious disease/pests.
- **Growth timeline:** monthly photo prompt per plant; side-by-side compare; time-lapse export.
- **Care calendar:** fertilise / rotate / repot reminders driven by `fertilizeEveryDays`,
  `growingSeasonMonths`, `rotateEveryDays`, `repotEveryMonths` (already in the profile), surfaced in the brief.

## Suggested order

1. Auth + schema + RLS + `SupabaseRepo` (read/write, no offline) + migration of local data.
2. Edge Functions for AI; remove API routes from the client build.
3. Offline queue + realtime.
4. pg_cron daily run + Expo Push + Web Push.
5. Household sharing, vacation mode.
6. Release hardening (EAS profiles, privacy policy, analytics).
