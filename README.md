# Leafnote

_The right care for each plant, in its spot, in today's weather._

Leafnote is a plant-care app for iOS, Android and the web (installable as a PWA). It works out when each plant
needs water from what the plant is, where it sits and what the weather is doing, then learns from what you tell
it about the soil. It runs with zero configuration: data stays on the device, the AI uses a built-in mock until
you add a key, and live weather comes from Open-Meteo with no key at all.

## What it does

1. **Add a plant.** Take or pick a photo (or type the name), confirm the species from three suggestions, answer
   a short placement quiz (window direction, distance, sun hours, heater or AC nearby, pot size and material),
   and get a care profile written for that plant in that spot.
2. **Today.** A morning brief, what needs you today, what is deliberately skipped (rain coming, still wet) and
   what is coming up. One tap logs "Watered", with Undo.
3. **Learn from the soil.** After watering, "How was the soil?" (bone dry / dry / slightly damp / still wet)
   nudges that plant's interval. Every schedule explains itself ("Hot, dry week on the balcony, 2 days sooner").
4. **Weather watch.** Heatwave, heavy rain, strong wind, cold snap, dry air and high UV alerts, grouped by zone
   and only for the plants they actually affect.
5. **Assistant.** Ask questions or tell it what happened ("watered everything on the balcony", "moved Monty to the
   bedroom"). It proposes actions; the app applies them with a receipt and Undo.

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/today-light.png" alt="Today, light theme" width="240"></td>
    <td><img src="docs/screenshots/today-heatwave-light.png" alt="Today during a heatwave scenario" width="240"></td>
    <td><img src="docs/screenshots/plants-light.png" alt="Plants grid" width="240"></td>
  </tr>
  <tr>
    <td align="center">Today</td>
    <td align="center">Heatwave scenario</td>
    <td align="center">Plants</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/plant-detail-light.png" alt="Plant detail with care plan" width="240"></td>
    <td><img src="docs/screenshots/add-quiz-light.png" alt="Placement quiz" width="240"></td>
    <td><img src="docs/screenshots/reveal-light.png" alt="Care profile reveal" width="240"></td>
  </tr>
  <tr>
    <td align="center">Plant detail</td>
    <td align="center">Placement quiz</td>
    <td align="center">Care profile reveal</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/assistant-light.png" alt="Assistant chat" width="240"></td>
    <td><img src="docs/screenshots/today-dark.png" alt="Today, dark theme" width="240"></td>
    <td><img src="docs/screenshots/plants-dark.png" alt="Plants, dark theme" width="240"></td>
  </tr>
  <tr>
    <td align="center">Assistant</td>
    <td align="center">Today, dark</td>
    <td align="center">Plants, dark</td>
  </tr>
</table>

<img src="docs/screenshots/desktop-today-light.png" alt="Today on a desktop browser" width="100%">

## Quick start

Requirements: **Node 22.13+ or 24.3+** (what Expo SDK 58 supports; developed on Node 22) and npm.

```bash
npm install
npx expo start
```

In the Expo CLI, press **w** for the web app, **i** for the iOS Simulator, **a** for an Android emulator, or scan
the QR code with Expo Go on a phone.

- **First run:** onboarding offers **Explore with demo plants**. It loads six plants across three zones (Living
  room, Bedroom, Balcony) with eight weeks of care history, so you immediately see an overdue basil, a soggy
  pothos and a rose due tomorrow. Without a location the demo uses Lisbon.
- **Demo the weather in under a minute:** Settings → Developer → **Weather scenario**. Pick Heatwave, Storm,
  Cold snap or Dry air and go back to Today: the alerts, the brief, the skip list and the schedules all react.
  Pick Live to return to real Open-Meteo data.
- **AI:** with no `.env`, every AI feature uses the built-in mock (Settings → AI shows which provider is active
  and why). Add a key to use a real model; see [Environment variables](#environment-variables).

**Expo Go or a development build?** Expo Go is fine for everything in Leafnote today. The app only schedules
_local_ notifications; the Expo docs state that local notifications remain available in Expo Go, while remote
push notifications are unavailable in Expo Go on Android since SDK 53. App config such as the notification
colour, Android channels and the app icon only applies in a build of your own, so use a development build when
you want the real thing: `npx expo install expo-dev-client`, then `npx expo run:ios` / `npx expo run:android`
(local toolchain) or `eas build --profile development` (cloud, needs an `eas.json`; see
[Deploying](#deploying)).

On a physical phone, the AI requests go to the Metro host (`http://<your-machine>:8081/api/*`), so the phone must
reach your computer. If it cannot, the app quietly falls back to the mock.

## Scripts

| Script               | What it does                                                                         |
| -------------------- | ------------------------------------------------------------------------------------ |
| `npm start`          | `expo start`: dev server for all platforms, including the API routes                 |
| `npm run ios`        | `expo start --ios`                                                                   |
| `npm run android`    | `expo start --android`                                                               |
| `npm run web`        | `expo start --web`                                                                   |
| `npm run typecheck`  | `tsc --noEmit` (TypeScript strict)                                                   |
| `npm run lint`       | ESLint (zero warnings allowed) and `prettier --check .`                              |
| `npm run format`     | `prettier --write .`                                                                 |
| `npm test`           | Jest unit and component tests                                                        |
| `npm run test:watch` | Jest in watch mode                                                                   |
| `npm run test:e2e`   | Playwright against the production web export (exports first, then runs `expo serve`) |
| `npm run export:web` | `expo export -p web`: static client to `dist/client`, API routes to `dist/server`    |
| `npm run serve:web`  | `expo serve`: serves `dist/` locally (client and API routes) like production         |
| `npm run check`      | `typecheck`, `lint` and `test` in one go; run it before you push                     |

## Environment variables

Copy `.env.example` to `.env`. Expo CLI loads it for `expo start` and `expo serve`. Everything is optional.

| Variable                       | Where it is read    | Purpose                                                                                                                             |
| ------------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `AI_PROVIDER`                  | Server (API routes) | `mock`, `google`, `anthropic`, `openai` or `openrouter`. Unset, unknown or missing its key means mock.                              |
| `AI_MODEL`                     | Server              | Optional model id override for the chosen provider.                                                                                 |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Server              | Key for `AI_PROVIDER=google`.                                                                                                       |
| `ANTHROPIC_API_KEY`            | Server              | Key for `AI_PROVIDER=anthropic`.                                                                                                    |
| `OPENAI_API_KEY`               | Server              | Key for `AI_PROVIDER=openai`.                                                                                                       |
| `OPENROUTER_API_KEY`           | Server              | Key for `AI_PROVIDER=openrouter`; `AI_MODEL` takes any OpenRouter id such as `anthropic/claude-haiku-5.5`.                          |
| `EXPO_PUBLIC_API_URL`          | Client (inlined)    | Absolute origin of the API server, e.g. `https://leafnote.expo.app`. Needed for native release builds; web uses same-origin `/api`. |

Default models (fast, vision-capable, structured output):

| Provider     | Default model             |
| ------------ | ------------------------- |
| `google`     | `gemini-3.5-flash`        |
| `anthropic`  | `claude-haiku-5-5`        |
| `openai`     | `gpt-5.4-mini`            |
| `openrouter` | `google/gemini-3.5-flash` |

With accounts set up (below), the provider, model and keys can also be changed from the admin dashboard
(`/admin/ai`) without a redeploy; these env vars then act as the defaults and fallback.

Keys are read only by the API routes in `app/api/*` (through `src/ai/server/`), which never ship in the client
bundle. **Never prefix a key with `EXPO_PUBLIC_`**: anything with that prefix is inlined into the app and visible
to every user. `GET /api/health` reports the active provider, model and, when mocked, the reason. If a real model
call fails or returns something that does not validate, that request falls back to the mock; if the server cannot
be reached at all, the client falls back to the same mock on the device.

## To connect

The app is complete without any of these. Each line says what is a placeholder today and how to make it real.

| Piece                       | Today                                                                                                   | To connect                                                                                                                                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AI provider                 | Built-in mock (rule-based identify, profiles, brief, alert copy and chat)                               | Set `AI_PROVIDER` and the matching key in `.env` (local) or in Expo environment variables (hosted, below). Check Settings → AI or `/api/health`.                                                                                                                                                                                     |
| Accounts, cloud sync, admin | Off: local-only, no sign-in                                                                             | Create a Supabase project, run `supabase/migrations/0001_init.sql`, set the Supabase variables (see "Accounts with Supabase").                                                                                                                                                                                                       |
| API origin for native apps  | Dev builds and Expo Go use the Metro host; release builds without an origin fall back to the mock       | Deploy the API (below) and build with `EXPO_PUBLIC_API_URL=https://<your-deployment>`, or set the expo-router plugin `origin` in `app.json` (read from `extra.router.origin` as a fallback).                                                                                                                                         |
| Web/PWA and API hosting     | Not deployed                                                                                            | Expo Hosting (formerly EAS Hosting): see [Deploying](#deploying).                                                                                                                                                                                                                                                                    |
| Expo project id, bundle ids | No `extra.eas.projectId` or `owner` in `app.json`; bundle id / package are `app.leafnote` (placeholder) | Change `ios.bundleIdentifier` and `android.package` to ids you own, then run `eas init` to create the project and write its id into `app.json`.                                                                                                                                                                                      |
| Expo push (native)          | Phase 2. Notifications are scheduled locally on the device                                              | Needs the project id above, push credentials (APNs key, FCM V1 service account) and a server that sends through the Expo Push API on a schedule. See [docs/PHASE2.md](docs/PHASE2.md) §3.                                                                                                                                            |
| Web push                    | Phase 2. Web uses an in-app inbox plus a browser notification while the page is open                    | VAPID keys, a push subscription stored per user and a `push` handler in `public/sw.js`. See [docs/PHASE2.md](docs/PHASE2.md) §3.                                                                                                                                                                                                     |
| Weather                     | Live [Open-Meteo](https://open-meteo.com) forecast and geocoding, no key                                | Nothing to configure. The free API is for non-commercial use (under 10,000 calls/day, 5,000/hour, 600/minute) and is CC BY 4.0, so a commercial launch needs a paid plan and an attribution line in the app. Leafnote caches each rounded location for 3 hours, and on failure serves the stale cache or a neutral offline estimate. |

### Connecting a real AI provider locally

```bash
cp .env.example .env
# then in .env:
AI_PROVIDER=anthropic          # or google / openai / openrouter
ANTHROPIC_API_KEY=...          # the matching key
# AI_MODEL=...                 # optional override
npx expo start                 # restart after editing .env
```

## Architecture

```
app/                  Expo Router routes (root app/, not src/app/)
  (tabs)/             Today, Plants, Assistant, Settings
  add/                add-plant modal stack: photo → identify → name → place → reveal
  plant/[id].tsx      plant detail
  onboarding.tsx      first run (gated with Stack.Protected)
  api/*+api.ts        server-only API routes: identify, profile, brief, alert-copy, chat, health
  +html.tsx           web document: PWA manifest, theme colours, service-worker registration
src/core/             pure TypeScript domain logic, no React/Expo imports (enforced by ESLint)
  types.ts            shared contracts for every layer
  schedule/ alerts/ brief/  watering engine, alert rules, brief composition
  dashboard.ts        computeDashboard(data, weather, now): the single facade screens use
src/data/             Repo interface, AsyncStorage implementation, undo patches, demo seed, photos
src/state/            Zustand store, hooks, engine sync, AI operations, assistant chat
src/ai/               Zod schemas, prompts, mock provider, client with fallback; server/ for API handlers
src/weather/          Open-Meteo forecast and geocoding, cache, scenarios, mapper
src/notifications/    pure planner + native (os.ts) and web (os.web.ts) implementations
src/ui/               design tokens, typography, components, illustrations
src/screens/          screen-level parts shared by routes
public/               manifest.json, icons, sw.js
e2e/                  Playwright specs against the web export
docs/                 PLAN, DECISIONS, PHASE2, STATUS
```

### Data flow

```
Repo (AsyncStorage) ──► Zustand store (AppData snapshot) ──► computeDashboard(data, weather, now) ──► screens
        ▲                                                         │
        └──────── actions (water, check soil, snooze, move…) ◄─────┘   every action stores an inverse patch → Undo
```

- Screens never talk to storage directly: they read hooks from `@/state` and call store actions. The store
  writes through the `Repo` interface (`src/data/repo.ts`), so Phase 2 can swap in a Supabase implementation
  without touching screens.
- Weather comes from `src/weather` (or a canned scenario) and is fed into `computeDashboard`, which returns
  schedules, moods, alerts, rain credits and the brief input. It is pure and deterministic for a given input.
- **AI is called on events only:** adding a plant (identify, profile), moving or regenerating, a new set of
  alerts (copy), a changed brief input (brief) and chat. Never per reminder or per render. Each call goes to
  `/api/*`; any network error, non-2xx or invalid response falls back to the local mock.

### Care engine

```
interval = clamp(base[season] × learned × weather, 1, 60) days, rounded
next     = last watering (or rain credit, or date added) + interval
```

- **Base:** the profile's interval for the current season (hemisphere- and timezone-aware).
- **Learned factor:** every soil reading multiplies it (bone dry ×0.8, dry ×0.92, slightly damp ×1.0, still wet
  ×1.15), clamped to 0.5–2.0. It is derived from the event history, so undoing a reading reverts it.
- **Weather factor:** `clamp((3.5 / mean ET0 of the last 3 days) ^ exposure, 0.6, 1.5)`, with exposure 1.0 for
  outdoor ground or pot, 0.6 balcony, 0.2 window, 0.1 indoor. A forecast day of 35 °C or more in the next three
  days multiplies it by 0.85 for open-air plants.
- **Rain:** 5 mm or more in the last 24 h logs an automatic `rain_credit` (counts as a watering) for plants in
  the ground or in outdoor pots. If such a plant is due and 5 mm or more is forecast in the next 12 h at 70 % or
  more, it is postponed by a day.
- **Feedback:** "still wet" schedules a re-check two days later (never sooner than the normal date). High rot risk
  or drought-tolerant plants get "check the soil" reminders instead of "water".

### Alert rules

Evaluated per plant for today and the next two days; one alert per type per zone, on the first day it triggers.

| Alert       | Applies to                                           | Triggers when                                              | Escalates when      |
| ----------- | ---------------------------------------------------- | ---------------------------------------------------------- | ------------------- |
| Heatwave    | Balcony and outdoor                                  | max ≥ max(35 °C, plant's ideal max + 5 °C)                 | severe at 4 °C over |
| Heavy rain  | Balcony and outdoor                                  | rain ≥ 10 mm                                               | severe at ≥ 25 mm   |
| Strong wind | Balcony and outdoor                                  | gusts ≥ 50 km/h                                            | severe at ≥ 75 km/h |
| Cold snap   | Balcony and outdoor                                  | min ≤ plant's ideal minimum                                | severe at ≤ 0 °C    |
| Cold snap   | Window plants on the sill or within 1 m              | min ≤ 3 °C (always a warning)                              | n/a                 |
| Dry air     | Plants with high humidity need                       | mean humidity < 30 % (< 40 % next to a heater or AC); info | warning at < 20 %   |
| High UV     | Balcony and outdoor, unless the plant wants full sun | UV ≥ 8; info                                               | warning at UV ≥ 11  |

Alert ids are deterministic (`type:zone:date`), so recomputing never duplicates them and dismissals stick.

### Privacy

- Locations are stored rounded to one decimal (about 11 km). "Use my location once" rounds before storing.
- Leafnote's own server never receives coordinates: AI requests carry the city label and a weather summary only,
  and the request schemas strip unknown fields such as `lat`/`lon`. Rounded coordinates go only to Open-Meteo,
  straight from the device.
- Photos are sent to the AI only for identification. Everything else stays on the device; Settings can export
  your data as JSON, import it back, or reset everything.

### Offline and PWA

- All data lives on the device (AsyncStorage, `localStorage` on web), so the app works without a network.
- Weather is cached for 3 hours per rounded location. Offline, the app shows the stale forecast or, with no cache,
  a neutral estimate marked as such.
- AI calls fall back to the on-device mock.
- The web build ships a manifest, icons and a service worker (`public/sw.js`), registered only in production
  exports (`?sw=1` opts in during development, `?sw=0` unregisters it). Pages are network-first with a cached
  shell fallback; hashed bundles, fonts and icons are stale-while-revalidate; `/api/*` and cross-origin requests
  (weather) are never cached. The first visit precaches what `/` links to, so it works offline straight away.

### Notifications

- **iOS and Android:** local notifications scheduled with `expo-notifications` for the next three days and
  re-planned whenever data changes or the app comes to the foreground: the morning brief at your brief time,
  watering reminders 30 minutes later (grouped when more than three plants are due), and warning or severe alerts
  (cold snaps the evening before at 18:00). Reminders carry **"How was the soil?"** actions: Dry, Still wet and
  Snooze 1 day on Android (three buttons is the limit), all four readings plus Snooze on iOS.
- **Web:** there is no background scheduling. Due items land in the in-app inbox on Today, and while the page is
  open, items that just came due are also shown as browser notifications if you allowed them.

## Testing

```bash
npm run check        # typecheck + lint + unit tests
npm run test:e2e     # end-to-end (first run on a new machine: npx playwright install chromium)
```

**Unit and component tests (Jest, `jest-expo`):** 666 tests in 50 suites, all passing.

| Area                | Suites | Tests | Covers                                                                                            |
| ------------------- | -----: | ----: | ------------------------------------------------------------------------------------------------- |
| `src/core`          |     16 |   258 | schedule, learned factor, weather factor, rain, alerts, brief, mood, seasons, dashboard           |
| `src/ui`            |     11 |   115 | components, theme, WCAG contrast of every colour pair in both themes                              |
| `src/weather`       |      6 |   104 | Open-Meteo parsing against recorded responses, cache and TTL, fallbacks, scenarios, geocoding     |
| `src/ai`            |      5 |    91 | schemas, prompts, provider config, handlers, mock provider, client fallback, chat stream          |
| `src/data`          |      5 |    57 | local repo, undo patches, import validation, demo seed across seasons/DST, every weather scenario |
| `src/notifications` |      3 |    27 | planner, response handling, native/web API parity                                                 |
| `src/screens`       |      3 |     7 | real routes rendered with in-memory repo: Today, placement quiz, Assistant                        |
| `src/state`         |      1 |     7 | store actions, undo, soil feedback, chat actions, brief freshness                                 |

**End-to-end (Playwright):** `npm run test:e2e` runs `expo export -p web`, serves `dist/` with `expo serve`
(including the API routes, with `AI_PROVIDER=mock`) and runs the specs in `e2e/` at phone size (390×844), with a
desktop (1280×800) smoke pass: 33 tests in 9 specs (smoke, add-plant, care, scenarios, assistant, pwa,
onboarding, plant, data), about 50 s including the export, with Open-Meteo answered from recorded fixtures and
the browser clock pinned. Any browser console error fails a test. Set `E2E_SKIP_EXPORT=1` to reuse an existing `dist/`. Service workers are blocked
during e2e so every run hits the fresh build.

## Accounts with Supabase

Accounts are optional. With no Supabase variables Leafnote stays local-only (no sign-in, data on the device).
With them, people create an account, their plants sync to Postgres across devices, AI calls are tied to the
account (on/off and a monthly token allowance per user), and admins get a dashboard at `/admin`.

**1. Create the database.** In a new Supabase project open **SQL Editor**, paste
`supabase/migrations/0001_init.sql` and run it (safe to run again). It creates `profiles` (one per user,
created automatically at sign-up), `zones`, `plants`, `plant_profiles`, `care_events`, `ai_usage`, the
`plant-photos` storage bucket, admin statistics functions, and row level security on every table: a user can
only ever read or change their own rows, and cannot make themselves admin or raise their own AI allowance.

Then run `supabase/migrations/0002_app_settings.sql` (server-only `app_settings` table for the dashboard's AI
settings) and `supabase/migrations/0003_ai_usage_test_endpoint.sql` (lets "Test connection" calls be logged
in `ai_usage`). Both are safe to run again. Without 0002 the AI settings page is read-only and the server env
applies; without 0003 test calls work but aren't logged.

**2. Auth settings** (Supabase → Authentication → URL Configuration): set **Site URL** to your web address
(e.g. `https://leafnote.vercel.app` or your domain) and add redirect URLs `https://<your-domain>/auth/sign-in`,
`https://<your-domain>/auth/update-password` and `http://localhost:8081/**`. Email confirmation can be on
(people see "Check your inbox") or off. On iOS/Android, confirmation and reset links open the web app; people
then sign in on the phone with their password.

**3. Environment variables** (Vercel → Project → Settings → Environment Variables, then redeploy — the
`EXPO_PUBLIC_*` values are baked in at build time):

| Variable                               | Where  | Value                                                                                    |
| -------------------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`             | Client | Project URL (Settings → API). Public.                                                    |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client | Publishable key (`sb_publishable_…`) or legacy anon key. Public; RLS protects data.      |
| `SUPABASE_URL`                         | Server | Same project URL.                                                                        |
| `SUPABASE_SECRET_KEY`                  | Server | Secret key (`sb_secret_…`) or legacy service_role key. **Never** `EXPO_PUBLIC_`.         |
| `ADMIN_EMAILS`                         | Server | Your email(s), comma-separated, for `/admin`.                                            |
| `AI_DEFAULT_MONTHLY_TOKENS`            | Server | Optional; default `200000` tokens per account per month.                                 |
| `AI_REQUIRE_ACCOUNT`                   | Server | Optional; `false` lets signed-out visitors use the real AI (default: account required).  |
| `SETTINGS_ENCRYPTION_KEY`              | Server | Optional; encrypts API keys saved in `/admin/ai` (default: derived from the secret key). |
| `EXPO_PUBLIC_ALLOW_GUEST`              | Client | Optional; `0` requires an account to use the app at all.                                 |

**4. Check it.** Sign up in the app, then open Settings → Account (sync status, AI used this month) and
Settings → Admin dashboard (as an `ADMIN_EMAILS` user). `/api/me` returns your account when signed in.

**How it behaves**

- **Offline-first sync.** The app always reads and writes on the device first; a background engine pushes
  changes (with retry) and pulls on sign-in. On the first sign-in on a device that already has plants, people
  choose _Keep these plants in your account_ or _Start fresh_. Signing out wipes plant data from the device.
  Photos upload to the `plant-photos` bucket under the user's folder.
- **AI per account.** Signed-out visitors get the built-in mock answers. For signed-in users each real AI call
  is checked (AI enabled? under this month's allowance?) and logged to `ai_usage` with provider, model and
  token counts. A refused call falls back to the mock and the app says why.
- **Admin dashboard (`/admin`).** Sign-ups, active users, plants, AI calls and tokens (30-day chart, by model),
  a searchable users table, and per-user controls: AI on/off, monthly allowance, admin. Admins come from
  `ADMIN_EMAILS` or `profiles.is_admin`.
- **AI settings (`/admin/ai`).** Switch provider (Anthropic, Google Gemini, OpenAI, OpenRouter, Mock) and model,
  paste API keys and run **Test connection**, no redeploy needed. Saved values override the env per field
  (provider, model, key) and reach every server instance within 30 seconds; clear a value to fall back to the
  env vars, which keep working as defaults. Keys are encrypted (AES-256-GCM) before they reach the database
  and are never shown again (only the last 4 characters). The encryption key is `SETTINGS_ENCRYPTION_KEY` if
  set, else derived from `SUPABASE_SECRET_KEY`: changing either makes saved keys unreadable (the server
  falls back to the env key and the page asks you to paste them again). Only `ADMIN_EMAILS` admins can
  change AI settings; admins made in the dashboard can view them.
- **Deleting an account** (Settings → Account) removes the user's photos, profile and all plant data.

## Deploying

Prepared, not yet executed. Expo's services were renamed (EAS Hosting is now Expo Hosting, EAS Build is Expo
Build); the CLI is still `eas` and the config file is still `eas.json`.

### Web/PWA and API routes: Expo Hosting

`app.json` already sets `web.output: "server"`, which exports the API routes alongside the static pages.

```bash
npm install --global eas-cli   # or use npx eas-cli@latest
eas login
eas init                        # once: creates the Expo project and writes its id into app.json

# Server-side keys as Expo environment variables (plain text or sensitive; Hosting cannot use "secret")
eas env:set --name AI_PROVIDER --value anthropic --environment production --visibility plaintext
eas env:set --name ANTHROPIC_API_KEY --value <key> --environment production --visibility sensitive

npx expo export --platform web
eas deploy --environment production          # preview URL
eas deploy --environment production --prod   # promote to production
```

`eas deploy --environment production` uploads that environment's variables with the API routes. Deployments are
immutable: after changing a variable, export and deploy again. `EXPO_PUBLIC_*` values are inlined at
`npx expo export`, so set them in `.env` / `.env.local` before exporting (web does not need `EXPO_PUBLIC_API_URL`).

### Native store builds: Expo Build

There is no `eas.json` yet, and `expo-dev-client` is not installed. A minimal starting point:

```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "development": { "developmentClient": true, "distribution": "internal" },
    "preview": {
      "distribution": "internal",
      "env": { "EXPO_PUBLIC_API_URL": "https://<your-subdomain>.expo.app" }
    },
    "production": {
      "autoIncrement": true,
      "env": { "EXPO_PUBLIC_API_URL": "https://<your-subdomain>.expo.app" }
    }
  },
  "submit": { "production": {} }
}
```

Then `eas build --platform ios --profile production` (or `android`) and `eas submit`. Set real bundle ids first,
and make sure the API is deployed, otherwise release builds run on the mock.

### Vercel

`vercel.json` and `api/index.ts` are included (Expo's Vercel adapter, `expo-server/adapter/vercel`). Vercel runs
`expo export -p web`, serves `dist/client` (bundles, icons, `manifest.json`, `sw.js`) as static files and sends
every other request (pages and `/api/*`) to one serverless function built from `dist/server`.

1. Import the GitHub repo in Vercel (framework preset: **Other**; leave build/output settings to `vercel.json`).
2. Optional, for a real AI provider: add `AI_PROVIDER`, the matching key (e.g. `GOOGLE_GENERATIVE_AI_API_KEY`)
   and `AI_MODEL` under Project → Settings → Environment Variables. With none set, the deployment uses the mock.
3. Deploy. Check `https://<your-app>.vercel.app/api/health`: it reports the active provider.
4. For native release builds, set `EXPO_PUBLIC_API_URL=https://<your-app>.vercel.app` when building.

Or from the CLI: `npx vercel build && npx vercel deploy --prebuilt`.

## More

- [docs/PHASE2.md](docs/PHASE2.md): accounts, Supabase, server-side daily run, Expo and web push, sharing.
- [docs/DECISIONS.md](docs/DECISIONS.md): every non-obvious decision, one line each.
- [docs/PLAN.md](docs/PLAN.md) and [docs/STATUS.md](docs/STATUS.md): build plan and current status.
- [AGENTS.md](AGENTS.md): orientation for coding agents.

## License

MIT — see [LICENSE](LICENSE). Weather data by [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).
