import { reportAIErrorCode } from '@/ai/notices';
import { newId } from '@/data/ids';

import { bootAccounts, bootStore, settleAccounts } from '../../screens/__tests__/helpers';
import { resetAuthForTests, useAuthStore } from '../auth';
import { useAppStore } from '../store';

jest.mock('@/ai/fetch', () => ({ getAIClient: jest.fn(), getApiBaseUrl: () => '' }));

const auth = () => useAuthStore.getState();

describe('auth store', () => {
  it('is disabled without a backend (zero-config)', async () => {
    await bootStore();
    resetAuthForTests();
    await auth().init();
    expect(auth().status).toBe('disabled');
    expect(await auth().signIn('a@b.co', 'x')).toEqual({ ok: false, error: 'Accounts aren’t available.' });
  });

  it('restores a session, starts syncing and loads /api/me', async () => {
    const { uid, sb } = await bootAccounts({ signedIn: true });
    expect(auth().status).toBe('signedIn');
    expect(auth().user).toEqual({ id: uid, email: 'ada@example.com', displayName: 'Ada' });
    expect(auth().me?.ai.monthlyLimit).toBe(200_000);
    expect(auth().sync.phase).toBe('idle');
    // Local data synced up (settings, since there are no plants yet).
    expect(sb.tables.profiles.get(uid)!.settings).toMatchObject({ units: 'C' });
  });

  it('signs in with clear errors, and asks before moving local plants into the account', async () => {
    const { sync } = await bootAccounts();
    expect(auth().status).toBe('signedOut');
    expect(await auth().signIn('ada@example.com', 'wrong')).toEqual({
      ok: false,
      error: 'That email and password don’t match.',
    });
    await useAppStore.getState().loadDemo();
    expect(await auth().signIn('ada@example.com', 'correct-horse')).toEqual({ ok: true });
    await settleAccounts(sync);
    expect(auth().status).toBe('signedIn');
    expect(auth().sync).toMatchObject({ phase: 'needsChoice', choice: { localPlants: 6, remotePlants: 0 } });
    await auth().resolveMergeChoice('keep');
    await settleAccounts(sync);
    expect(auth().sync.phase).toBe('idle');
    expect(useAppStore.getState().data!.plants).toHaveLength(6);
  });

  it('sign-up reports when email confirmation is required', async () => {
    const { sb, sync } = await bootAccounts();
    sb.requireConfirmation = true;
    expect(await auth().signUp('new@example.com', 'long-enough', 'Nia')).toEqual({
      ok: true,
      needsConfirmation: true,
    });
    expect(auth().status).toBe('signedOut');
    sb.requireConfirmation = false;
    expect(await auth().signUp('new@example.com', 'long-enough')).toEqual({
      ok: false,
      error: 'There’s already an account with that email. Try signing in.',
    });
    expect(await auth().signUp('other@example.com', 'long-enough')).toEqual({
      ok: true,
      needsConfirmation: false,
    });
    await settleAccounts(sync);
    expect(auth().status).toBe('signedIn');
  });

  it('sign-out wipes this device (keeps the theme) and leaves the account intact', async () => {
    const { sb, sync, uid } = await bootAccounts({ signedIn: true });
    await useAppStore.getState().updateSettings({ theme: 'dark' });
    await useAppStore.getState().loadDemo();
    await settleAccounts(sync);
    expect(sb.rowsOf('plants', uid)).toHaveLength(6);

    await auth().signOut();
    expect(auth()).toMatchObject({ status: 'signedOut', user: null, me: null });
    const data = useAppStore.getState().data!;
    expect(data.plants).toEqual([]);
    expect(data.settings).toMatchObject({ theme: 'dark', onboarded: false, location: null });
    expect(sb.rowsOf('plants', uid)).toHaveLength(6);
    expect(sb.currentUserId()).toBeNull();
  });

  it('a session that ends on its own stops syncing but keeps local data', async () => {
    const { sb, sync, uid } = await bootAccounts({ signedIn: true });
    await useAppStore.getState().loadDemo();
    await settleAccounts(sync);
    await sb.auth.signOut(); // e.g. refresh token revoked elsewhere
    await settleAccounts(sync);
    expect(auth().status).toBe('signedOut');
    expect(useAppStore.getState().data!.plants).toHaveLength(6);
    const before = sb.rowsOf('care_events', uid).length;
    await useAppStore.getState().water(['seed_plant_basil']);
    await settleAccounts(sync);
    expect(sb.rowsOf('care_events', uid)).toHaveLength(before);

    // Signing back in resumes and pushes what happened meanwhile.
    await auth().signIn('ada@example.com', 'correct-horse');
    await settleAccounts(sync);
    expect(auth().sync.choice).toBeNull();
    expect(sb.rowsOf('care_events', uid)).toHaveLength(before + 1);
  });

  it('delete account calls the API with the token, then signs out and wipes', async () => {
    const { account, uid } = await bootAccounts({ signedIn: true });
    await useAppStore.getState().loadDemo();
    account.state.deleteOk = false;
    expect((await auth().deleteAccount()).ok).toBe(false);
    expect(auth().status).toBe('signedIn');
    account.state.deleteOk = true;
    expect(await auth().deleteAccount()).toEqual({ ok: true });
    expect(account.state.deleted).toEqual([`token-${uid}`, `token-${uid}`]);
    expect(auth().status).toBe('signedOut');
    expect(useAppStore.getState().data!.plants).toEqual([]);
  });

  it('tolerates /api/me failures and records AI refusals from the AI client', async () => {
    await bootAccounts({ signedIn: true, me: null });
    expect(auth().me).toBeNull();
    expect(auth().meError).toBe('not_configured');
    reportAIErrorCode('quota_exceeded', 'chat');
    expect(auth().aiNotice).toBe('quota_exceeded');
    reportAIErrorCode('not_configured', 'chat');
    expect(auth().aiNotice).toBe('quota_exceeded');
  });

  it('password reset and update', async () => {
    const { sb } = await bootAccounts({ signedIn: true });
    expect(await auth().sendPasswordReset(' ada@example.com ')).toEqual({ ok: true });
    expect(sb.resetEmails).toEqual(['ada@example.com']);
    expect(await auth().updatePassword('correct-horse')).toEqual({
      ok: false,
      error: 'That’s your current password. Choose a new one.',
    });
    expect(await auth().updatePassword('battery-staple')).toEqual({ ok: true });
    expect(await auth().updateDisplayName('  Ada L. ')).toEqual({ ok: true });
    expect(auth().user?.displayName).toBe('Ada L.');
    expect(sb.tables.profiles.get(auth().user!.id)!.display_name).toBe('Ada L.');
  });

  it('undo after sign-in syncs like any change', async () => {
    const { sb, sync, uid } = await bootAccounts({ signedIn: true });
    await useAppStore.getState().run({
      action: 'other',
      label: 'zone',
      before: null,
      after: null,
      patch: {
        upsertZones: [
          { id: newId('zone'), name: 'Hall', defaultSetting: 'indoor', createdAt: new Date().toISOString() },
        ],
      },
    });
    await settleAccounts(sync);
    expect(sb.rowsOf('zones', uid)).toHaveLength(1);
    const log = useAppStore.getState().data!.actionLog[0];
    await useAppStore.getState().undo(log.id);
    await settleAccounts(sync);
    expect(sb.rowsOf('zones', uid)).toHaveLength(0);
  });
});
