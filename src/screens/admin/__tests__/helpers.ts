/** Shared mocks for admin tests: a programmable fetch and fixture stats. */
import type { AdminStats } from '@/backend/contract';

import { createAdminFixture } from '../fixture';

export interface MockResponse {
  status: number;
  body: unknown;
}

export function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
}

export function fixture(): AdminStats {
  return createAdminFixture({ users: 12, days: 30 });
}

/** Installs a global fetch that answers stats with `stats` and PATCH with `onPatch` (default: echo merge). */
export function installFetch(opts: {
  stats?: () => MockResponse;
  onPatch?: (id: string, body: Record<string, unknown>) => MockResponse | Promise<MockResponse>;
  data?: AdminStats;
}) {
  const data = opts.data ?? fixture();
  const fn = jest.fn(
    async (url: string, init: { method: string; body?: string; headers: Record<string, string> }) => {
      if (url.startsWith('/api/admin/stats')) {
        const r = opts.stats ? opts.stats() : { status: 200, body: data };
        return json(r.status, r.body);
      }
      const m = /^\/api\/admin\/users\/([^/?]+)$/.exec(url);
      if (m && init.method === 'PATCH') {
        const id = decodeURIComponent(m[1]);
        const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
        const r = opts.onPatch
          ? await opts.onPatch(id, body)
          : { status: 200, body: { ...data.users.find((u) => u.id === id), ...body } };
        return json(r.status, r.body);
      }
      return json(404, { error: 'not found' });
    },
  );
  (globalThis as { fetch: unknown }).fetch = fn;
  return { fetch: fn, data };
}
