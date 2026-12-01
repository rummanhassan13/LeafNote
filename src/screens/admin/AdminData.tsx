/**
 * Admin data: loads `/api/admin/stats`, exposes the gate state (not configured / signed out / forbidden /
 * error / ready) and applies user changes optimistically with a receipt, Undo and rollback on failure.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import {
  AdminApiError,
  fetchAdminStats,
  fetchAISettings,
  patchAdminUser,
  saveAISettings,
  testAIConnection,
} from '@/backend/adminClient';
import { isBackendConfigured } from '@/backend/client/session';
import {
  AdminStatsSchema,
  AdminUserPatchSchema,
  type AdminStats,
  type AdminUser,
  type AdminUserPatch,
  type AISettings,
  type AISettingsPut,
  type AITestRequest,
  type AITestResult,
} from '@/backend/contract';
import { useReceipts } from '@/ui';

import { applyDemoAISettings, createAdminFixture, createAISettingsFixture } from './fixture';

export const ADMIN_DAYS = 30;

/** The backend calls the dashboard needs; swapped for an in-memory fixture in the dev-only demo. */
export interface AdminApi {
  configured: () => boolean;
  loadStats: (signal?: AbortSignal) => Promise<AdminStats>;
  patchUser: (id: string, patch: AdminUserPatch) => Promise<AdminUser>;
  loadAISettings: (signal?: AbortSignal) => Promise<AISettings>;
  saveAISettings: (patch: AISettingsPut) => Promise<AISettings>;
  testAI: (input: AITestRequest) => Promise<AITestResult>;
}

export const liveAdminApi: AdminApi = {
  configured: isBackendConfigured,
  loadStats: (signal) => fetchAdminStats(ADMIN_DAYS, { signal }),
  patchUser: (id, patch) => patchAdminUser(id, patch),
  loadAISettings: (signal) => fetchAISettings({ signal }),
  saveAISettings: (patch) => saveAISettings(patch),
  testAI: (input) => testAIConnection(input),
};

/**
 * `?adminDemo=1` in a development web build renders fixture data entirely client-side (no request is
 * made, so it cannot bypass auth on the real API). `?adminDemo=fail` makes every save fail, to preview
 * the rollback.
 */
export function readAdminDemoFlag(): 'on' | 'fail' | null {
  if (!__DEV__ || Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const m = /[?&]adminDemo=(1|fail)(?:&|$)/.exec(window.location.search);
  return m ? (m[1] === 'fail' ? 'fail' : 'on') : null;
}

export function createDemoAdminApi(mode: 'on' | 'fail'): AdminApi {
  let stats = AdminStatsSchema.parse(createAdminFixture());
  let ai = createAISettingsFixture();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    configured: () => true,
    loadStats: async () => {
      await wait(250);
      return stats;
    },
    patchUser: async (id, patch) => {
      await wait(400);
      if (mode === 'fail') throw new AdminApiError('http', 'Demo: saving is switched off.', 500);
      const body = AdminUserPatchSchema.parse(patch);
      const user = stats.users.find((u) => u.id === id);
      if (!user) throw new AdminApiError('http', 'No such user.', 404);
      const next = { ...user, ...body };
      stats = { ...stats, users: stats.users.map((u) => (u.id === id ? next : u)) };
      return next;
    },
    loadAISettings: async () => {
      await wait(250);
      return ai;
    },
    saveAISettings: async (patch) => {
      await wait(400);
      if (mode === 'fail') throw new AdminApiError('http', 'Demo: saving is switched off.', 500);
      ai = applyDemoAISettings(ai, patch);
      return ai;
    },
    testAI: async (input) => {
      await wait(600);
      const provider = input.provider ?? ai.effective.provider;
      const p = ai.providers.find((x) => x.id === provider);
      return mode === 'fail' || !p?.key.source
        ? {
            ok: false,
            provider,
            model: input.model ?? p?.defaultModel ?? 'mock',
            latencyMs: 0,
            error: 'Demo: no key to test.',
          }
        : { ok: true, provider, model: input.model ?? p.defaultModel, latencyMs: 640, reply: 'OK' };
    },
  };
}

export type AdminState =
  | { status: 'loading' }
  | { status: 'not_configured'; where: 'client' | 'server' }
  | { status: 'signed_out' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; stats: AdminStats; refreshing: boolean };

export interface ChangeDescription {
  /** Receipt label, e.g. "AI turned off for Maya". */
  label: string;
  before?: string;
  after?: string;
}

export interface AdminContextValue {
  state: AdminState;
  /** The backend calls (live, demo fixture, or injected in tests). */
  api: AdminApi;
  demo: boolean;
  reload: () => void;
  /** Optimistic PATCH. Resolves true when the server accepted it; rolls back and resolves false otherwise. */
  updateUser: (id: string, patch: AdminUserPatch, change: ChangeDescription) => Promise<boolean>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used under <AdminDataProvider>');
  return ctx;
}

/** Ready stats or null (screens under the gate only render once ready). */
export function useAdminStats(): AdminStats | null {
  const { state } = useAdmin();
  return state.status === 'ready' ? state.stats : null;
}

function stateForError(e: unknown): AdminState {
  if (e instanceof AdminApiError) {
    switch (e.code) {
      case 'auth_required':
        return { status: 'signed_out' };
      case 'forbidden':
        return { status: 'forbidden', message: e.message };
      case 'not_configured':
        return { status: 'not_configured', where: 'server' };
      default:
        return { status: 'error', message: e.message };
    }
  }
  return { status: 'error', message: e instanceof Error ? e.message : 'Something went wrong.' };
}

/** The fields a patch touches, read from a user (for rollback and Undo). */
function pickPatched(user: AdminUser, patch: AdminUserPatch): AdminUserPatch {
  const out: AdminUserPatch = {};
  if (patch.aiEnabled !== undefined) out.aiEnabled = user.aiEnabled;
  if (patch.aiMonthlyTokenLimit !== undefined) out.aiMonthlyTokenLimit = user.aiMonthlyTokenLimit;
  if (patch.isAdmin !== undefined) out.isAdmin = user.isAdmin;
  return out;
}

function withUser(stats: AdminStats, id: string, fn: (u: AdminUser) => AdminUser): AdminStats {
  return { ...stats, users: stats.users.map((u) => (u.id === id ? fn(u) : u)) };
}

export interface AdminDataProviderProps {
  children: ReactNode;
  /** Defaults to the live API (or the demo fixture with `?adminDemo=1` in development). */
  api?: AdminApi;
}

export function AdminDataProvider({ children, api: apiProp }: AdminDataProviderProps) {
  const receipts = useReceipts();
  const [demoMode] = useState(() => (apiProp ? null : readAdminDemoFlag()));
  const [api] = useState<AdminApi>(() => apiProp ?? (demoMode ? createDemoAdminApi(demoMode) : liveAdminApi));
  const [state, setState] = useState<AdminState>(() =>
    api.configured() ? { status: 'loading' } : { status: 'not_configured', where: 'client' },
  );
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!api.configured()) {
      setState({ status: 'not_configured', where: 'client' });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => (s.status === 'ready' ? { ...s, refreshing: true } : { status: 'loading' }));
    api
      .loadStats(ctrl.signal)
      .then((stats) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', stats, refreshing: false });
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setState(stateForError(e));
      });
    return () => ctrl.abort();
  }, [api, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  const updateUser = useCallback(
    async function update(id: string, patch: AdminUserPatch, change: ChangeDescription): Promise<boolean> {
      const current = stateRef.current;
      if (current.status !== 'ready') return false;
      const before = current.stats.users.find((u) => u.id === id);
      if (!before) return false;
      const previous = pickPatched(before, patch);
      const apply = (fn: (u: AdminUser) => AdminUser) =>
        setState((s) => (s.status === 'ready' ? { ...s, stats: withUser(s.stats, id, fn) } : s));

      apply((u) => ({ ...u, ...patch }));
      try {
        const saved = await api.patchUser(id, patch);
        apply(() => saved);
        receipts.push({
          label: change.label,
          before: change.before,
          after: change.after,
          onUndo: () => {
            void update(id, previous, { label: 'Change undone' });
          },
        });
        return true;
      } catch (e) {
        apply((u) => ({ ...u, ...previous }));
        const reason = e instanceof Error ? e.message : 'Something went wrong.';
        receipts.push({ label: `Couldn’t save. ${reason}`, icon: 'alert', after: 'Change rolled back' });
        return false;
      }
    },
    [api, receipts],
  );

  return (
    <AdminContext.Provider value={{ state, api, demo: demoMode != null, reload, updateUser }}>
      {children}
    </AdminContext.Provider>
  );
}
