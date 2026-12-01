/**
 * Account endpoints on Leafnote's own API: `GET /api/me` and `DELETE /api/account`. Every call sends the
 * Supabase access token and never throws: failures come back as `{ ok: false, code }`.
 */
import {
  AUTH_HEADER,
  ApiErrorCodeSchema,
  DeleteAccountResponseSchema,
  MeResponseSchema,
  type ApiErrorCode,
  type MeResponse,
} from '../contract';

export type AccountErrorCode = ApiErrorCode | 'network' | 'http' | 'invalid_response';
export type AccountResult<T> = { ok: true; value: T } | { ok: false; code: AccountErrorCode; status: number };

interface ResponseLike {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}
export type AccountFetch = (
  url: string,
  init: { method: string; headers: Record<string, string> },
) => Promise<ResponseLike>;

export interface AccountApi {
  me(token: string): Promise<AccountResult<MeResponse>>;
  deleteAccount(token: string): Promise<AccountResult<true>>;
}

/** Reads `{ code }` from an error body when it is one of the contract's codes. */
export function errorCodeFromBody(text: string): ApiErrorCode | null {
  try {
    const parsed = ApiErrorCodeSchema.safeParse((JSON.parse(text) as { code?: unknown })?.code);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createAccountApi(opts: { baseUrl: () => string; fetchImpl: AccountFetch }): AccountApi {
  async function call<T>(
    method: string,
    path: string,
    token: string,
    parse: (body: unknown) => T | null,
  ): Promise<AccountResult<T>> {
    let res: ResponseLike;
    try {
      res = await opts.fetchImpl(`${opts.baseUrl().replace(/\/+$/, '')}${path}`, {
        method,
        headers: { accept: 'application/json', [AUTH_HEADER]: `Bearer ${token}` },
      });
    } catch {
      return { ok: false, code: 'network', status: 0 };
    }
    let text = '';
    try {
      text = await res.text();
    } catch {
      // Empty body.
    }
    if (!res.ok) return { ok: false, code: errorCodeFromBody(text) ?? 'http', status: res.status };
    try {
      const value = parse(JSON.parse(text));
      if (value == null) return { ok: false, code: 'invalid_response', status: res.status };
      return { ok: true, value };
    } catch {
      return { ok: false, code: 'invalid_response', status: res.status };
    }
  }

  return {
    me: (token) =>
      call('GET', '/api/me', token, (b) => {
        const p = MeResponseSchema.safeParse(b);
        return p.success ? p.data : null;
      }),
    deleteAccount: (token) =>
      call('DELETE', '/api/account', token, (b) =>
        DeleteAccountResponseSchema.safeParse(b).success ? (true as const) : null,
      ),
  };
}
