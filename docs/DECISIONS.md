# Decisions

One line each: decision — reason.

- Expo SDK 58 (latest stable on npm, `expo@58.1.0`), React Native 0.88, React 19.3 — "latest stable" rule.
- Routes in root `app/` (not the template's `src/app/`) — matches the spec's folder ownership; Expo Router falls back to `app/` when `src/app` is absent.
- External docs hosts (docs.expo.dev, ai-sdk.dev, open-meteo.com) are blocked in the build container; API usage was verified against the docs and type definitions shipped inside `node_modules` (e.g. `node_modules/ai/docs`) — still "current docs", just local.
- `npx expo install` run with `EXPO_OFFLINE=1` — api.expo.dev is blocked; versions come from `expo/bundledNativeModules.json`.
- Vercel AI SDK v7 (`ai@7`), Zod 4 — latest stable. v7 is ESM-only, so `ai` is imported only by server code (`src/ai/server/*`, `app/api`), never by Jest-tested client modules.
- Jest via `jest-expo` preset (not Vitest) — first-class Expo/RN support; Vitest + RN needs extra shims.
- ESLint 9 flat config (`eslint-config-expo/flat` + prettier) — eslint-config-expo 58 peers on ESLint 9.
- Temperatures stored in °C, converted only at display — avoids drift and double conversion.
- learnedFactor is _derived_ by folding soil readings over the event history (pure), not stored — schedule stays "never edited by hand" and undo of a reading automatically reverts the factor.
- Feedback multipliers applied directly (bone_dry ×0.8, dry ×0.92, slightly_damp ×1.0, still_wet ×1.15), i.e. an EMA in log space with α=1, clamped to [0.5, 2.0] — matches the spec's numbers and makes the effect visible after one reading.
- Undo implemented as inverse `RepoPatch` stored on each `ActionLog` — one generic mechanism for quick actions, assistant actions and imports.
- Alert ids are deterministic (`type:zoneId:date`) — recomputation dedupes and preserves `dismissedAt`.

## weather

- Test fixtures are real Open-Meteo recordings made 2026-11-30 ~22:50 UTC (forecast for Lisbon 38.7,-9.1 / Berlin 52.5,13.4 / Mumbai 19.1,72.9 with the exact production params, plus geocoding "Lisbon" and "Springfield"), via `src/weather/__fixtures__/record-fixtures.js` — the real response shape, not a hand-written guess.
- Two hand-authored forecast fixtures (`synthetic-berlin-winter`, `synthetic-mumbai-monsoon`, from `make-fixtures.js`) are kept for edge cases late-November data can't guarantee: rain inside the 24 h/12 h windows, heavy monsoon rain, `null` gaps.
- `rate-limited.json` is the real body Open-Meteo returned to this shared IP (`{"error":true,"reason":"Daily API request limit exceeded…"}`) — any `error:true` body (HTTP 200, 400 or 429) or a missing `daily` counts as a failure, so the service falls back.
- Recorder retries 4× with exponential backoff (1/2/4 s) and keeps existing files on failure; Node 22 needs `NODE_USE_ENV_PROXY=1` behind the container proxy.
- Snapshot `locationKey` and cache key come from the _requested_ rounded location, not the response coordinates — Open-Meteo snaps to its grid (a 38.7,-9.1 request came back as 38.649647 → "38.6"), which would split the cache.
- Location keys always use 1-decimal formatting (`toFixed(1)`, e.g. "38.0,-9.0") — a fixed, unambiguous key format.
- Cache stores the raw Open-Meteo response (`leafnote.weather.v1:<lat>,<lon>` → `{v, fetchedAt, response}`) and re-maps it on every read — `today` and the rain windows follow the clock (e.g. past local midnight) without refetching.
- TTL 3 h per rounded location; `force` skips the TTL but still joins an in-flight request; failures are never cached, so the next call retries.
- `clearCache()` writes a `clearedAt` marker instead of deleting keys — the injected storage only has get/set, and the marker also invalidates other instances.
- No cache + failure → `normal` scenario data with `source:'fixture'`, `scenario:'live'`, `stale:true`, `error` — the app always renders and the UI can tell it's an offline estimate.
- Hourly windows treat Open-Meteo's hourly precipitation as "preceding hour" totals: with now floored to the hour (local via `utc_offset_seconds`), last 24 h = (h−24, h], next 12 h = (h, h+12] — exactly 24 / 12 entries, and the current partial hour counts as "next".
- Daily nulls: precipitation/probability → 0; temperatures, humidity, ET0, gusts and UV carry the previous value (a leading gap takes the first known value; an all-null series gets a neutral default) — a gap in a slow-changing quantity is better filled by a neighbour than by 0.
- Scenario `today` uses `Intl` with the location's IANA timezone (UTC fallback); display date math works on ISO date strings — independent of the device timezone.
- `fetchJson` enforces its own timeout (default 10 s) by racing, not only by aborting — some fetch implementations ignore `AbortSignal`.
- City labels drop admin1 when it repeats the city name as a whole word ("Lisbon District", "State of Berlin") or equals the country; "Kansas City, Kansas" is kept.
- City search ids are `geo:<open-meteo id>`; GPS locations are `gps:<lat>,<lon>` labelled "Current location".

## care-engine

- Interval rounded to whole days after clamping to [1, 60] (`clamped` reason when the raw value was outside) — users think in days; day-deltas in the explanation compare rounded intervals with/without each factor and omit 0-day factors.
- Still-wet re-check = max(check + 2 days, normal schedule) — a still-wet reading should never make watering sooner.
- Rain postpone moves nextWaterAt to now + 1 day (dueInDays = 1) even when overdue — "skip today" must not stay overdue.
- Rain credit "today" = `weather.today`; `at` = now; note `"<mm> mm of rain"` (the explanation parses the mm back) — no extra fields on CareEvent.
- Events dated after `now` are ignored by the schedule — guards against clock skew and future-dated imports.
- `getSeason` takes an optional timezone (default UTC) so month boundaries follow the user's local date; `computeSchedule` takes optional `lat`/`hemisphere` (default 45/north).
- Alert defaults without a profile come from `fallbackProfileValues()` (ideal 5–30 °C, lightNeed medium, humidity medium) — one source of defaults for schedule and alerts.
- Zone alert severity = worst plant severity that day; metric = that day's value; indoor cold-glass is always `warning`; dry_air/high_uv escalate to `warning` at <20 % / UV ≥ 11.
- `buildAlerts` keeps existing AI copy (copySource 'ai') while the alert's plantIds are unchanged — otherwise every recompute would overwrite AI copy with templates.
- `derivePlantMood` takes optional `today` to bound "stressed" to today..tomorrow; without it every passed alert counts.
- Fixtures live in `src/core/__tests__/fixtures.ts` with a self-test guarded to run only when Jest runs that file — Jest's default testMatch treats every `__tests__` file as a suite and jest.config is not care-engine's.

## design-system

- Accent vs text-safe colour split (`moss`/`clay`/`water` for fills & icons, `mossInk`/`clayInk`/`waterInk` for text) — brand clay (3.1:1) and water (2.3:1) fail AA as text on paper; tests assert every text pair ≥ 4.5:1 and UI pairs ≥ 3:1 in both themes.
- Dark theme: deep green-black paper `#121A15`, warm off-white ink `#ECE6D9`, lightened moss/clay/water — same roles, re-tuned for AA rather than inverted.
- Font weights encoded in the family name (`Fraunces_600SemiBold`, `Inter_500Medium`…), never `fontWeight` — Android ignores weight for custom families.
- Fonts imported per weight from `@expo-google-fonts/*/<weight>` subpaths — the package index requires every TTF; subpaths bundle only the 6 we use.
- `useAppFonts()` returns true on load _or_ error — a font failure falls back to system fonts instead of hanging the splash.
- Reanimated Jest setup done in jest.setup.js via `jest.doMock` redirects of Reanimated's native-only internals + the official `react-native-reanimated/mock` / `react-native-worklets` mocks — the documented `resolver` lives in jest.config.js, which design-system doesn't own; adding `resolver: 'react-native-reanimated/jest/resolver'` there would make the redirects removable.
- Sheet uses RN `Modal` + `PanResponder` + Reanimated (no gesture-handler) — works identically on iOS/Android/web, needs no GestureHandlerRootView, and gives modal a11y/back-button/Escape for free.
- Shared values in event handlers use `.set()`/`.get()` — React Compiler lint (`react-hooks/immutability`) rejects `.value =` there.
- Web focus rings drawn only for keyboard modality (keydown vs pointerdown tracking) — `:focus-visible` behaviour without CSS; native relies on OS focus highlights.
- Decorative art (icons, illustrations, unlabeled photos) is hidden from screen readers; anything meaningful has a label or adjacent text — mood/alerts/severity are always icon + word.
- Receipts use an inverse surface (the other theme's palette) so they stand apart from content without a new colour; auto-dismiss is a JS timer (testable, deterministic), the progress hairline is purely visual and static under reduced motion.
- Seed photos are SVG vignettes rendered with `preserveAspectRatio="xMidYMid slice"` (cover semantics) and keep their colours in dark mode, like real photos.
- AlertCard is not `role="alert"` — alerts are static page content; live-announcing a list of them on every mount would be noisy. Receipts are the only live region.
- Temperatures converted at display only (`toDisplayTemp`/`formatTemp` exported from `@/ui`).

## ai-services

- `ai`/`@ai-sdk/*` imported only in `src/ai/server/llm.ts` (+ `deps.ts`, which route files use); handlers take an injected `LLM` interface — Jest never loads the ESM-only SDK, no dynamic `import()` needed in the Metro server bundle.
- Default models `gemini-3.5-flash` / `claude-haiku-5-5` / `gpt-5.4-mini` — fast, vision + structured output, present in the installed providers' model-id unions; `AI_MODEL` overrides.
- Mock is the default whenever `AI_PROVIDER` is unset/unknown/`mock` or its key is missing; `/api/health` reports the reason — the app must work with zero config.
- Structured output via `generateText` + `Output.object(schema)`, re-validated with Zod; any LLM error or invalid output falls back to the mock with `source: 'mock'` — one simple failure path instead of repair heuristics.
- Model-facing schemas differ where strict JSON-schema modes struggle: identify asks for 1–5 candidates (normalized to exactly 3, padded from the mock); alert copy uses `perPlantAdvice: [{plantId, advice}]` and is converted to a record — keeps the public contract strict.
- Request schemas use Zod's default strip mode (not `.strict()`): unknown keys such as `lat`/`lon` are silently dropped before any prompt is built — tolerant of client drift, still never forwards coordinates.
- Chat transport is NDJSON (`application/x-ndjson`) of app-level events, not the AI SDK UI stream — trivially parsable on native with `expo/fetch`, and identical for real model and mock.
- Action tools only _propose_ (`execute` returns `{ proposed: true, action, summary }`); the server validates ids against the request's ChatContext and drops actions for unknown plants/zones — the client stays the only writer.
- Chat falls back to the mock only if the LLM fails before emitting anything; a mid-stream failure yields an `error` event + `done` — never mixes two answers.
- Rate limiting is an in-memory sliding window per `x-device-id` (chat 30 / identify 20 / profile 20 / brief 30 / alert-copy 30 per 10 min) — enough for the prototype; resets per server instance.
- Client fallback lives in `createAIClient` (network error, non-2xx, schema-invalid → local mock) so static web hosting / Expo Go without the dev server still work.
- Web uses the browser `fetch` (relative `/api/*`); native uses `expo/fetch` with `EXPO_PUBLIC_API_URL` or the Metro `hostUri` — `expo/fetch` streams `response.body` on native, browser fetch already does on web.
- Mock chat is a rule-based intent engine over ChatContext (move, log, snooze, placement, regenerate, diagnose, due-today, fallback); questions never trigger actions and ambiguous plant names prompt "which one?" instead of guessing.
- Diagnosis copy only cites logged events; with no events it says so explicitly — never invents history.
