import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';

import { MIN_PASSWORD, authLinkError } from '@/screens/accountFormat';
import { AccountsUnavailable, AuthScaffold, FormError, Notice, leaveAuth } from '@/screens/AccountParts';
import { getInitialUrl } from '@/backend/client/supabase';
import { useAuthStore } from '@/state';
import { Button, TextField } from '@/ui';

/** Landing page for the password-reset email link (web): the link signs the browser in, then this sets a new password. */
export default function UpdatePasswordScreen() {
  const status = useAuthStore((s) => s.status);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const error = authLinkError(getInitialUrl() ?? window.location.href);
    if (error) void Promise.resolve().then(() => setLinkError(error));
  }, []);

  if (status === 'disabled') return <AccountsUnavailable />;

  if (done) {
    return (
      <AuthScaffold title="Password updated." testID="update-password-screen">
        <Notice title="You’re all set">Use your new password next time you sign in.</Notice>
        <Button
          label="Continue"
          icon="arrow-right"
          iconPosition="end"
          onPress={leaveAuth}
          testID="auth-continue"
        />
      </AuthScaffold>
    );
  }

  if (status === 'loading') {
    return (
      <AuthScaffold title="Opening your link…" testID="update-password-screen">
        <Notice title="One moment">Checking your reset link.</Notice>
      </AuthScaffold>
    );
  }

  if (status !== 'signedIn') {
    return (
      <AuthScaffold title="This link didn’t work." testID="update-password-screen">
        <Notice title="Ask for a new link" testID="auth-link-expired">
          {linkError ?? 'Reset links work once and expire after an hour.'}
        </Notice>
        <Button label="Send a new link" onPress={() => router.replace('/auth/reset')} testID="auth-switch" />
      </AuthScaffold>
    );
  }

  const submit = async () => {
    const next: typeof errors = {};
    if (password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (confirm !== password) next.confirm = 'The passwords don’t match.';
    setErrors(next);
    setFormError(null);
    if (next.password || next.confirm) return;
    setBusy(true);
    try {
      const res = await useAuthStore.getState().updatePassword(password);
      if (res.ok) setDone(true);
      else setFormError(res.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold title="Choose a new password." testID="update-password-screen">
      <TextField
        label="New password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        helper={`At least ${MIN_PASSWORD} characters.`}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        testID="auth-password"
      />
      <TextField
        label="Repeat it"
        value={confirm}
        onChangeText={setConfirm}
        error={errors.confirm}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={() => void submit()}
        testID="auth-password-confirm"
      />
      <FormError message={formError} />
      <Button
        label="Save password"
        size="lg"
        loading={busy}
        onPress={() => void submit()}
        testID="auth-submit"
      />
    </AuthScaffold>
  );
}
