/**
 * Pure request handlers for the AI API routes. They never import `ai`: the real
 * model adapter is injected through `deps.llm` (see `deps.ts` / `llm.ts`), so
 * tests run against the mock path or a fake LLM.
 *
 * Every handler: rate limit → parse JSON → Zod-validate (400 on failure; unknown
 * keys such as lat/lon are stripped) → LLM or mock → Zod-validate output.
 * On any LLM error the handler falls back to the mock and marks `source: 'mock'`.
 */
import type { z } from 'zod';

import type { BriefInput, ProposedAction } from '@/core/types';

import { mockAlertCopy, mockBrief, mockChatStream, mockIdentify, mockProfile } from '../mock';
import {
  AlertCopyRequestSchema,
  AlertCopyResponseSchema,
  BriefCopySchema,
  BriefRequestSchema,
  BriefResponseSchema,
  ChatEventSchema,
  ChatRequestSchema,
  HealthResponseSchema,
  IdentifyRequestSchema,
  IdentifyResponseSchema,
  ProfileAIOutputSchema,
  ProfileRequestSchema,
  ProfileResponseSchema,
  type AlertCopyItem,
  type AlertCopyLLMOutput,
  type AlertCopyRequest,
  type AlertCopyResponse,
  type BriefCopy,
  type BriefResponse,
  type ChatContext,
  type ChatEvent,
  type ChatRequest,
  type HealthResponse,
  type IdentifyLLMOutput,
  type IdentifyRequest,
  type IdentifyResponse,
  type ProfileAIOutput,
  type ProfileRequest,
  type ProfileResponse,
  type SpeciesCandidate,
} from '../schemas';
import type { AIConfig } from './config';
import { encodeNDJSON, NDJSON_CONTENT_TYPE } from './ndjson';
import { rateLimitKey, type RateBucket, type RateLimiters } from './rateLimit';

/** The model adapter. Implemented by `llm.ts` (the only module importing `ai`). */
export interface LLM {
  /** Model id, reported in profile responses. */
  readonly model: string;
  identify(req: IdentifyRequest & { mimeType: string }, signal?: AbortSignal): Promise<IdentifyLLMOutput>;
  profile(req: ProfileRequest, signal?: AbortSignal): Promise<ProfileAIOutput>;
  brief(input: BriefInput, signal?: AbortSignal): Promise<BriefCopy>;
  alertCopy(req: AlertCopyRequest, signal?: AbortSignal): Promise<AlertCopyLLMOutput>;
  /** Chat events without the final `done`. Should throw (not emit) on a provider error before any output. */
  chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatEvent>;
}

export interface HandlerDeps {
  config: AIConfig;
  /** `null`/absent → mock. */
  llm?: LLM | null;
  limiters?: RateLimiters;
  log?: (message: string, error?: unknown) => void;
}

/* -------------------------------------------------------------------------- */
/* Shared plumbing                                                             */
/* -------------------------------------------------------------------------- */

const NO_STORE = { 'cache-control': 'no-store' };

export function jsonError(status: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers: { ...NO_STORE, ...headers } });
}

function zodMessage(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`)
    .join('; ');
}

function checkRate(request: Request, deps: HandlerDeps, bucket: RateBucket): Response | null {
  const limiter = deps.limiters?.[bucket];
  if (!limiter) return null;
  const res = limiter.check(rateLimitKey(request.headers));
  if (res.ok) return null;
  return jsonError(429, 'Too many requests. Please wait a moment and try again.', {
    'retry-after': String(res.retryAfterSec),
  });
}

async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: Response }> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return { ok: false, response: jsonError(400, 'Request body must be valid JSON.') };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    return { ok: false, response: jsonError(400, `Invalid request: ${zodMessage(parsed.error)}`) };
  return { ok: true, data: parsed.data };
}

function activeLLM(deps: HandlerDeps): LLM | null {
  return deps.config.mock ? null : (deps.llm ?? null);
}

function logError(deps: HandlerDeps, what: string, e: unknown) {
  (deps.log ?? ((m: string, err?: unknown) => console.warn(m, err instanceof Error ? err.message : err)))(
    `[ai] ${what} failed, using mock`,
    e,
  );
}

async function jsonRoute<S extends z.ZodType, R>(
  request: Request,
  deps: HandlerDeps,
  bucket: RateBucket,
  schema: S,
  output: z.ZodType<R>,
  run: (body: z.infer<S>) => Promise<R>,
): Promise<Response> {
  const limited = checkRate(request, deps, bucket);
  if (limited) return limited;
  const body = await readBody(request, schema);
  if (!body.ok) return body.response;
  try {
    const result = output.parse(await run(body.data));
    return Response.json(result, { headers: NO_STORE });
  } catch (e) {
    logError(deps, bucket, e);
    return jsonError(500, 'Something went wrong. Please try again.');
  }
}

/* -------------------------------------------------------------------------- */
/* Identify                                                                    */
/* -------------------------------------------------------------------------- */

/** Strip an optional `data:image/...;base64,` prefix; returns mime + bare base64. */
export function splitDataUri(
  input: string,
  fallbackMime = 'image/jpeg',
): { base64: string; mimeType: string } {
  const m = input.match(/^data:([^;,]+)(?:;[^,]*)?,(.*)$/s);
  if (m) return { mimeType: m[1], base64: m[2] };
  return { mimeType: fallbackMime, base64: input };
}

/** Dedupe, clamp, sort and pad model candidates to exactly 3 (padding from the mock). */
export function normalizeCandidates(
  candidates: SpeciesCandidate[],
  padding: SpeciesCandidate[],
): SpeciesCandidate[] {
  const seen = new Set<string>();
  const out: SpeciesCandidate[] = [];
  const key = (c: SpeciesCandidate) => (c.scientificName || c.commonName).trim().toLowerCase();
  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);
  for (const c of sorted) {
    if (out.length === 3 || seen.has(key(c))) continue;
    seen.add(key(c));
    out.push({ ...c, confidence: Math.max(0, Math.min(1, c.confidence)) });
  }
  for (const c of padding) {
    if (out.length === 3) break;
    if (seen.has(key(c))) continue;
    seen.add(key(c));
    const floor = out.length ? out[out.length - 1].confidence : 1;
    out.push({ ...c, confidence: Math.min(floor, Math.min(c.confidence, 0.05)) });
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

export async function identify(
  body: IdentifyRequest,
  deps: HandlerDeps,
  signal?: AbortSignal,
): Promise<IdentifyResponse> {
  const { base64, mimeType } = splitDataUri(body.imageBase64, body.mimeType ?? 'image/jpeg');
  const llm = activeLLM(deps);
  if (llm) {
    try {
      const out = await llm.identify({ imageBase64: base64, mimeType }, signal);
      const candidates = normalizeCandidates(
        out.candidates,
        mockIdentify({ imageBase64: base64 }).candidates,
      );
      return IdentifyResponseSchema.parse({ candidates, source: 'ai' });
    } catch (e) {
      logError(deps, 'identify', e);
    }
  }
  return mockIdentify({ imageBase64: base64, hint: body.hint });
}

export function handleIdentify(request: Request, deps: HandlerDeps): Promise<Response> {
  return jsonRoute(request, deps, 'identify', IdentifyRequestSchema, IdentifyResponseSchema, (b) =>
    identify(b, deps, request.signal),
  );
}

/* -------------------------------------------------------------------------- */
/* Profile                                                                     */
/* -------------------------------------------------------------------------- */

export async function profile(
  body: ProfileRequest,
  deps: HandlerDeps,
  signal?: AbortSignal,
): Promise<ProfileResponse> {
  const llm = activeLLM(deps);
  if (llm) {
    try {
      const out = ProfileAIOutputSchema.parse(await llm.profile(body, signal));
      out.growingSeasonMonths = [...new Set(out.growingSeasonMonths)].sort((a, b) => a - b);
      return { profile: out, model: llm.model, source: 'ai' };
    } catch (e) {
      logError(deps, 'profile', e);
    }
  }
  return { profile: mockProfile(body), model: 'mock', source: 'mock' };
}

export function handleProfile(request: Request, deps: HandlerDeps): Promise<Response> {
  return jsonRoute(request, deps, 'profile', ProfileRequestSchema, ProfileResponseSchema, (b) =>
    profile(b, deps, request.signal),
  );
}

/* -------------------------------------------------------------------------- */
/* Brief                                                                       */
/* -------------------------------------------------------------------------- */

export async function brief(
  input: BriefInput,
  deps: HandlerDeps,
  signal?: AbortSignal,
): Promise<BriefResponse> {
  const llm = activeLLM(deps);
  if (llm) {
    try {
      const out = BriefCopySchema.parse(await llm.brief(input, signal));
      return { ...out, source: 'ai' };
    } catch (e) {
      logError(deps, 'brief', e);
    }
  }
  return { ...mockBrief(input), source: 'mock' };
}

export function handleBrief(request: Request, deps: HandlerDeps): Promise<Response> {
  return jsonRoute(request, deps, 'brief', BriefRequestSchema, BriefResponseSchema, (b) =>
    brief(b.input, deps, request.signal),
  );
}

/* -------------------------------------------------------------------------- */
/* Alert copy                                                                  */
/* -------------------------------------------------------------------------- */

/** Map model output onto the hits: one item per hit key, mock-filled where missing. */
export function mergeAlertCopy(req: AlertCopyRequest, out: AlertCopyLLMOutput): AlertCopyItem[] {
  const fallback = mockAlertCopy(req);
  const byKey = new Map(out.alerts.map((a) => [a.key, a]));
  return req.hits.map((hit, i) => {
    const fb = fallback[i];
    const a = byKey.get(fb.key);
    if (!a) return fb;
    const allowed = new Set(hit.plantIds);
    const perPlantAdvice: Record<string, string> = {};
    for (const p of a.perPlantAdvice)
      if (allowed.has(p.plantId) && p.advice.trim()) perPlantAdvice[p.plantId] = p.advice.trim();
    return {
      key: fb.key,
      title: a.title,
      message: a.message,
      advice: a.advice.length ? a.advice.slice(0, 4) : fb.advice,
      perPlantAdvice: { ...fb.perPlantAdvice, ...perPlantAdvice },
    };
  });
}

export async function alertCopy(
  body: AlertCopyRequest,
  deps: HandlerDeps,
  signal?: AbortSignal,
): Promise<AlertCopyResponse> {
  const llm = activeLLM(deps);
  if (llm) {
    try {
      return { alerts: mergeAlertCopy(body, await llm.alertCopy(body, signal)), source: 'ai' };
    } catch (e) {
      logError(deps, 'alert-copy', e);
    }
  }
  return { alerts: mockAlertCopy(body), source: 'mock' };
}

export function handleAlertCopy(request: Request, deps: HandlerDeps): Promise<Response> {
  return jsonRoute(request, deps, 'alertCopy', AlertCopyRequestSchema, AlertCopyResponseSchema, (b) =>
    alertCopy(b, deps, request.signal),
  );
}

/* -------------------------------------------------------------------------- */
/* Chat                                                                        */
/* -------------------------------------------------------------------------- */

/** True when every id in the action refers to a plant/zone in the request context. */
export function actionFitsContext(action: ProposedAction, ctx: ChatContext): boolean {
  const plants = new Set(ctx.plants.map((p) => p.id));
  switch (action.kind) {
    case 'logCare':
    case 'snooze':
      return action.plantIds.length > 0 && action.plantIds.every((id) => plants.has(id));
    case 'movePlant':
      return (
        plants.has(action.plantId) &&
        (action.toZoneId
          ? ctx.zones.some((z) => z.id === action.toZoneId)
          : Boolean(action.toZoneName?.trim()))
      );
    case 'updatePlacement':
    case 'regenerateProfile':
      return plants.has(action.plantId);
  }
}

/** The chat event stream for a validated request (LLM with mock fallback). Always ends with `done`. */
export async function* chatEvents(
  body: ChatRequest,
  deps: HandlerDeps,
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const llm = activeLLM(deps);
  if (llm) {
    let emitted = false;
    try {
      for await (const raw of llm.chat(body, signal)) {
        const parsed = ChatEventSchema.safeParse(raw);
        if (!parsed.success || parsed.data.type === 'done') continue;
        const ev = parsed.data;
        if (ev.type === 'action' && !actionFitsContext(ev.action, body.context)) continue;
        emitted = true;
        yield ev;
      }
      yield { type: 'done', source: 'ai' };
      return;
    } catch (e) {
      if (signal?.aborted) return;
      logError(deps, 'chat', e);
      if (emitted) {
        yield { type: 'error', message: 'The assistant was interrupted. Please try again.' };
        yield { type: 'done', source: 'ai' };
        return;
      }
    }
  }
  yield* mockChatStream(body, { signal });
}

export async function handleChat(request: Request, deps: HandlerDeps): Promise<Response> {
  const limited = checkRate(request, deps, 'chat');
  if (limited) return limited;
  const body = await readBody(request, ChatRequestSchema);
  if (!body.ok) return body.response;
  const stream = encodeNDJSON<ChatEvent>(chatEvents(body.data, deps, request.signal), {
    onError: () => ({ type: 'error', message: 'The assistant stopped unexpectedly.' }),
  });
  return new Response(stream, {
    headers: {
      'content-type': `${NDJSON_CONTENT_TYPE}; charset=utf-8`,
      'cache-control': 'no-store, no-transform',
      'x-content-type-options': 'nosniff',
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Health                                                                      */
/* -------------------------------------------------------------------------- */

export function health(deps: HandlerDeps): HealthResponse {
  const { provider, model, mock, reason } = deps.config;
  return HealthResponseSchema.parse({ provider, model, mock, ...(reason ? { reason } : {}) });
}

export function handleHealth(deps: HandlerDeps): Response {
  return Response.json(health(deps), { headers: NO_STORE });
}
