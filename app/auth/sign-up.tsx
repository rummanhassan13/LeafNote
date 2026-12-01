import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { MIN_PASSWORD, isEmail } from '@/screens/accountFormat';
import { AccountsUnavailable, AuthScaffold, FormError, Notice, leaveAuth } from '@/screens/AccountParts';
import { useAuthStore } from '@/state';
import { Button, TextField, spacing } from '@/ui';

export default function SignUpScreen() {
  const status = useAuthStore((s) => s.status);
  const allowGuest = useAuthStore((s) => s.allowGuest);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (status === 'disabled') return <AccountsUnavailable />;

  if (sentTo) {
    return (
      <AuthScaffold title="Check your inbox to confirm your email." testID="sign-up-screen">
        <Notice title="One more step" testID="auth-confirm-notice">
          {`We sent a link to ${sentTo}. Open it to confirm your address, then sign in here.`}
        </Notice>
        <Button label="Go to sign in" onPress={() => router.replace('/auth/sign-in')} testID="auth-switch" />
      </AuthScaffold>
    );
  }

  const submit = async () => {
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!isEmail(email)) next.email = 'That email address doesn’t look right.';
    if (password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      const res = await useAuthStore.getState().signUp(email, password, name);
      if (!res.ok) setFormError(res.error);
      else if (res.needsConfirmation) setSentTo(email.trim());
      else leaveAuth();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold
      title="Create your account."
      subtitle="Your plants, their history and photos — on every device, backed up."
      testID="sign-up-screen"
    >
      <TextField
        label="Your name (optional)"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={60}
        testID="auth-name"
      />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        inputMode="email"
        testID="auth-email"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        helper={`At least ${MIN_PASSWORD} characters.`}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={() => void submit()}
        testID="auth-password"
      />
      <FormError message={formError} />
      <View style={styles.actions}>
        <Button
          label="Create account"
          size="lg"
          loading={busy}
          onPress={() => void submit()}
          testID="auth-submit"
        />
      </View>
      <View style={styles.actions}>
        <Button
          label="Already have an account? Sign in"
          variant="ghost"
          onPress={() => router.replace('/auth/sign-in')}
          testID="auth-switch"
        />
        {allowGuest ? (
          <Button
            label="Continue without an account"
            variant="ghost"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            testID="auth-guest"
          />
        ) : null}
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
});
