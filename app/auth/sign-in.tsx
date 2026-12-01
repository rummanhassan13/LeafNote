import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { authLinkError, isEmail } from '@/screens/accountFormat';
import { AccountsUnavailable, AuthScaffold, FormError, Notice, leaveAuth } from '@/screens/AccountParts';
import { getInitialUrl } from '@/backend/client/supabase';
import { useAuthStore } from '@/state';
import { Button, TextField, spacing } from '@/ui';

export default function SignInScreen() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const allowGuest = useAuthStore((s) => s.allowGuest);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Web: an expired confirmation link lands here with the reason in the URL.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const linkError = authLinkError(getInitialUrl() ?? window.location.href);
    if (linkError) void Promise.resolve().then(() => setFormError(linkError));
  }, []);

  if (status === 'disabled') return <AccountsUnavailable />;

  if (status === 'signedIn' && user && !busy) {
    return (
      <AuthScaffold title="You’re signed in." testID="sign-in-screen">
        <Notice title={user.email ?? 'Welcome back'}>Your plants are syncing to your account.</Notice>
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

  const submit = async () => {
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!isEmail(email)) next.email = 'That email address doesn’t look right.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      const res = await useAuthStore.getState().signIn(email, password);
      if (!res.ok) setFormError(res.error);
      else leaveAuth();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold
      title="Welcome back."
      subtitle="Sign in to see your plants on every device."
      testID="sign-in-screen"
    >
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
        returnKeyType="next"
        testID="auth-email"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        testID="auth-password"
      />
      <FormError message={formError} />
      <View style={styles.actions}>
        <Button label="Sign in" size="lg" loading={busy} onPress={() => void submit()} testID="auth-submit" />
        <Button
          label="Forgot password?"
          variant="ghost"
          onPress={() => router.push('/auth/reset')}
          testID="auth-forgot"
        />
      </View>
      <View style={styles.actions}>
        <Button
          label="New here? Create an account"
          variant="ghost"
          onPress={() => router.replace('/auth/sign-up')}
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
