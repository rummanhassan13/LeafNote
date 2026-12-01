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

## platform

- Demo seed places each plant's last watering from its mock profile's interval for the current season (base × learned factor, neutral weather) instead of fixed dates — the dashboard shows Basil overdue, Goldie soggy (still-wet check yesterday), Rosie due tomorrow and the rest thriving in any season/hemisphere, tested across months, DST and a missing location.
- Seed mirrors `computeDashboard`'s defaults (UTC, lat 45, north) when `settings.location` is null and builds the profile climate from `DEMO_LOCATION` with no weather — the seed's schedule always lines up with what the engine computes.
- Rosie the rose is `outdoor_pot` (open corner of the balcony) — rain-exposed, so the storm scenario demonstrates rain credit/skip on the demo data.
- Soil readings only on the most recent waterings, mostly neutral (`slightly_damp`) — every reading multiplies the learned factor, so a reading on each of ~25 basil waterings would clamp it to 0.5.
- Shared `zonedTime(date, h, m, tz)` helper via `Intl` offsets (two-pass for DST) in `src/notifications/time.ts` — no date library; used by the planner and the seed.
- Notifications split into a pure `planner.ts` + `os.ts`/`os.web.ts` platform modules re-exported by one `index.ts` — Metro picks the platform file; the hook and planner are shared; a compile-time test asserts API parity.
- Reminders fire 30 min after the brief (after the brief, carrying the soil-reading actions); a missed morning slot today moves to 18:00 — an evening nudge only if the plant is still due (watering re-syncs and cancels it).
- More than 3 plants due the same day → one grouped reminder — avoids a burst of notifications.
- Future due dates are projected as nextWaterAt, then +intervalDays (assuming each reminder is acted on) — re-planned on every sync, so drift self-corrects.
- Only warning/severe alerts get their own notification (info ones are mentioned in the brief); cold snaps fire at 18:00 the evening before — time to bring plants in.
- Native sync cancels every scheduled notification whose `data.leafnote === 1` and reschedules the plan (DATE triggers, ids = plan ids) — simplest correct diff; plans are ≤48 items, under iOS's 64 cap.
- Android reminder category has 3 buttons (Dry / Still wet / Snooze 1 day); iOS gets all 4 readings + snooze — Android shows at most three actions; the full picker is one tap away in the app.
- Action buttons use `opensAppToForeground: true` — JS listeners don't run for background actions when the app is killed, and a lost soil reading is worse than opening the app.
- In-app inbox is filled on both platforms (today's items whose time has passed, deduped by stable id, never re-added so `readAt` survives), independent of the notifications toggle — it's quiet, in-app; the toggle governs OS/browser notifications only.
- Web browser notifications only for items that came due within the last 10 minutes (a timer re-syncs at the next planned time while the page is open), shown via the service-worker registration when present — no burst of stale morning items on open; Android Chrome requires `showNotification`.
- `useNotificationSync` keys re-syncs on a fingerprint of plan inputs (+ hour bucket of the store clock), debounced 1.5 s, plus AppState → active — inbox writes don't change the key, so syncing never loops.
- Photos: one `photos.ts` with a `Platform.OS === 'web'` branch (no `.web.ts`) — expo-file-system has web stubs, only native calls it; native copies the JPEG into `<documents>/photos/`, web inlines a data URI.
- Camera denial throws `PhotoPermissionError` (cancel → `null`); library needs no permission — the UI can explain a denial instead of silently doing nothing.
- Resize to 1024 px long edge via `ImageManipulator.manipulate().resize().renderAsync()` + `saveAsync({ JPEG, compress 0.7, base64 })`; images with unknown size (Android may report 0) are rendered once to measure.
- Brand mark: a line-drawn sprout (stem, broad leaf with midrib, small leaf) growing from a ruled "note" line, paper on moss; all bitmaps generated from one SVG by `scripts/generate-icons.mjs` with Playwright Chromium — favicon drops the midrib and thickens strokes to stay legible at 48 px.
- Android adaptive icon background colour set to moss (`#5B7553`) to match the generated background layer.
- `+html.tsx` colours come from `palettes` in `src/ui/tokens.ts` (dark body/theme-color `#121A15`, not `#151A16`) — the HTML background matches the app's own dark paper with no seam.
- Service worker registered on window load only when `process.env.NODE_ENV === 'production'` (baked in at render), opt-in in dev with `?sw=1`, `?sw=0` unregisters — dev/Metro never gets a caching SW; exports (incl. e2e against `expo serve`) do.
- SW: navigations network-first → cached page → cached `/`; `/_expo/static`, `/assets` (fonts), `/icons` stale-while-revalidate (hashed); `/api/**` and all cross-origin requests untouched; install also precaches the bundles/fonts linked from `/` — the very first visit works offline. Runtime cache trimmed to 80 entries.

## screens

- Onboarding gate via `Stack.Protected` (`guard={onboarded}` around tabs/plant/add, `!onboarded` around onboarding) — flipping `settings.onboarded` (finish, demo, reset) redirects automatically; no manual redirect effects.
- Root renders nothing until fonts + `init()` settle (splash held); an init error shows a calm retry screen instead of a blank app.
- JS tabs (`expo-router/js-tabs`, the non-deprecated import) with a custom `tabBar` — full control of the paper/hairline look; active tab = moss + a short rule (not colour alone); inbox unread count badges Today.
- Own `DueItem` (src/screens) instead of `DueRow` — DueRow hard-codes `due-watered` testIDs; e2e needs `watered-<plantId>`. Same layout, ripple and haptics.
- Chat receipts rendered as ChatBubble children (`ChatReceiptRow`) — the built-in receipt block has no `receipt-undo` testID and holds only one receipt per message.
- One quick-care hook (`useQuickCare`) shared by Today and the plant page: Watered → receipt+Undo → soil sheet → `setSoilReading` → "Got it — next drink Thursday" recomputed from the store; the sheet also offers "Didn't water after all" because a modal sheet covers the floating receipt.
- Check soil: still wet → `checkSoil(id,'still_wet')`; any other reading → "Give it a drink" with Watered → `water([id], { soilReading })` (no separate check event).
- Placement quiz auto-advances on tap with Back/Next for edits; skips window questions unless "By a window", AC/heater for open-air plants, pot questions for in-ground; zone step offers existing zones, a free-text new zone and suggestions; an unnamed new zone defaults by setting (Living room/Balcony/Garden/Patio).
- Add flow is a nested modal stack (`app/add/{index,identify,name,place,reveal}`) sharing an in-memory zustand draft; a refresh mid-flow redirects to step 1. Close = parent stack `goBack()`; generation replaces `place` with `reveal?id=` so Back can't re-submit.
- Sample photos (`seed:<key>` uri + placeholder base64 + `hint: 'seed:<key>'`) make identification demoable without a camera; real-model servers fall back to the mock for them.
- Plant photo add and archive/restore go through `useAppStore.getState().run({ patch: { upsertPlants } })` — undoable like every other action.
- Inbox "mark read" goes through the store's `markInboxRead` action (added by the lead during integration).
- Settings import: web picks a `.json` file via a transient `<input type=file>`; native pastes JSON into a sheet — no document-picker dependency. Export: web Blob download `leafnote-export-YYYY-MM-DD.json`, native `Share.share({ message })`.
- Destructive/replacing actions (Load demo, Reset) confirm in a Sheet, not `Alert.alert` — Alert is a no-op on react-native-web.
- Plants grid: rows of N equal `flex:1` cells (2 / 3 / 4 columns at <680 / <1000 / ≥1000 px) inside a 1120 px max width; other screens keep Screen's 720 px measure.
- Dates/greeting read the store `clock`, never `new Date()` in render (React Compiler purity lint); city search debounced 320 ms with AbortController.
- Screen tests render real routes with in-memory repo, offline weather and the mock AI (shared `__tests__/helpers.ts`); `expo-router` is mocked only where a route imports `router`.

## lead (integration)

- Native API base URL falls back to the expo-router `origin` plugin value (`extra.router.origin`) after `EXPO_PUBLIC_API_URL` and the dev host — so either setting connects release builds.
- LICENSE replaced with MIT for "the Pattay authors" — the template's file named Expo as copyright holder.
- Learned-factor explanation is shown whenever soil feedback moved the factor ≥5%, even if the whole-day date didn't move — DoD requires visible feedback on short intervals.
- React Native a11y props on react-native-svg are mapped to ARIA on web (`src/ui/svgA11y.ts`) — RN-only props leaked to the DOM and logged React errors.

## qa

- E2E runs against the production export (`expo export -p web && expo serve --port 8091`, `AI_PROVIDER=mock`); `reuseExistingServer` outside CI, `E2E_SKIP_EXPORT=1` reuses `dist/` — exercises API routes and the real service worker, not Metro.
- Phone project (390×844, touch) runs every spec; desktop (1280×800) runs the smoke spec only — breadth on the primary form factor, a layout sanity check on the other.
- Open-Meteo forecast and geocoding are fulfilled from the recorded Lisbon fixtures and the browser clock is pinned to 2026-12-01 09:30 (inside the recording) with `page.clock.setFixedTime` — the live API is rate-limited, and seed, "today" and forecast stay aligned on any future date.
- Demo-based specs pin the `normal` scenario first — real (cool, damp) Lisbon weather stretches intervals, so the seed's "Basil overdue" isn't due under live weather.
- Every `console.error` / `pageerror` fails a test; the only allowance is `net::ERR_INTERNET_DISCONNECTED` inside the offline spec (the brief request is expected to fail there and fall back to the local mock).
- Playwright fixture callbacks are named `provide`, not `use` — the React rules-of-hooks lint flags `use(...)`.
- Normal, Storm and Dry-air scenario lows raised above 18 °C — the cold-snap rule also fires at a plant's own comfortable minimum, so their 12–14 °C lows put a "Cold snap" alert (and headline) on Basil in every scenario; a seed × scenario integration test now pins each scenario's alerts.
- Dry air raises nothing on the demo garden by design (no plant there needs high humidity); the e2e adds a Boston fern to show `alert-card-dry_air`.
- `briefKey` includes the location label and weather summary — a brief generated before the forecast arrived, or before a scenario/location switch that adds no alert, stayed weatherless or stale all day.
- The brief's weather summary follows `settings.units` — °F users got °C in the brief.
- Imports are validated with Zod before anything is replaced (`src/data/importValidate.ts`): malformed zones/plants/profiles/events refuse the import with a reason, invalid derived records (alerts, log, inbox, brief) are dropped, settings merge field by field, the device id is kept — a plant without `placement` used to blank every screen on every launch.
- Web import errors are shown as a receipt (minimal `settings.tsx` change) — the error text lived in the native paste sheet, so a refused web import failed silently.
- Service worker (`VERSION` v2) precaches the lazy route chunks the entry bundle references and re-checks after each online navigation — offline, opening a tab not visited online threw "Loading module … failed".
- Mock copy says "an east-facing window" (`article()` in `src/ai/mock/util.ts`).
- Chip selection is asserted via its check icon, not `aria-checked` — react-native-web 0.21 ignores `accessibilityState`, so radios, switches and tabs expose no checked/selected state on web (open issue for `src/ui`).
- Heavy-rain alerts apply only to rain-exposed spots (outdoor ground/pot), matching the rain-credit rule — a covered balcony plant was told "skip watering" while also listed as due.
- Cold snap = below the plant's ideal minimum AND (a night ≤ 5 °C OR ≥ 3 °C below the previous 3 nights' mean) — a mild winter's chronic 9–11 °C lows raised a "cold snap" every day.
- AI alert-copy requests carry the user's units; metrics stay in °C on the wire.

## design-review

- Wide layouts (≥ 1000 px window) move the tabs into a 232 px left rail with the sprout wordmark (`tabBarPosition: 'left'`, same `tab-*` testIDs); tab screens then sit against the rail (`Screen align="start"`, 40 px gutter) instead of a phone column floating in the middle.
- Today splits into plants (left) + weather/alerts (right, 340 px) when the content area is ≥ 900 px; Plants gets an editorial index layout (spot name in a 196 px left column, 2–4 card columns) from 860 px of content.
- Onboarding welcome goes two-column (words left, larger illustration right, 54 px promise) from 960 px; the add flow keeps a 600 px form column on desktop.
- Sheets float as centred cards (all corners rounded, no grab handle) from 760 px wide; bottom sheets stay on phones.
- Receipts are offset by the tab bar only on tab routes and centre on the content beside the rail (`ReceiptHost leftOffset`).
- AlertCard is a severity-tinted slip (claySoft / dangerSoft / waterSoft, ringed icon, hairline before the metric) instead of a white card with a coloured left stripe — the stripe read as generic; severity is still a word + icon.
- Due cards: Snooze is a text-only ghost pushed to the row's end, so Watered / Check soil / Snooze fit one row at 390 px instead of wrapping.
- "All watered" state on Today is a compact ruled row (small illustration + one line), because the brief headline already says nothing is due.
- Plant page and reveal photos run the full column width (the 78 %/right-margin asymmetry read as a layout bug, not intent).
- Open-Meteo CC BY 4.0 attribution: a quiet underlined caption under the forecast and in Settings' About, opening open-meteo.com (`WeatherCredit` in `TodayParts`).
- Web a11y: every `accessibilityState` is mirrored in ARIA (`aria-checked` radios/switches/chip-radios, `aria-pressed` toggle chips/icon buttons, `aria-selected` tabs, `aria-expanded` problems/archived, `aria-disabled`/`aria-busy` buttons) — react-native-web 0.21 ignores accessibilityState.
- Switch rows render a drawn, aria-hidden track instead of a nested RN `Switch`, so the row is the one labelled `role="switch"`.
- Archived plants live in a collapsed "Archived · n" section at the bottom of Plants (`archived-toggle`, `archived-plant-<id>`) — the only way back to Restore once the Undo receipt is gone.
- Generating step shows three named stages with pulsing bars (static under reduced motion) instead of a lone spinner.
- Settings: Temperature/Appearance rows get icons so all labels share one left edge; the system theme option reads "Auto" (a11y label "Match system") so it never truncates at 390 px.
- README screenshots (`docs/screenshots/`) are taken from the dev server with Open-Meteo stubbed by the recorded Lisbon fixture shifted to today, demo loaded, then the browser clock advanced 2 days so Basil is genuinely due.
- OpenRouter added as a fourth provider via the official `@openrouter/ai-sdk-provider` (peer `ai@^7`); default `google/gemini-3.5-flash` (vision + tools + JSON per OpenRouter's model list) — one key reaches many vendors.

## admin dashboard

- `/admin` is a root-stack route group outside the tab bar; `app/admin/_layout.tsx` loads `/api/admin/stats?days=30` once (`AdminDataProvider`) and gates every admin route (not configured → signed out → not an admin → loading → error with retry → ready). User pages read the same payload; PATCH results are merged back into it.
- The gate re-checks on focus only when signed out / forbidden, so returning from `/auth/sign-in?next=%2Fadmin` (or being made an admin) needs no reload.
- `src/backend/adminClient.ts` validates every response with the contract schemas; a malformed payload is an `invalid_response` error (error state with retry), never a half-rendered screen. Base URL: '' on web, `getApiBaseUrl()` elsewhere.
- User changes are optimistic: applied at once, replaced by the server's user on success (receipt with before → after and an Undo that PATCHes the previous values back), rolled back with a "Couldn't save … Change rolled back" receipt on failure. Turning AI off and any admin change ask first in a Sheet; turning AI on and allowance changes don't.
- Dev-only `?adminDemo=1` (`__DEV__` + web) renders a deterministic fixture (40 users, 30 days) entirely client-side and makes no request, so it can't bypass auth on the real API; `?adminDemo=fail` previews the rollback. Used for screenshots because `getAccessToken()` is still a stub and Playwright can't inject a session into it.
- Daily chart = small multiples (sign-ups and AI calls as separate single-series column panels sharing one x-axis, tokens as a second view) — the series differ by ~100×, and a dual y-axis would invent correlations. One hue (moss) for every panel; the panel title names the series, so there is no legend; only the peak is labelled.
- Chart values are reachable four ways: hover, press, keyboard focus (one focusable hit column per day spanning all panels, values in a readout line above), a one-sentence text summary, and a "Show as table" view.
- Headline figures are large Fraunces numbers with proportional (lining) figures, per the brief — the dataviz default is sans for hero figures, but here they are a ledger row in the editorial style, not a single hero; tables keep tabular figures.
- Allowance meter: moss on a mossSoft track, clay on claySoft past 80 % (with the percentage in clayInk text, so it's never colour alone); an allowance of 0 reads as 0 % / "Off".
- Users table switches from columns (≥ 860 px) to stacked rows on phones; search matches email and display name, sort is newest joined / most recently seen / most tokens, 50 rows per page.

## accounts (backend)

- Server code is framework-free and injected: `BackendStore` (data access: `createSupabaseStore` in production, `createMemoryStore` in tests) under `createBackendServer` (token cache, access rules, admin stats) — the same logic runs against both, and no test touches the network.
- Tokens are verified with `auth.getClaims(token)` on the service-role client — local JWKS verification for asymmetric signing keys, an Auth-server round trip for legacy HS256; verified tokens are cached ≤ 60 s (never past `exp`), so a sign-out/ban takes effect within a minute at the latest (and within the JWT lifetime for asymmetric keys).
- Anonymous Supabase sessions (`is_anonymous`) and non-`authenticated` roles count as signed out — "account required" means a real account.
- A verified token whose profile is gone counts as signed out (deleted account); a missing profile for an existing auth user (created before the migration) is provisioned on first use instead of a backfill migration.
- `profiles.last_seen_at` is bumped from `authenticate` at most every 10 min per user per server instance.
- Supabase unreachable or erroring → 503 `{ code: 'not_configured' }` with an "unavailable" message (no new error code; the contract enum is shared) — AI routes fail closed (quota can't be checked), and the client falls back to its on-device mock on any non-2xx.
- AI gate order: device rate limit → account gate → per-user rate limit (`u:<id>`, same buckets) → body validation, so signed-out callers get 401 before body errors and one account can't multiply its limit across device ids.
- Gating applies only when a backend is configured AND a real model is active; on the mock, a token is only used to key the rate limiter (errors ignored) and nothing is recorded.
- With `AI_REQUIRE_ACCOUNT=false`, signed-out calls are allowed and recorded with `user_id = null`; signed-in callers still get `ai_disabled`/`quota_exceeded`.
- Quota is checked before the call (`tokens this month ≥ limit`), so one call may overshoot the allowance; a limit of 0 means no AI.
- Usage = provider-reported tokens via a per-request `UsageMeter` passed as an optional last argument to every `LLM` method: `generateText` → `result.usage` (v7 aggregates all steps; `totalUsage` is deprecated), `NoObjectGeneratedError.usage` when output was unusable, `streamText` → each `finish-step` part's `usage` (so aborted/failed streams still count completed steps). One `ai_usage` row per real-LLM request; `ok` = the response came from the AI (`source: 'ai'`, chat ended with `done:ai` and no `error`).
- Usage is recorded before the JSON response is returned and in the chat generator's `finally` (runs on completion, failure and client cancel) — awaited, so serverless runtimes don't drop it; insert failures are logged, never surfaced.
- Admin = `ADMIN_EMAILS` (case-insensitive) OR `profiles.is_admin`; `AdminUser.isAdmin` reports the effective value.
- Admins cannot remove their own admin flag (covers the last-admin lockout without counting admins), and an `ADMIN_EMAILS` admin can't be demoted via the API (403 `forbidden`, "remove them there").
- `totals.activeUsers7d` = max(users with `last_seen_at` in 7 days, busiest day's `admin_daily.active_users` in the last 7 days) — per-day distinct counts can't be summed; `aiCallsMonth`/`tokensMonth` come from `admin_ai_by_model` so account-less calls count; `plants` sums active plants.
- `GET /api/admin/stats?days=` clamps to 1–365 (default 30); admin RPCs are paged with `.range()` past PostgREST's 1000-row cap.
- `DELETE /api/account` removes `plant-photos/<uid>/…` recursively (folders up to 5 deep) before `auth.admin.deleteUser` — Supabase refuses to delete a user who owns storage objects; every table cascades from `auth.users`.
- Database tests run PGlite with `node --test` (`npm run test:db`, `supabase/tests/*.db.mjs`) — PGlite loads its WASM via dynamic `import()`/`import.meta`, which Jest's CJS VM can't run without `--experimental-vm-modules`; Supabase's `auth`/`storage`/roles are minimal stand-ins (anon keeps Supabase's default SELECT on `profiles`, so "anon sees nothing" there is RLS returning zero rows).

## accounts (client)

- Supabase session persists in AsyncStorage on every platform (localStorage on web); `detectSessionInUrl` on web only, `flowType: 'implicit'` so email links work when opened in a different browser than the one that asked (PKCE needs the same storage).
- The Supabase client is a lazy singleton (`src/backend/client/supabase.ts`), never created during web static rendering; env read with literal `process.env.EXPO_PUBLIC_…`. No env → `getSupabase()` is null, `services.backend` is null, auth status `disabled`, every account surface hidden and the `auth` routes guarded off.
- Expo Router's guard fallback picks the first accessible route in file-sort order, and `admin` / `auth` sort before `onboarding`; both root guards now redirect explicitly (`/onboarding`, `/`), and `auth` is itself guarded off without accounts.
- Engine and auth store depend on a narrow `SupabaseLike` interface (`src/backend/client/types.ts`), not the SDK's generics; tests use an in-memory fake with RLS by `user_id`.
- Remote ids are `<userId>:<localId>` (references too): `id` is a global primary key and local ids aren't globally unique (demo `seed_plant_basil`, an export imported by a second account). The mappers strip the prefix on the way back.
- Sync = local repo + engine (`src/data/syncRepo.ts`): the UI only ever touches the local repo; the engine hashes each synced row (stable JSON, keys sorted because jsonb reorders) and diffs against a persisted shadow of server-confirmed hashes → a persisted, coalesced outbox. The shadow only moves after the server confirms, so restarts lose nothing.
- Retries: per-entry exponential backoff 2 s → 5 min; start, "Sync now", foreground and the web `online` event retry right away. A rejected batch is retried row by row so one bad row doesn't block the rest.
- Timestamps from Postgres are normalised to `toISOString()` form (the app compares ISO strings lexicographically).
- Plant profiles map to `plant_profiles.data` (the whole profile minus id/plantId/version/model/generatedAt); synced settings (`location`, `briefTime`, `units`, `theme`) go to `profiles.settings` via `update … eq(id)`. Alerts, brief, inbox and the undo log stay local.
- Merge on sign-in: same account as last time → three-way merge with the shadow as base (remote-only change → take remote; local change → keep local and push; remote delete of an unchanged row → delete locally; local delete wins). First sign-in with plant data on the device → "Keep these plants in your account?" (Keep = union by id, device wins clashes; Start fresh = device takes the account's data and drops its undo log). Empty device → take the account silently. Device holding another account's leftover data → replaced without asking (never upload someone else's plants).
- Demo data loaded while signed in is the user's data and syncs; guest demo data reaches an account only through "Keep".
- Nothing is pushed until the first pull has succeeded for this account, so the merge question can't be bypassed offline.
- A signed-in user who reaches an account with plants or a location is marked onboarded (onboarded is per device, not synced).
- Explicit sign-out: bounded last push (4 s), `signOut({ scope: 'local' })`, then wipe plant data, sync state and personal settings; keep theme, units, notifications and scenario. A session that ends on its own (expired/revoked) only stops syncing and keeps data, so signing back in to the same account resumes without loss.
- Delete account: `DELETE /api/account` with the bearer token, then the sign-out wipe; failures leave the person signed in with a clear error.
- Photos: before syncing, `data:`/`file://` photos upload to `plant-photos/<uid>/<plantId>/<hash(uri)>.<ext>` (`upsert: true`, so retries are idempotent); a persisted uri-hash → public URL map swaps the URL into the local plant by a silent `applyPatch` (no undo entry) and makes an undo that restores the old uri map straight to the URL with no second upload. Until a photo uploads, the row syncs without it (other devices never see a device-local uri); unreadable files are skipped for good.
- AI client takes an injected `getAccessToken` and sends `Authorization: Bearer …`; on non-2xx it reads `{ code }` and passes it to `onFallback` (still falls back to the mock). `src/ai/notices.ts` relays `ai_disabled` / `quota_exceeded` / `auth_required` to the auth store, which shows it under Settings → Account → AI this month and refreshes `/api/me`.
- `/api/me` refreshes on sign-in, on foreground (≤ once a minute) and after an AI refusal; 503/network errors leave `me` null ("Not available"), never block the UI.
- Email links: sign-up confirmation redirects to `<origin>/auth/sign-in` (an unguarded route, so the `#access_token` survives the onboarding redirect), password reset to `<origin>/auth/update-password`; native uses `EXPO_PUBLIC_API_URL`/router origin when it is https, else the Supabase Site URL. Expired links show Supabase's `#error_code` in calm copy.
- `EXPO_PUBLIC_ALLOW_GUEST=0` hides the guest options and sends a signed-out device back to the welcome screen (root guard `inApp = onboarded && (allowGuest || signedIn)`).
- Password minimum 8 characters on sign-up and reset (Supabase's default minimum is 6).
- No new icon for "Signed in as": reuses `info` to avoid changing the design system.

## AI settings in the dashboard

- Provider, model and API keys live in `app_settings` row `'ai'` (server-only table: RLS on, no policies, no grants to anon/authenticated) and override the env per field: provider = dashboard ?? `AI_PROVIDER`; model = dashboard ?? `AI_MODEL` (only when the provider is `AI_PROVIDER`'s) ?? default; key = dashboard ?? env. No key for the chosen provider → mock with a reason naming both places to fix it.
- Env vars stay the defaults and the fallback: no Supabase, no `app_settings` table (0002 not run) or a DB error → exactly `resolveAIConfig(env)` (today's behaviour). A missing table is quiet (env-only); other DB errors are logged.
- Keys are AES-256-GCM encrypted with Web Crypto (`crypto.subtle`, same code on Vercel Node and in Jest), fresh 96-bit IV per save, provider id as additional data (a ciphertext moved to another provider fails). Key = SHA-256("leafnote-settings:" + `SETTINGS_ENCRYPTION_KEY` or the Supabase secret key) — no extra setup.
- Rotating that material fails closed per key: the undecryptable key is ignored (env key used if set, else mock with "can't be decrypted, paste it again"), never surfaced as garbage. Re-saving under the new material fixes it.
- The admin API never returns keys or ciphertext — only `last4`, the source (`dashboard`/`env`) and `updatedAt`; the env key's last 4 are shown too. Tests assert this by searching the JSON for the plaintext, ciphertext and IV.
- Only `ADMIN_EMAILS` admins can PUT or run Test connection; `profiles.is_admin` admins get `canEdit: false` (GET only, PUT → 403 with a readable message) — a compromised dashboard-made admin can't swap keys or redirect AI traffic.
- Key validation is loose: trimmed, 8–500 chars, no whitespace/control chars (blocking); a prefix that belongs to another provider (`sk-ant-`, `sk-or-`, `sk-`, `AIza`, longest match wins) only adds a `warnings` entry to the PUT response.
- Switching provider without sending a model resets the saved model to null (model ids are provider-specific); `null` clears any field back to the env.
- Effective config is cached per server instance for 30 s (one in-flight load shared; a failing load is cached too, so an outage costs one read per TTL); a save invalidates the saving instance immediately. The model adapter is memoised by provider/model/key, so a change needs no redeploy.
- API route handlers now `await getServerDeps()`; `HandlerDeps.config` is the effective config, so usage rows, `/api/health` and `/api/admin/stats` report the effective provider/model with no handler changes.
- Test connection: "Reply with the single word OK", 20 s timeout (Promise.race + abort, so a provider ignoring the signal still times out), no retries, 10 tests/min per admin; returns 200 `{ ok:false, error }` when the provider fails. Errors are sanitised: the key, key-shaped strings and 32+ char opaque tokens are redacted, HTTP status kept with a hint (401/403 key, 404 model, 429 credit).
- Test calls are logged as `ai_usage` rows with endpoint `'test'` (they cost tokens and count toward the admin's own monthly total) — needs `0003_ai_usage_test_endpoint.sql` (drop/re-add the check constraint, idempotent); without it the insert fails, is logged, and the test still answers.
- Draft provider/model are tested before saving (`POST …/test` takes `{ provider?, model? }` over the saved settings) so a bad model id is caught before it reaches users.
- UI is a dedicated route `app/admin/ai.tsx` linked from the overview's AI line (not a card in the stats payload): it loads its own `GET /api/admin/ai-settings`, so key status is never part of the stats response. Saves are pessimistic (wait for the server, then receipt) — unlike user changes — because a failed key save must not look saved.
- Suggested models: direct providers from the installed `@ai-sdk/*` model unions; OpenRouter ids from its `/api/v1/models` filtered to image input + tools + structured outputs. Free text always allowed (no spaces, ≤ 200 chars).
- Concurrent edits are last-write-wins on the whole row (one owner edits; no optimistic locking).
- ADMIN_EMAILS admin rights require a confirmed email (Supabase `email_confirmed_at`, looked up only for listed addresses and cached with the token): otherwise anyone could sign up with the owner's address first while email confirmation is off. `profiles.is_admin` admins are unaffected.
- Vercel build keeps the Metro transform cache in `node_modules/.cache/metro` (`EXPO_METRO_CACHE_OUTPUT_DIR`), which Vercel's build cache preserves: cold export ≈140 s on 2 cores, cached ≈10 s. Its default location (OS temp dir) is discarded after every build.
- Brand mark: three leaves (sage, cream, clay) on forest green #2F4A35 ("pattay" = leaves), chosen by the owner from four directions; all bitmaps + the 1200×630 share card come from `scripts/generate-icons.mjs`.
