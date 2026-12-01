import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import SettingsScreen from '../../../app/(tabs)/settings';
import SignInScreen from '../../../app/auth/sign-in';
import SignUpScreen from '../../../app/auth/sign-up';
import ResetScreen from '../../../app/auth/reset';
import { resetAuthForTests, useAppStore, useAuthStore } from '@/state';
import { ReceiptHost, ThemeProvider } from '@/ui';

import { MergePrompt } from '../AccountParts';
import { aiUsageLabel, authLinkError, formatTokens, syncLabel } from '../accountFormat';
import { SAMPLE_ME } from '@/backend/client/__tests__/helpers';
import { bootAccounts, bootStore, settleAccounts } from './helpers';

jest.mock('@/ai/fetch', () => ({ getAIClient: jest.fn(), getApiBaseUrl: () => '' }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
}));

function renderIn(node: React.ReactElement) {
  return render(
    <ThemeProvider scheme="light">
      <ReceiptHost>{node}</ReceiptHost>
    </ThemeProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

describe('auth screens', () => {
  it('sign-in validates, explains wrong credentials, then leaves the flow', async () => {
    await bootAccounts();
    await renderIn(<SignInScreen />);
    expect(screen.getByTestId('auth-guest')).toBeTruthy();
    expect(screen.getByTestId('auth-switch')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('auth-email'), 'ada@example');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(screen.getByText('That email address doesn’t look right.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('auth-email'), 'ada@example.com');
    await fireEvent.changeText(screen.getByTestId('auth-password'), 'nope');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(await screen.findByText('That email and password don’t match.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('auth-password'), 'correct-horse');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(useAuthStore.getState().status).toBe('signedIn');
    expect(router.back).toHaveBeenCalled();
  });

  it('sign-up says to check the inbox when confirmation is required', async () => {
    const { sb } = await bootAccounts();
    sb.requireConfirmation = true;
    await renderIn(<SignUpScreen />);
    await fireEvent.changeText(screen.getByTestId('auth-email'), 'new@example.com');
    await fireEvent.changeText(screen.getByTestId('auth-password'), 'short');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('auth-password'), 'long-enough-pw');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(await screen.findByText('Check your inbox to confirm your email.')).toBeTruthy();
    expect(screen.getByTestId('auth-confirm-notice')).toBeTruthy();
  });

  it('hides the guest option when an account is required', async () => {
    await bootAccounts({ allowGuest: false });
    await renderIn(<SignInScreen />);
    expect(screen.queryByTestId('auth-guest')).toBeNull();
  });

  it('reset sends the email and confirms calmly', async () => {
    const { sb } = await bootAccounts();
    await renderIn(<ResetScreen />);
    await fireEvent.changeText(screen.getByTestId('auth-email'), 'ada@example.com');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('auth-reset-sent')).toBeTruthy();
    expect(sb.resetEmails).toEqual(['ada@example.com']);
  });

  it('shows "Accounts are off" without Supabase', async () => {
    await bootStore();
    resetAuthForTests();
    await useAuthStore.getState().init();
    await renderIn(<SignInScreen />);
    expect(screen.getByText('Accounts are off')).toBeTruthy();
  });
});

describe('Settings → Account', () => {
  it('is absent in zero-config', async () => {
    await bootStore();
    resetAuthForTests();
    await useAuthStore.getState().init();
    await renderIn(<SettingsScreen />);
    expect(await screen.findByTestId('settings-location')).toBeTruthy();
    expect(screen.queryByTestId('account-signed-out')).toBeNull();
    expect(screen.queryByTestId('account-signed-in')).toBeNull();
    expect(screen.getByText('Everything stays on this device. Export a copy any time.')).toBeTruthy();
  });

  it('signed out: invites to sign in', async () => {
    await bootAccounts();
    await renderIn(<SettingsScreen />);
    expect(
      await screen.findByText('Sign in to keep your plants in sync across your phone, tablet and the web.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('account-sign-in'));
    expect(router.push).toHaveBeenCalledWith('/auth/sign-in');
  });

  it('signed in: email, sync status, AI usage; admin row only for admins; sign out wipes', async () => {
    await bootAccounts({ signedIn: true, me: { ...SAMPLE_ME, isAdmin: true } });
    useAppStore.getState().tick();
    await renderIn(<SettingsScreen />);
    expect(await screen.findByText('ada@example.com')).toBeTruthy();
    expect(screen.getByText('Synced · just now')).toBeTruthy();
    expect(screen.getByText('12.4k of 200k tokens')).toBeTruthy();
    expect(screen.getByText('Your plants sync to your account. Export a copy any time.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('account-admin'));
    expect(router.push).toHaveBeenCalledWith('/admin');

    await fireEvent.press(screen.getByTestId('account-sign-out'));
    await fireEvent.press(await screen.findByTestId('confirm-sign-out'));
    expect(await screen.findByTestId('account-signed-out')).toBeTruthy();
    expect(useAppStore.getState().data!.settings.onboarded).toBe(false);
  });

  it('signed in without admin rights and with AI off', async () => {
    await bootAccounts({ signedIn: true, me: { ...SAMPLE_ME, ai: { ...SAMPLE_ME.ai, enabled: false } } });
    await renderIn(<SettingsScreen />);
    expect(await screen.findByText('AI is turned off for your account')).toBeTruthy();
    expect(screen.queryByTestId('account-admin')).toBeNull();
  });
});

describe('first sign-in prompt', () => {
  it('asks Keep / Start fresh and applies the answer', async () => {
    const { sync } = await bootAccounts();
    await useAppStore.getState().loadDemo();
    await useAuthStore.getState().signIn('ada@example.com', 'correct-horse');
    await settleAccounts(sync);
    await renderIn(<MergePrompt />);
    expect(await screen.findByText('Keep these plants in your account?')).toBeTruthy();
    expect(screen.getByText('This device has 6 plants that aren’t in your account yet.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('merge-fresh'));
    await act(() => settleAccounts(sync));
    expect(useAppStore.getState().data!.plants).toEqual([]);
    expect(useAuthStore.getState().sync.phase).toBe('idle');
  });
});

describe('account copy', () => {
  const base = { pending: 0, lastSyncedAt: null, error: null, choice: null };
  const now = Date.parse('2026-12-01T09:30:00Z');
  it('describes sync state', () => {
    expect(syncLabel({ ...base, phase: 'idle', lastSyncedAt: '2026-12-01T09:29:50Z' }, now)).toBe(
      'Synced · just now',
    );
    expect(syncLabel({ ...base, phase: 'idle', lastSyncedAt: '2026-12-01T09:10:00Z' }, now)).toBe(
      'Synced · 20 min ago',
    );
    expect(syncLabel({ ...base, phase: 'offline', pending: 3 }, now)).toBe('Offline — 3 changes waiting');
    expect(syncLabel({ ...base, phase: 'error', pending: 1 }, now)).toBe('Couldn’t sync — 1 change waiting');
    expect(syncLabel({ ...base, phase: 'pushing' }, now)).toBe('Syncing…');
  });
  it('describes AI usage', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(200_000)).toBe('200k');
    expect(aiUsageLabel(SAMPLE_ME, null).value).toBe('12.4k of 200k tokens');
    expect(
      aiUsageLabel({ ...SAMPLE_ME, ai: { enabled: true, tokensThisMonth: 9, monthlyLimit: 9 } }, null).value,
    ).toBe('This month’s AI allowance is used up');
    expect(aiUsageLabel(null, 'ai_disabled').value).toBe('AI is turned off for your account');
  });
  it('reads link errors', () => {
    expect(authLinkError('https://x.app/auth/sign-in#error=access_denied&error_code=otp_expired')).toMatch(
      /expired/,
    );
    expect(authLinkError('https://x.app/auth/sign-in')).toBeNull();
  });
});
