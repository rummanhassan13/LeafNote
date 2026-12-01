import { useState } from 'react';
import { router } from 'expo-router';

import { isEmail } from '@/screens/accountFormat';
import { AccountsUnavailable, AuthScaffold, FormError, Notice } from '@/screens/AccountParts';
import { useAuthStore } from '@/state';
import { Button, TextField } from '@/ui';

export default function ResetPasswordScreen() {
  const status = useAuthStore((s) => s.status);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (status === 'disabled') return <AccountsUnavailable />;

  if (sentTo) {
    return (
      <AuthScaffold title="Check your inbox." testID="reset-screen">
        <Notice title="A link is on its way" testID="auth-reset-sent">
          {`If there’s an account for ${sentTo}, we’ve sent a link to choose a new password. It works once and expires in an hour.`}
        </Notice>
        <Button
          label="Back to sign in"
          onPress={() => router.replace('/auth/sign-in')}
          testID="auth-switch"
        />
      </AuthScaffold>
    );
  }

  const submit = async () => {
    setFormError(null);
    if (!isEmail(email)) {
      setError(email.trim() ? 'That email address doesn’t look right.' : 'Enter your email address.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await useAuthStore.getState().sendPasswordReset(email);
      if (res.ok) setSentTo(email.trim());
      else setFormError(res.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold
      title="Forgot your password?"
      subtitle="We’ll email you a link to choose a new one."
      testID="reset-screen"
    >
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={error}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        onSubmitEditing={() => void submit()}
        testID="auth-email"
      />
      <FormError message={formError} />
      <Button
        label="Send reset link"
        size="lg"
        loading={busy}
        onPress={() => void submit()}
        testID="auth-submit"
      />
    </AuthScaffold>
  );
}
