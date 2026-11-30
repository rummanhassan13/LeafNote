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
- learnedFactor is *derived* by folding soil readings over the event history (pure), not stored — schedule stays "never edited by hand" and undo of a reading automatically reverts the factor.
- Feedback multipliers applied directly (bone_dry ×0.8, dry ×0.92, slightly_damp ×1.0, still_wet ×1.15), i.e. an EMA in log space with α=1, clamped to [0.5, 2.0] — matches the spec's numbers and makes the effect visible after one reading.
- Undo implemented as inverse `RepoPatch` stored on each `ActionLog` — one generic mechanism for quick actions, assistant actions and imports.
- Alert ids are deterministic (`type:zoneId:date`) — recomputation dedupes and preserves `dismissedAt`.
