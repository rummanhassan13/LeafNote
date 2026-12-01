# Status

_Draft by the docs pass, 2026-12-01. The lead finalises this file after QA and design review._

## What's built

| Loop / screen           | State                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding              | City search or "use my location once", brief time, notifications prompt; "Explore with demo plants" (6 plants, 3 zones, 8 weeks of history).                          |
| Add a plant             | Photo (camera, library or sample) → identify (3 suggestions or type the name) → nickname → placement quiz → AI care profile reveal.                                   |
| Today                   | Brief, "Needs you today", "Skipping today", "Weather watch", "Coming up"; Watered with receipt and Undo; soil-reading sheet; in-app inbox.                            |
| Soil feedback           | Readings fold into a learned factor; still-wet re-checks; every schedule explains itself.                                                                             |
| Weather alerts          | Six rules per zone over three days, template copy upgraded to AI copy, dismissals persist. Developer scenario switcher (normal, heatwave, storm, cold snap, dry air). |
| Plants and plant detail | Responsive grid (2/3/4 columns); care plan, history, log care, check soil, snooze, edit placement, regenerate profile, photos, archive/restore.                       |
| Assistant               | Streaming chat (NDJSON) that proposes actions (log care, move, snooze, regenerate…) applied by the client with receipts and Undo.                                     |
| Settings                | Location, brief time, units, theme, notifications, AI status, export/import JSON, load demo, reset, developer scenarios.                                              |
| Notifications           | Native local scheduling with "How was the soil?" actions; web in-app inbox plus browser notifications while the page is open.                                         |
| Web/PWA                 | `web.output: "server"`, manifest, generated icons, production-only service worker with offline shell.                                                                 |
| AI server               | `/api/identify`, `profile`, `brief`, `alert-copy`, `chat`, `health`; Google / Anthropic / OpenAI via the AI SDK, mock by default, in-memory rate limits.              |

## Definition of Done

| Item                                                               | Status                                                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` clean                                          | Done (2026-12-01)                                                                                                                           |
| `npm run lint` clean (ESLint zero warnings + Prettier)             | Pending QA: Prettier clean; one ESLint error in in-progress `e2e/fixtures.ts` (Playwright fixture `use` trips `react-hooks/rules-of-hooks`) |
| `npm test` passes                                                  | Done: 620 tests in 47 suites pass (2026-12-01)                                                                                              |
| `npm run test:e2e` passes against the web export (phone + desktop) | Pending QA (specs being written in `e2e/`)                                                                                                  |
| Five core loops work end to end on web with the mock AI            | Pending QA                                                                                                                                  |
| Runs on iOS and Android (Expo Go or development build)             | Pending QA: not verified on a device or simulator                                                                                           |
| Notifications: native schedule and soil actions; web inbox         | Unit-tested planner; device behaviour pending QA                                                                                            |
| Light and dark themes meet WCAG AA contrast                        | Done for token pairs (tested); screens pending design review                                                                                |
| Screenshots in `docs/screenshots/`                                 | Pending design review                                                                                                                       |
| Works offline (data, weather fallback, mock AI, PWA shell)         | Implemented; pending QA                                                                                                                     |
| Real AI provider verified with a key                               | Not done (no key available in the build environment)                                                                                        |
| README, AGENTS, DECISIONS, PHASE2, STATUS                          | Done (this file is a draft)                                                                                                                 |

## Known limitations

- **No real AI key tested.** Real-provider paths are covered by unit tests with an injected fake model; the
  default model ids (`gemini-3.5-flash`, `claude-haiku-5-5`, `gpt-5.4-mini`) are taken from the installed
  provider packages but have not been called.
- **Open-Meteo rate limiting from the build container.** The shared IP hit the free tier's daily limit while
  recording fixtures; the service falls back to cache or a neutral estimate, so live weather may look "offline"
  in CI. The free tier is non-commercial and CC BY 4.0; the app does not show an Open-Meteo attribution yet.
- **Native release builds need `EXPO_PUBLIC_API_URL`.** Without it they have no server and every AI call uses the
  on-device mock. The expo-router `origin` / `EXPO_UNSTABLE_DEPLOY_SERVER` auto-linking is not read by the AI
  client.
- **Web notifications are an in-app inbox.** Browser notifications appear only while the page is open; there is
  no web push (Phase 2).
- **Expo Go.** Local notifications work in Expo Go; remote push does not on Android (SDK 53+), and app-config
  details (notification colour, channels, icon) only apply in a development or store build. Leafnote uses no
  remote push yet.
- **Rate limits are in memory** per server instance, keyed by a client-supplied device id.
- **Single device.** No accounts, sync or sharing (Phase 2). Export/import JSON is the only way to move data.
- **Not yet deployed:** no Expo project id, no `eas.json`, placeholder bundle ids (`app.leafnote`).
- **`LICENSE`** is still the create-expo-app template's MIT file (copyright 650 Industries).

## Next steps

1. Finish QA (e2e green on phone and desktop) and design review (screenshots); finalise this file.
2. Test each AI provider with a real key; tune prompts on real outputs.
3. Add Open-Meteo attribution in Settings (or About).
4. `eas init`, real bundle ids, `eas.json`, deploy web + API to Expo Hosting, then a preview native build pointed
   at it with `EXPO_PUBLIC_API_URL`.
5. Verify notifications and soil actions on a physical iOS and Android device (development build).
6. Phase 2 in the order of `docs/PHASE2.md`: auth + Supabase repo, Edge Functions, offline queue, daily run with
   Expo and web push, sharing.
