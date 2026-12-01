/**
 * AI client used by screens. Every method falls back to the local mock on a
 * network error, non-2xx status or schema-invalid response, so the app works
 * with no server at all (static web host, Expo Go without the dev server).
 *
 * Platform-specific defaults (expo/fetch, base URL) live in `./fetch`.
 */
import type { z } from 'zod';

import { AUTH_HEADER, ApiErrorCodeSchema, type ApiErrorCode } from '@/backend/contract';

import { mockAlertCopy, mockBrief, mockChatStream, mockIdentify, mockProfile } from './mock';
import {
  AlertCopyRequestSchema,
  AlertCopyResponseSchema,
  BriefResponseSchema,
  ChatEventSchema,
  ChatRequestSchema,
  HealthResponseSchema,
  IdentifyResponseSchema,
  ProfileRequestSchema,
  ProfileResponseSchema,
  type AlertCopyRequest,
  type AlertCopyResponse,
  type BriefRequest,
  type BriefResponse,
  type ChatEvent,
  type ChatRequest,
  type HealthResponse,
  type IdentifyRequest,
  type IdentifyResponse,
  type ProfileRequest,
  type ProfileResponse,
} from './schemas';
import { createNDJSONParser } from './server/ndjson';

export { buildChatContext, buildClimateSummary } from './context';

/** Minimal fetch shape: satisfied by the global `fetch` and by `expo/fetch`. */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  body?: ReadableStream<Uint8Array> | null;
}>;

export interface AIClientOptions {
  /** '' (relative) on web; `http://host:8081` or EXPO_PUBLIC_API_URL on native. */
  baseUrl?: string;
  deviceId: string;
  fetchImpl?: FetchLike;
  /** Per-request timeout for JSON endpoints (ms). Default 30 s. */
  timeoutMs?: number;
  /**
   * Called when a call falls back to the mock (for logging/telemetry). `code` is the server's error code
   * (`ai_disabled`, `quota_exceeded`, `auth_required`, …) when the response carried one.
   */
  onFallback?: (endpoint: string, reason: string, code?: ApiErrorCode) => void;
  /** Signed-in users: resolves to the access token sent as `Authorization: Bearer …` (null = none). */
  getAccessToken?: () => Promise<string | null>;
}

export interface CallOptions {
  signal?: AbortSignal;
}

export interface AIClient {
  identify(req: IdentifyRequest, opts?: CallOptions): Promise<IdentifyResponse>;
  profile(req: ProfileRequest, opts?: CallOptions): Promise<ProfileResponse>;
  brief(req: BriefRequest, opts?: CallOptions): Promise<BriefResponse>;
  alertCopy(req: AlertCopyRequest, opts?: CallOptions): Promise<AlertCopyResponse>;
  health(opts?: CallOptions): Promise<HealthResponse>;
  chat(req: ChatRequest, opts?: CallOptions): AsyncIterable<ChatEvent>;
}

/** Abort signal that fires on the caller's signal or after `ms`. Works without AbortSignal.any/timeout. */
function timeoutSignal(ms: number, outer?: AbortSignal): { signal: AbortSignal; clear: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const onAbort = () => ctrl.abort();
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    clear: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

/** Error for a non-2xx response; carries the `{ code }` from the body when it is a contract code. */
class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | undefined,
  ) {
    super(code ? `HTTP ${status} (${code})` : `HTTP ${status}`);
    this.name = 'HttpError';
  }
}

async function httpError(res: { status: number; text(): Promise<string> }): Promise<HttpError> {
  let code: ApiErrorCode | undefined;
  try {
    const parsed = ApiErrorCodeSchema.safeParse((JSON.parse(await res.text()) as { code?: unknown })?.code);
    if (parsed.success) code = parsed.data;
  } catch {
    // Not JSON.
  }
  return new HttpError(res.status, code);
}

function abortError(): Error {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
}

export function createAIClient(options: AIClientOptions): AIClient {
  const base = (options.baseUrl ?? '').replace(/\/+$/, '');
  const fetchImpl: FetchLike | undefined =
    options.fetchImpl ??
    (typeof fetch === 'function' ? (fetch.bind(globalThis) as unknown as FetchLike) : undefined);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const headers = async (extra: Record<string, string> = {}): Promise<Record<string, string>> => {
    let token: string | null = null;
    try {
      token = (await options.getAccessToken?.()) ?? null;
    } catch {
      token = null;
    }
    return {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-device-id': options.deviceId,
      ...(token ? { [AUTH_HEADER]: `Bearer ${token}` } : null),
      ...extra,
    };
  };
  const fallback = (endpoint: string, reason: unknown) => {
    const code = reason instanceof HttpError ? reason.code : undefined;
    const text = reason instanceof Error ? reason.message : String(reason);
    if (code) options.onFallback?.(endpoint, text, code);
    else options.onFallback?.(endpoint, text);
  };

  async function callJSON<T>(
    endpoint: string,
    method: 'GET' | 'POST',
    body: unknown,
    schema: z.ZodType<T>,
    mock: () => T,
    opts?: CallOptions,
  ): Promise<T> {
    if (opts?.signal?.aborted) throw abortError();
    if (!fetchImpl) {
      fallback(endpoint, 'no fetch');
      return mock();
    }
    const t = timeoutSignal(timeoutMs, opts?.signal);
    try {
      const res = await fetchImpl(`${base}/api/${endpoint}`, {
        method,
        headers: await headers(),
        body: method === 'POST' ? JSON.stringify(body) : undefined,
        signal: t.signal,
      });
      if (!res.ok) throw await httpError(res);
      const parsed = schema.safeParse(JSON.parse(await res.text()));
      if (!parsed.success) throw new Error('Invalid response');
      return parsed.data;
    } catch (e) {
      if (opts?.signal?.aborted) throw abortError();
      fallback(endpoint, e);
      return mock();
    } finally {
      t.clear();
    }
  }

  async function* chat(req: ChatRequest, opts?: CallOptions): AsyncGenerator<ChatEvent> {
    const signal = opts?.signal;
    const local = () => mockChatStream(ChatRequestSchema.parse(req), { signal });
    if (!fetchImpl) {
      fallback('chat', 'no fetch');
      yield* local();
      return;
    }
    let res: Awaited<ReturnType<FetchLike>>;
    try {
      res = await fetchImpl(`${base}/api/chat`, {
        method: 'POST',
        headers: await headers({ accept: 'application/x-ndjson' }),
        body: JSON.stringify(req),
        signal,
      });
      if (!res.ok) throw await httpError(res);
    } catch (e) {
      if (signal?.aborted) return;
      fallback('chat', e);
      yield* local();
      return;
    }

    let emitted = 0;
    let done = false;
    const accept = (raw: unknown): ChatEvent | null => {
      const parsed = ChatEventSchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    };
    try {
      const parser = createNDJSONParser();
      const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
      if (reader) {
        const decoder = new TextDecoder();
        try {
          while (!done) {
            if (signal?.aborted) return;
            const { value, done: end } = await reader.read();
            const values = end
              ? [...parser.push(decoder.decode()), ...parser.flush()]
              : parser.push(decoder.decode(value, { stream: true }));
            for (const raw of values) {
              const ev = accept(raw);
              if (!ev) continue;
              emitted++;
              if (ev.type === 'done') done = true;
              yield ev;
              if (done) break;
            }
            if (end) break;
          }
        } finally {
          reader.cancel().catch(() => undefined);
        }
      } else {
        // Body not streamable (e.g. some native fetch polyfills): read it all at once.
        const text = await res.text();
        for (const raw of [...parser.push(text), ...parser.flush()]) {
          const ev = accept(raw);
          if (!ev) continue;
          emitted++;
          if (ev.type === 'done') done = true;
          yield ev;
          if (done) break;
        }
      }
    } catch (e) {
      if (signal?.aborted) return;
      fallback('chat', e);
      if (emitted === 0) {
        yield* local();
        return;
      }
      yield { type: 'error', message: 'Connection lost. Please try again.' };
      yield { type: 'done', source: 'ai' };
      return;
    }
    if (emitted === 0) {
      fallback('chat', 'empty stream');
      yield* local();
    } else if (!done) {
      yield { type: 'done', source: 'ai' };
    }
  }

  return {
    identify: (req, opts) =>
      callJSON('identify', 'POST', req, IdentifyResponseSchema, () => mockIdentify(req), opts),
    profile: (req, opts) =>
      callJSON(
        'profile',
        'POST',
        req,
        ProfileResponseSchema,
        () => ({
          profile: mockProfile(ProfileRequestSchema.parse(req)),
          model: 'mock',
          source: 'mock' as const,
        }),
        opts,
      ),
    brief: (req, opts) =>
      callJSON(
        'brief',
        'POST',
        req,
        BriefResponseSchema,
        () => ({ ...mockBrief(req.input), source: 'mock' as const }),
        opts,
      ),
    alertCopy: (req, opts) =>
      callJSON(
        'alert-copy',
        'POST',
        req,
        AlertCopyResponseSchema,
        () => ({ alerts: mockAlertCopy(AlertCopyRequestSchema.parse(req)), source: 'mock' as const }),
        opts,
      ),
    health: (opts) =>
      callJSON(
        'health',
        'GET',
        undefined,
        HealthResponseSchema,
        () => ({
          provider: 'mock' as const,
          model: 'mock',
          mock: true,
          reason: 'AI server unreachable; using on-device mock',
        }),
        opts,
      ),
    chat,
  };
}
