/**
 * Account surfaces shared by routes: the auth screen scaffold, the first-sign-in "Keep these plants?"
 * sheet (mounted once at the root) and the Settings → Account section. All hidden when accounts are off.
 */
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { useAppStore, useAuthStore } from '@/state';
import {
  Button,
  Divider,
  IconButton,
  ListRow,
  Screen,
  SectionHeader,
  Sheet,
  Text,
  TextField,
  spacing,
  useReceipts,
} from '@/ui';

import { aiUsageLabel, syncLabel } from './accountFormat';

/* -------------------------------------------------------------------------- */
/* Navigation                                                                  */
/* -------------------------------------------------------------------------- */

/** Leave the auth flow: back where the person came from, or into the app (onboarding if needed). */
export function leaveAuth(): void {
  const onboarded = useAppStore.getState().data?.settings.onboarded ?? false;
  if (!onboarded && useAuthStore.getState().status === 'signedIn') {
    router.replace({ pathname: '/onboarding', params: { step: '1' } });
    return;
  }
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/* -------------------------------------------------------------------------- */
/* Auth scaffold                                                               */
/* -------------------------------------------------------------------------- */

export function AuthScaffold({
  title,
  subtitle,
  children,
  testID,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <Screen
      eyebrow="Leafnote"
      title={title}
      titleSize="title"
      subtitle={subtitle}
      top={
        <View style={styles.top}>
          <IconButton
            icon="chevron-left"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            testID="auth-back"
          />
        </View>
      }
      testID={testID}
    >
      <View style={styles.form}>{children}</View>
    </Screen>
  );
}

/** Shown on an auth route when the build has no Supabase configuration. */
export function AccountsUnavailable() {
  return (
    <AuthScaffold title="Accounts are off" subtitle="This copy of Leafnote keeps everything on your device.">
      <Button label="Back to Leafnote" onPress={() => router.replace('/')} testID="auth-unavailable" />
    </AuthScaffold>
  );
}

/** Calm inline error (form-level). */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text variant="bodySmall" tone="danger" accessibilityLiveRegion="polite" testID="auth-error">
      {message}
    </Text>
  );
}

/** A quiet note panel (e.g. "Check your inbox"). */
export function Notice({
  title,
  children,
  testID,
}: {
  title: string;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite" testID={testID}>
      <Text variant="heading">{title}</Text>
      {children ? (
        <Text variant="body" tone="muted">
          {children}
        </Text>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* First sign-in: keep local plants?                                           */
/* -------------------------------------------------------------------------- */

const plants = (n: number) => `${n} ${n === 1 ? 'plant' : 'plants'}`;

export function MergePrompt() {
  const choice = useAuthStore((s) => s.sync.choice);
  const phase = useAuthStore((s) => s.sync.phase);
  const [busy, setBusy] = useState<'keep' | 'fresh' | null>(null);
  const visible = phase === 'needsChoice' && !!choice;

  const decide = async (c: 'keep' | 'fresh') => {
    setBusy(c);
    try {
      await useAuthStore.getState().resolveMergeChoice(c);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => undefined}
      hideCloseButton
      title="Keep these plants in your account?"
      subtitle={
        choice
          ? `This device has ${plants(choice.localPlants)} that aren’t in your account yet.` +
            (choice.remotePlants ? ` Your account has ${plants(choice.remotePlants)}.` : '')
          : undefined
      }
      testID="merge-prompt"
    >
      <View style={styles.sheetBody}>
        <Text variant="bodySmall" tone="muted">
          Keep them and they move into your account, alongside anything already there. Start fresh and this
          device shows only your account’s plants.
        </Text>
        <View style={styles.row}>
          <Button
            label="Keep them"
            loading={busy === 'keep'}
            disabled={busy != null}
            onPress={() => void decide('keep')}
            testID="merge-keep"
          />
          <Button
            label="Start fresh"
            variant="ghost"
            loading={busy === 'fresh'}
            disabled={busy != null}
            onPress={() => void decide('fresh')}
            testID="merge-fresh"
          />
        </View>
      </View>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Settings → Account                                                          */
/* -------------------------------------------------------------------------- */

type AccountSheet = 'signOut' | 'delete' | 'name' | null;

export function AccountSection() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const me = useAuthStore((s) => s.me);
  const aiNotice = useAuthStore((s) => s.aiNotice);
  const sync = useAuthStore((s) => s.sync);
  const clock = useAppStore((s) => s.clock);
  const receipts = useReceipts();
  const [sheet, setSheet] = useState<AccountSheet>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  if (status === 'disabled') return null;

  if (status !== 'signedIn' || !user) {
    return (
      <View style={styles.section} testID="account-signed-out">
        <SectionHeader title="Account" />
        <Text variant="bodySmall" tone="muted" style={styles.note}>
          Sign in to keep your plants in sync across your phone, tablet and the web.
        </Text>
        <View style={styles.row}>
          <Button
            label="Sign in"
            disabled={status === 'loading'}
            onPress={() => router.push('/auth/sign-in')}
            testID="account-sign-in"
          />
          <Button
            label="Create account"
            variant="secondary"
            disabled={status === 'loading'}
            onPress={() => router.push('/auth/sign-up')}
            testID="account-sign-up"
          />
        </View>
      </View>
    );
  }

  const ai = aiUsageLabel(me, aiNotice);
  const close = () => {
    setSheet(null);
    setError(null);
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await useAuthStore.getState().signOut();
      close();
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await useAuthStore.getState().deleteAccount();
      if (res.ok) close();
      else setError(res.error);
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await useAuthStore.getState().updateDisplayName(name);
      if (res.ok) {
        close();
        receipts.push({ label: 'Name updated', icon: 'check' });
      } else setError(res.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section} testID="account-signed-in">
      <SectionHeader title="Account" />
      <ListRow icon="info" label="Signed in as" value={user.email ?? '—'} testID="account-email" />
      <Divider inset={36} />
      <ListRow
        icon="edit"
        label="Name"
        value={user.displayName ?? me?.displayName ?? 'Add your name'}
        onPress={() => {
          setName(user.displayName ?? me?.displayName ?? '');
          setSheet('name');
        }}
        testID="account-name"
      />
      <Divider inset={36} />
      <ListRow
        icon="refresh"
        label="Sync"
        value={syncLabel(sync, clock)}
        accessibilityHint="Sync now"
        onPress={() => void useAuthStore.getState().syncNow()}
        testID="account-sync"
      />
      <Divider inset={36} />
      <ListRow
        icon="assistant"
        label="AI this month"
        description={ai.tone === 'warn' ? ai.value : undefined}
        value={ai.tone === 'warn' ? undefined : ai.value}
        testID="account-ai"
      />
      {me?.isAdmin ? (
        <>
          <Divider inset={36} />
          <ListRow
            icon="grid"
            label="Admin dashboard"
            onPress={() => router.push('/admin' as string as Href)}
            testID="account-admin"
          />
        </>
      ) : null}
      <Divider inset={36} />
      <ListRow
        icon="arrow-right"
        label="Sign out"
        onPress={() => setSheet('signOut')}
        testID="account-sign-out"
      />
      <Divider inset={36} />
      <ListRow
        icon="trash"
        label="Delete account"
        destructive
        onPress={() => setSheet('delete')}
        testID="account-delete"
      />

      <Sheet
        visible={sheet === 'signOut'}
        onClose={close}
        title="Sign out?"
        subtitle="Your plants stay in your account. This device goes back to a clean start."
      >
        <View style={styles.sheetBody}>
          {sync.pending ? (
            <Text variant="bodySmall" tone="clay">
              {`${sync.pending} ${sync.pending === 1 ? 'change hasn’t' : 'changes haven’t'} reached your account yet and will be lost if you sign out now.`}
            </Text>
          ) : null}
          <View style={styles.row}>
            <Button
              label="Sign out"
              loading={busy}
              onPress={() => void signOut()}
              testID="confirm-sign-out"
            />
            <Button label="Cancel" variant="ghost" onPress={close} />
          </View>
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'delete'}
        onClose={close}
        title="Delete your account?"
        subtitle="This permanently deletes your account, your plants, their history and photos. It can’t be undone."
      >
        <View style={styles.sheetBody}>
          <FormError message={error} />
          <View style={styles.row}>
            <Button
              label="Delete my account"
              variant="danger"
              loading={busy}
              onPress={() => void deleteAccount()}
              testID="confirm-delete-account"
            />
            <Button label="Cancel" variant="ghost" onPress={close} />
          </View>
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'name'}
        onClose={close}
        title="Your name"
        subtitle="How Leafnote addresses you."
      >
        <View style={styles.sheetBody}>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            autoCapitalize="words"
            error={error}
            testID="account-name-input"
          />
          <Button label="Save" loading={busy} onPress={() => void saveName()} testID="account-name-save" />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', marginHorizontal: -spacing.sm },
  form: { gap: spacing.lg, maxWidth: 440, paddingTop: spacing.sm },
  notice: { gap: spacing.sm, paddingVertical: spacing.md },
  section: { gap: spacing.xs, marginBottom: spacing.xxl },
  note: { marginBottom: spacing.xs, maxWidth: 480 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  sheetBody: { gap: spacing.lg, paddingBottom: spacing.md },
});
