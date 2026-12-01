# Status

_Phase 1 prototype complete — 2026-12-01._

Leafnote runs end to end with zero keys: local-first data, Open-Meteo weather with offline fallbacks, and a
realistic mock AI behind the same API routes a real provider uses. Add a key in `.env` and the same flows use
Google, Anthropic or OpenAI.

## What's built

| Loop / screen           | State                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Onboarding              | City search or "use my location once" (rounded to ~11 km), brief time, °C/°F, notifications; "Explore with demo plants" (6 plants, 3 zones, 8 weeks of history).                                                   |
| Add a plant             | Photo (camera, library or sample) → identify (top 3 or type the name) → nickname → tappable placement quiz → AI care profile reveal with first watering and "why".                                                 |
| Today                   | AI/template brief with "because…" reasons, 3-day weather strip, weather watch, "Needs you today" with Watered / Check soil / Snooze, skips, coming up, in-app inbox.                                               |
| Soil feedback           | "How was the soil?" after every watering and on notification actions; readings tune a learned factor; still-wet re-checks in 2 days; every schedule explains itself.                                               |
| Weather alerts          | Heatwave, heavy rain, strong wind, cold snap, dry air, high UV; placement-weighted, one per type per zone per day; template copy upgraded to AI copy; dismissals persist.                                          |
| Plants and plant detail | Zone-grouped grid with mood states (thriving, thirsty, soggy, stressed); detail with care plan, "why this schedule", history, photos, log care, edit placement, regenerate, archive.                               |
| Assistant               | Streaming chat that reads plants, profiles, history and weather and proposes actions (log care, move, update placement, snooze, regenerate), applied locally with receipts and Undo.                               |
| Settings                | Location, brief time, units, theme, notifications, AI provider status, export/import JSON (validated), load demo, reset, developer weather scenarios, Open-Meteo credit.                                           |
| Notifications           | Native: local schedule for the next 3 days (brief, reminders, alerts) with soil-reading actions. Web: in-app inbox plus browser notifications while the page is open.                                              |
| Web / PWA               | Manifest, brand icons, service worker with an offline shell for every tab; desktop layout with a navigation rail.                                                                                                  |
| AI server               | `/api/identify`, `profile`, `brief`, `alert-copy`, `chat`, `health`; Zod-validated in and out, per-device rate limits, never receives coordinates, mock fallback on any error.                                     |
| AI settings (admin)     | `/admin/ai`: switch provider/model and paste API keys without a redeploy (encrypted, write-only, env as fallback), Test connection; `ADMIN_EMAILS` admins edit, other admins view. Needs `0002`/`0003` migrations. |

## Definition of Done

| Item                                                              | Status | Evidence                                                                                                                                    |
| ----------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx expo start` runs on web                                      | Done   | Dev server and production export driven by Playwright with no console errors.                                                               |
| Runs on iOS and Android (Expo Go or a dev build)                  | Partly | `expo export -p ios -p android` produces Hermes bundles for both; not run on a device or simulator (none in the build container).           |
| Web export installs as a PWA with an offline app shell            | Done   | `pwa` e2e spec: valid manifest + icons, service worker registers, offline reload renders every tab and a deep link.                         |
| Every core loop works with `AI_PROVIDER=mock` and no keys         | Done   | e2e: add plant, morning brief, scenario alerts, soil feedback, assistant actions with Undo — all with the mock.                             |
| …and with a real key in `.env`                                    | Wired  | Provider paths exercised against the AI SDK's mock language model (structured output, image input, tool calls); no real key was available.  |
| Soil feedback visibly changes the next due date and the "why"     | Done   | Unit test (due date moves); e2e `care`: "Bone dry" → "dries out fast" reason appears and learned factor ×0.92 → ×0.74.                      |
| Scenario switcher triggers each alert type; the brief reflects it | Done   | e2e `scenarios`: heatwave, heavy rain + strong wind, cold snap, dry air (with a high-humidity plant); unit tests cover high UV.             |
| Typecheck, lint, unit and e2e tests pass; no console errors       | Done   | `npm run check`: 666 unit tests in 50 suites; `npm run test:e2e`: 33 tests, repeated runs green; every e2e test fails on any console error. |
| `.env.example`, README, DECISIONS, STATUS, PHASE2                 | Done   | Plus `AGENTS.md` for future coding agents.                                                                                                  |

## Known limitations

- **No real AI provider called.** Default models (`gemini-3.5-flash`, `claude-haiku-5-5`, `gpt-5.4-mini`) come
  from the installed provider packages; prompts are untuned against real outputs.
- **Not run on a physical device.** Native notification actions, camera and file storage are unit-tested and
  type-checked but unverified on iOS/Android hardware.
- **High-UV alerts never fire on the demo garden** — its outdoor plants (basil, rose) love full sun. Add a
  sun-sensitive plant on the balcony to see one.
- **Open-Meteo** is free for non-commercial use (CC BY 4.0, credited in the app) and rate-limited; the shared IP
  of the build container hit the daily limit at times, so tests use recorded fixtures.
- **Web notifications are an in-app inbox**; no web push until Phase 2.
- **Rate limits are in memory** per server instance.
- **Accounts are built but not yet connected**: Supabase sign-in, offline-first cloud sync, per-account AI
  allowances with usage logging and the `/admin` dashboard are implemented and tested (unit, PGlite database and
  zero-config e2e tests) but have not run against a live Supabase project yet. Without the Supabase variables
  the app stays local-only.
- **Not deployed**: no Expo project id, no `eas.json`, placeholder bundle ids (`app.leafnote`). Native release
  builds need `EXPO_PUBLIC_API_URL` (or the expo-router `origin`) to reach the API; otherwise they use the
  on-device mock.
- **Desktop plant detail** is a stack screen without the navigation rail (back button only).

## Next steps

1. Test each AI provider with a real key and tune prompts on real outputs.
2. Deploy to Vercel with a custom domain; then `eas init`, real bundle ids, `eas.json` and a preview native build
   pointed at it with `EXPO_PUBLIC_API_URL`.
3. Verify notifications, soil actions and the camera on physical iOS and Android devices (development build).
4. Small polish: navigation rail on desktop plant detail, a "this week" panel for the empty desktop column,
   slightly dimmed sample illustrations in dark mode.
5. Connect Supabase (README → "Accounts with Supabase") and run a live sign-up → sync → admin check.
6. Rest of Phase 2 from `docs/PHASE2.md`: Edge Functions, daily run with
   Expo and web push, household sharing and vacation mode.
