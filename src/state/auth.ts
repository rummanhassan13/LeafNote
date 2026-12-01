/**
 * Accounts (Supabase Auth) for screens. `status` is 'disabled' when the bundle has no Supabase env; every
 * account surface hides then and the app is the local-only prototype.
 *
 * Signing in starts the cloud sync engine (`@/data/syncRepo`); explicit sign-out stops it and clears this
 * device's plant data. A session that ends on its own (expired, revoked) only stops syncing: local data
 * and the sync state stay, so signing back in to the same account resumes without loss.
 */
import { create } from 'zustand';

import { onAIErrorCode } from '@/ai/notices';
import type { ApiErrorCode, MeResponse } from '@/backend/contract';
import type { AccountErrorCode } from '@/backend/client/api';
import { isGuestAllowed, readSupabaseEnv } from '@/backend/client/supabase';
import type { AuthChangeEvent, SbError, SbSession, SbUser } from '@/backend/client/types';
import type { MergeChoice, SyncStatus } from '@/data/syncRepo';

import { getServices, type Backend } from './services';
import { useAppStore } from './store';

export type AuthStatus = 'disabled' | 'loading' | 'signedOut' | 'signedIn';

export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string | null;
}

export type AuthResult = { ok: true } | { ok: false; error: string };
export type SignUpResult = { ok: true; needsConfirmation: boolean } | { ok: false; error: string };

const IDLE_SYNC: SyncStatus = { phase: 'stopped', pending: 0, lastSyncedAt: null, error: null, choice: null };
const ME_THROTTLE_MS = 60_000;
const START_WAIT_MS = 10_000;

export interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  /** From GET /api/me; null until loaded or when the server has no Supabase config. */
  me: MeResponse | null;
  meError: AccountErrorCode | null;
  /** Latest account-level AI refusal seen on an AI call (ai_disabled / quota_exceeded / auth_required). */
  aiNotice: ApiErrorCode | null;
  sync: SyncStatus;
  allowGuest: boolean;
  /** Web: opened from a password-reset link; the update-password screen can set a new one. */
  passwordRecovery: boolean;

  init(): Promise<void>;
  signUp(email: string, password: string, displayName?: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<AuthResult>;
  sendPasswordReset(email: string): Promise<AuthResult>;
  updatePassword(newPassword: string): Promise<AuthResult>;
  updateDisplayName(name: string): Promise<AuthResult>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<AuthResult>;
  refreshMe(opts?: { force?: boolean }): Promise<void>;
  /** App returned to the foreground: refresh `me` (throttled) and sync. */
  foreground(): void;
  resolveMergeChoice(choice: MergeChoice): Promise<void>;
  syncNow(): Promise<void>;
}

/** Calm, specific copy for Supabase Auth errors. */
export function authErrorMessage(error: SbError | null | undefined): string {
  const code = error?.code ?? '';
  const msg = error?.message ?? '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg))
    return 'That email and password don’t match.';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg))
    return 'Confirm your email first — the link is in your inbox.';
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg))
    return 'There’s already an account with that email. Try signing in.';
  if (code === 'weak_password' || /password should be/i.test(msg))
    return 'Choose a longer password — at least 8 characters.';
  if (code === 'same_password') return 'That’s your current password. Choose a new one.';
  if (code === 'email_address_invalid' || /invalid email|unable to validate email/i.test(msg))
    return 'That email address doesn’t look right.';
  if (/rate limit|too many/i.test(code + msg) || error?.status === 429)
    return 'Too many tries. Wait a minute, then try again.';
  if (code === 'signup_disabled') return 'New accounts are closed right now.';
  if (error?.status === 0 || /fetch|network|load failed/i.test(msg))
    return 'Can’t reach Leafnote right now. Check your connection and try again.';
  return msg || 'Something went wrong. Please try again.';
}

function toUser(u: SbUser): AuthUser {
  const name = u.user_metadata?.display_name;
  return { id: u.id, email: u.email ?? null, displayName: typeof name === 'string' && name ? name : null };
}

function backend(): Backend | null {
  return getServices().backend ?? null;
}

function withTimeout(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    p.then(
      () => {
        clearTimeout(t);
        resolve();
      },
      () => {
        clearTimeout(t);
        resolve();
      },
    );
  });
}

let initPromise: Promise<void> | null = null;
let unsubscribers: (() => void)[] = [];
let signingOut = false;
let lastMeAt = 0;
let authGeneration = 0;

export const useAuthStore = create<AuthState>((set, get) => {
  /** Session arrived (sign-in, restore, email link) or went away. Returns the sync start promise. */
  const applySession = (session: SbSession | null, event?: AuthChangeEvent): Promise<void> => {
    const b = backend();
    if (!b) return Promise.resolve();
    if (event === 'PASSWORD_RECOVERY') set({ passwordRecovery: true });
    if (session) {
      const user = toUser(session.user);
      const prev = get().user;
      set({ status: 'signedIn', user });
      if (prev?.id !== user.id) {
        set({ me: null, meError: null, aiNotice: null });
        void get().refreshMe({ force: true });
      }
      return b.sync.start(user.id);
    }
    if (get().status === 'signedIn' && !signingOut) {
      // Session ended on its own: stop syncing, keep the data (re-signing in resumes).
      b.sync.stop();
    }
    set({ status: 'signedOut', user: null, me: null, meError: null, passwordRecovery: false });
    return Promise.resolve();
  };

  return {
    // Known at build time: without Supabase env every account surface stays hidden from the first render.
    status: readSupabaseEnv() ? 'loading' : 'disabled',
    user: null,
    me: null,
    meError: null,
    aiNotice: null,
    sync: IDLE_SYNC,
    allowGuest: isGuestAllowed(),
    passwordRecovery: false,

    init() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        const b = backend();
        if (!b) {
          set({ status: 'disabled', allowGuest: true });
          return;
        }
        set({ status: 'loading', allowGuest: b.allowGuest, sync: b.sync.getStatus() });
        unsubscribers.push(b.sync.subscribe((sync) => set({ sync })));
        unsubscribers.push(
          onAIErrorCode((code) => {
            if (code === 'ai_disabled' || code === 'quota_exceeded' || code === 'auth_required') {
              set({ aiNotice: code });
              void get().refreshMe({ force: true });
            }
          }),
        );
        const { data } = b.supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'INITIAL_SESSION') return; // Handled by getSession below.
          // Defer: Supabase warns against awaiting its own calls inside this callback.
          const gen = authGeneration;
          setTimeout(() => {
            if (gen === authGeneration) void applySession(session, event);
          }, 0);
        });
        unsubscribers.push(() => data.subscription.unsubscribe());
        let session: SbSession | null = null;
        try {
          session = (await b.supabase.auth.getSession()).data.session;
        } catch {
          session = null;
        }
        // Don't hold the UI for the first pull: data is already local.
        void applySession(session);
        if (!session) set({ status: 'signedOut' });
      })();
      return initPromise;
    },

    async signUp(email, password, displayName) {
      const b = backend();
      if (!b) return { ok: false, error: 'Accounts aren’t available.' };
      const base = b.linkBase();
      try {
        const name = displayName?.trim();
        const { data, error } = await b.supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            ...(name ? { data: { display_name: name } } : null),
            ...(base ? { emailRedirectTo: `${base}/auth/sign-in` } : null),
          },
        });
        if (error) return { ok: false, error: authErrorMessage(error) };
        if (data.session) {
          await withTimeout(applySession(data.session, 'SIGNED_IN'), START_WAIT_MS);
          return { ok: true, needsConfirmation: false };
        }
        return { ok: true, needsConfirmation: true };
      } catch (e) {
        return { ok: false, error: authErrorMessage({ message: String(e), status: 0 }) };
      }
    },

    async signIn(email, password) {
      const b = backend();
      if (!b) return { ok: false, error: 'Accounts aren’t available.' };
      try {
        const { data, error } = await b.supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error || !data.session) return { ok: false, error: authErrorMessage(error) };
        // Wait (briefly) for the first pull so the caller sees the account's data or the merge question.
        await withTimeout(applySession(data.session, 'SIGNED_IN'), START_WAIT_MS);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: authErrorMessage({ message: String(e), status: 0 }) };
      }
    },

    async sendPasswordReset(email) {
      const b = backend();
      if (!b) return { ok: false, error: 'Accounts aren’t available.' };
      const base = b.linkBase();
      try {
        const { error } = await b.supabase.auth.resetPasswordForEmail(
          email.trim(),
          base ? { redirectTo: `${base}/auth/update-password` } : undefined,
        );
        return error ? { ok: false, error: authErrorMessage(error) } : { ok: true };
      } catch (e) {
        return { ok: false, error: authErrorMessage({ message: String(e), status: 0 }) };
      }
    },

    async updatePassword(newPassword) {
      const b = backend();
      if (!b) return { ok: false, error: 'Accounts aren’t available.' };
      try {
        const { error } = await b.supabase.auth.updateUser({ password: newPassword });
        if (error) return { ok: false, error: authErrorMessage(error) };
        set({ passwordRecovery: false });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: authErrorMessage({ message: String(e), status: 0 }) };
      }
    },

    async updateDisplayName(name) {
      const b = backend();
      const user = get().user;
      if (!b || !user) return { ok: false, error: 'You’re not signed in.' };
      const displayName = name.trim().slice(0, 60);
      try {
        const { error } = await b.supabase.auth.updateUser({ data: { display_name: displayName } });
        if (error) return { ok: false, error: authErrorMessage(error) };
        await b.supabase
          .from('profiles')
          .update({ display_name: displayName || null })
          .eq('id', user.id);
        set({ user: { ...user, displayName: displayName || null } });
        void get().refreshMe({ force: true });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: authErrorMessage({ message: String(e), status: 0 }) };
      }
    },

    async signOut() {
      const b = backend();
      if (!b) return;
      signingOut = true;
      try {
        // A last push, so changes made a moment ago reach the account (bounded: offline must not hang).
        await withTimeout(b.sync.flushNow(), 4000);
        b.sync.stop();
        try {
          await b.supabase.auth.signOut({ scope: 'local' });
        } catch {
          // Local session is dropped regardless.
        }
        await b.sync.signOutWipe();
        set({
          status: 'signedOut',
          user: null,
          me: null,
          meError: null,
          aiNotice: null,
          passwordRecovery: false,
        });
        useAppStore.setState({ weather: null });
      } finally {
        signingOut = false;
      }
    },

    async deleteAccount() {
      const b = backend();
      if (!b || !get().user) return { ok: false, error: 'You’re not signed in.' };
      let token: string | null = null;
      try {
        token = (await b.supabase.auth.getSession()).data.session?.access_token ?? null;
      } catch {
        token = null;
      }
      if (!token) return { ok: false, error: 'Your session ended. Sign in again, then retry.' };
      const res = await b.api.deleteAccount(token);
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.code === 'network'
              ? 'Can’t reach Leafnote right now. Check your connection and try again.'
              : res.code === 'not_configured'
                ? 'Account deletion isn’t available on this server yet.'
                : 'Your account couldn’t be deleted. Please try again.',
        };
      }
      b.sync.stop(); // Nothing left to push to.
      await get().signOut();
      return { ok: true };
    },

    async refreshMe(opts) {
      const b = backend();
      if (!b || get().status !== 'signedIn') return;
      if (!opts?.force && Date.now() - lastMeAt < ME_THROTTLE_MS) return;
      lastMeAt = Date.now();
      let token: string | null = null;
      try {
        token = (await b.supabase.auth.getSession()).data.session?.access_token ?? null;
      } catch {
        token = null;
      }
      if (!token) return;
      const res = await b.api.me(token);
      if (res.ok) {
        const me = res.value;
        const aiNotice = get().aiNotice;
        set({
          me,
          meError: null,
          // Clear a stale refusal once the account allows AI again.
          aiNotice:
            aiNotice === 'ai_disabled' && me.ai.enabled
              ? null
              : aiNotice === 'quota_exceeded' && me.ai.tokensThisMonth < me.ai.monthlyLimit
                ? null
                : aiNotice,
        });
      } else set({ meError: res.code });
    },

    foreground() {
      const b = backend();
      if (!b || get().status !== 'signedIn') return;
      void get().refreshMe();
      b.sync.foreground();
    },

    async resolveMergeChoice(choice) {
      await backend()?.sync.resolveChoice(choice);
    },

    async syncNow() {
      await backend()?.sync.syncNow();
    },
  };
});

/** Tests: forget the initialised backend so `init()` runs again against new services. */
export function resetAuthForTests(): void {
  authGeneration++;
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
  initPromise = null;
  signingOut = false;
  lastMeAt = 0;
  useAuthStore.setState({
    status: 'loading',
    user: null,
    me: null,
    meError: null,
    aiNotice: null,
    sync: IDLE_SYNC,
    allowGuest: true,
    passwordRecovery: false,
  });
}
