# Leafnote: notes for coding agents

Leafnote is an Expo SDK 58 app (Expo Router, React Native 0.88, React 19.3, TypeScript strict) for iOS, Android
and web/PWA. Promise: _the right care for each plant, in its spot, in today's weather._ Read `README.md` for
the product and architecture, `docs/DECISIONS.md` before changing behaviour (most "why is it like this?"
answers are there), and `docs/PHASE2.md` before anything involving accounts, sync or push.

## Expo has changed: do not trust your training data

Expo ships breaking changes every SDK release, and its cloud services were renamed (EAS Hosting is now Expo
Hosting, EAS Build is Expo Build; the `eas` CLI and `eas.json` keep their names). Before writing code that
touches an Expo, EAS or React Native API:

1. Read the major version of `expo` in `package.json` (58).
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v58.0.0/`.
3. For anything else, fetch https://docs.expo.dev/llms.txt and follow its links (append `.md` to any docs URL).
   If `WebFetch` cannot resolve the host, `curl` through the shell may still work; otherwise use the docs and
   type definitions shipped in `node_modules`.

## Commands

```bash
npx expo install <package>  # ALWAYS instead of npm install <pkg>: resolves SDK-compatible versions
npx expo start              # dev server (press w / i / a); also serves app/api/* routes
npm run typecheck           # tsc --noEmit
npm run lint                # eslint --max-warnings=0 && prettier --check .
npm test                    # Jest (jest-expo preset)
npm run check               # typecheck + lint + test: run before declaring any task done
npm run export:web          # expo export -p web → dist/client + dist/server
npm run serve:web           # expo serve: the production export locally, API routes included
npm run test:e2e            # Playwright against the web export (see playwright.config.ts)
npm run format              # prettier --write .
```

## Layout and ownership

Routes live in the **root `app/` directory**, not `src/app/` (the template default). Expo Router uses `app/`
because `src/app` does not exist; do not create `src/app/`. Every file in `app/` is a route, `_layout.tsx`
files define navigators, `+api.ts` files are server-only API routes. Keep non-route code under `src/`.

| Path                 | Contents                                                                                                                                    | Rules                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `app/`               | Routes: `(tabs)/` Today, Plants, Assistant, Settings; `add/` modal stack; `plant/[id]`; `onboarding`; `api/`                                | Screens use `@/state` hooks and actions only, never the repo or AsyncStorage directly.                                         |
| `app/api/*+api.ts`   | `identify`, `profile`, `brief`, `alert-copy`, `chat`, `health`                                                                              | Thin wrappers over `src/ai/server/handlers.ts`. Server only.                                                                   |
| `src/core/`          | Pure domain logic: schedule, alerts, brief, mood, season, `computeDashboard`                                                                | No React, React Native or Expo imports (ESLint `no-restricted-imports`). Must run in Node/Deno for Phase 2.                    |
| `src/core/types.ts`  | The shared contracts for every layer                                                                                                        | Change deliberately; every layer depends on it. Temperatures °C, wind km/h, rain mm; convert only at display.                  |
| `src/data/`          | `Repo` interface, AsyncStorage `localRepo`, undo patches, demo seed, photos                                                                 | All persistence goes through `Repo`. Every mutation carries an inverse `RepoPatch` for Undo.                                   |
| `src/state/`         | Zustand store, hooks, engine sync, AI operations, assistant chat, auth                                                                      | `src/state/index.ts` is the public API for screens.                                                                            |
| `src/backend/`       | Supabase accounts: `contract.ts` (env, tables, API schemas), `client/` (auth, rows, sync), `server/` (auth, AI access, usage, admin routes) | Everything is optional: no Supabase env → local-only, no gating. Schema in `supabase/migrations/`; DB tests `npm run test:db`. |
| `src/ai/`            | Zod schemas, prompts, mock provider, client with fallback; `server/` for handlers and LLM                                                   | `ai` / `@ai-sdk/*` are imported only in `src/ai/server/llm.ts` and `deps.ts` (ESM-only; never in client or Jest-loaded code).  |
| `src/weather/`       | Open-Meteo forecast and geocoding, cache, scenarios, mapper                                                                                 | `getWeather` never rejects: it falls back to stale cache or a synthetic snapshot.                                              |
| `src/notifications/` | Pure `planner.ts`; `os.ts` (native) and `os.web.ts` (web) behind one `index.ts`                                                             | Keep native and web APIs in parity (a test checks it).                                                                         |
| `src/ui/`            | Design tokens, typography, components, illustrations                                                                                        | Text colours must pass WCAG AA in both themes (tested). Use `mossInk`/`clayInk`/`waterInk` for text, not the accent fills.     |
| `src/screens/`       | Screen-level parts shared by routes                                                                                                         |                                                                                                                                |
| `public/`            | `manifest.json`, icons, `sw.js`                                                                                                             | Bump `VERSION` in `sw.js` when caching rules change. Icons come from `scripts/generate-icons.mjs`.                             |
| `e2e/`               | Playwright specs                                                                                                                            | Run against the production export, not the dev server.                                                                         |
| `docs/`              | `PLAN`, `DECISIONS`, `PHASE2`, `STATUS`                                                                                                     | Add a one-line entry to `DECISIONS.md` for any non-obvious choice.                                                             |

Import alias: `@/*` → `src/*`, `@/assets/*` → `assets/*`.

## Contracts to respect

- **Data flow:** `Repo` → Zustand store (`AppData`) → `computeDashboard(data, weather, now)` → screens. The
  schedule is derived, never stored or edited by hand. Rain credits and alerts are persisted by `src/state/sync.ts`.
- **AI on events only:** identify, add/profile, move, regenerate, new alerts (copy), changed brief input, chat.
  Never per reminder or per render.
- **Mock first:** with no `AI_PROVIDER` or no key, the server uses the mock; any LLM error or invalid output
  falls back to the mock; any network error or non-2xx on the client falls back to the on-device mock. New AI
  features need a mock path and must work with zero configuration.
- **Assistant proposes, client applies:** chat tools return proposed actions; the server validates ids against
  the request's context; the client applies them through the store with a receipt and Undo.
- **Privacy:** never send coordinates to Leafnote's server. Locations are rounded to 1 decimal (~11 km) before
  storage; AI requests carry the city label and a weather summary. API keys are server-only: never put them in
  an `EXPO_PUBLIC_*` variable.
- **Determinism:** pass `now` explicitly. Screens read the store `clock`, not `new Date()` in render (React
  Compiler purity lint). Alert ids are `type:zoneId:date`.
- **API base URL:** web uses same-origin `/api/*`; native uses `EXPO_PUBLIC_API_URL`, else the Metro host, else
  the expo-router `origin` plugin value (`extra.router.origin`), else the mock (`src/ai/fetch.ts`).

## Testing

- Unit and component tests sit next to the code in `__tests__/` folders (Jest, `jest-expo`). `__tests__/fixtures.ts`
  and `helpers.ts` are excluded from test discovery.
- Weather tests use real recorded Open-Meteo responses in `src/weather/__fixtures__/`; AI tests inject a fake
  `LLM` and never load the AI SDK.
- Screen tests render real routes with an in-memory repo, offline weather and the mock AI
  (`src/screens/__tests__/helpers.ts`).
- E2E (Playwright) exports the web build and serves it with `expo serve` and `AI_PROVIDER=mock`. Use the
  `testID`s already on screens (e.g. `watered-<plantId>`, `scenario-<name>`, `onboarding-demo`).
- To demo or test weather behaviour, use the developer scenario switcher (Settings → Developer) or
  `buildScenarioSnapshot` from `src/weather/scenarios.ts`; do not hit Open-Meteo from tests.

## Expo rules

- `ios/` and `android/` are generated (Continuous Native Generation) and gitignored. Never create or edit them by
  hand; configure native behaviour in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a
  development build (`npx expo install expo-dev-client`, then `npx expo run:ios|android` or
  `eas build --profile development`).
- Run EAS CLI as `npx eas-cli@latest <command>` if `eas` is not installed globally.
- Prefer Expo modules over third-party libraries. Docs: https://docs.expo.dev/versions/latest/index.md
