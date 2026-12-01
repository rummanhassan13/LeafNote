# Leafnote: build plan

Promise: _the right care for each plant, in its spot, in today's weather._

## Architecture

```
app/                 Expo Router screens + API routes (app/api/*+api.ts, server only)
src/core/            pure TS domain logic (no RN imports) — portable to Deno/Edge
  types.ts           shared contracts (owned by main session)
  schedule/          watering engine
  alerts/            weather alert rules
  brief/             brief composition (engine side + template copy)
  mood.ts, season, units, dashboard facade (computeDashboard)
src/ai/              Zod schemas, prompts, provider adapter, mock provider, client
src/weather/         Open-Meteo forecast + geocoding, cache, scenarios, mapper
src/data/            Repo interface, local AsyncStorage impl, demo seed, photos
src/state/           Zustand store, dashboard hooks, AI-backed ops, engine sync, chat
src/notifications/   local scheduling (native) + in-app inbox (web)
src/ui/              design tokens, typography, components, illustrations
docs/                PLAN, DECISIONS, STATUS, PHASE2
e2e/                 Playwright smoke tests against the web export
```

Data flow: `Repo` (local) → Zustand store (`AppData` snapshot) → `computeDashboard(data, weather, now)` in
`src/core` → screens. AI is called only on events (add, move, regenerate, diagnose, chat, brief) through
`/api/*`; every client call falls back to the local mock if the server is unreachable.

## Milestones

1. **Foundation** — scaffold, tooling, `types.ts`, `repo.ts`, plan/decisions. ✅
2. **Wave 1 (parallel)** — care-engine, ai-services, weather, design-system.
3. **Integrate wave 1** — typecheck/lint/test, commit.
4. **Wave 2 (parallel)** — screens; platform (local repo, seed, notifications, PWA).
5. **Integrate wave 2** — wire everything, commit.
6. **Wave 3** — QA (e2e), design review (screenshots), docs.
7. **Done** — STATUS.md.
