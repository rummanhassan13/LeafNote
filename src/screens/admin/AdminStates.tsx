/** The admin gate's non-data states: not configured, signed out, not an admin, loading, error. */
import { Platform, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { CLIENT_ENV, SERVER_ENV } from '@/backend/contract';
import { Button, Divider, Icon, Skeleton, Text, radii, spacing, useTheme, type IconName } from '@/ui';

import { AdminPage, useAdminLayout } from './AdminPage';

const SIGN_IN = '/auth/sign-in?next=%2Fadmin' as Href;

function EnvName({ name }: { name: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.env, { backgroundColor: colors.paperSunken }]}>
      <Text variant="caption" style={styles.envText} selectable>
        {name}
      </Text>
    </View>
  );
}

function EnvGroup({ title, names }: { title: string; names: string[] }) {
  return (
    <View style={styles.envGroup}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      <View style={styles.envRow}>
        {names.map((n) => (
          <EnvName key={n} name={n} />
        ))}
      </View>
    </View>
  );
}

function StateMark({ icon }: { icon: IconName }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.mark, { borderColor: colors.hairline }]}>
      <Icon name={icon} size={22} color={colors.mossInk} />
    </View>
  );
}

export function AdminNotConfigured({ where }: { where: 'client' | 'server' }) {
  return (
    <AdminPage narrow testID="admin-not-configured">
      <View style={styles.state}>
        <StateMark icon="settings" />
        <Text variant="title">Accounts aren’t switched on yet.</Text>
        <Text variant="body" tone="muted" style={styles.para}>
          {where === 'client'
            ? 'The admin area needs Leafnote accounts, which run on Supabase. Add the project’s URL and publishable key to the app’s environment, give the server its secret key and the admin emails, then rebuild. Until then Leafnote stays local-only, with every note kept on the device.'
            : 'This app has accounts, but the server can’t reach Supabase. Add the project’s URL and secret key to the server environment (and the admin emails), then redeploy.'}
        </Text>
        <Divider spacing={spacing.xs} />
        {where === 'client' ? (
          <EnvGroup title="App (public)" names={[CLIENT_ENV.url, CLIENT_ENV.publishableKey]} />
        ) : null}
        <EnvGroup
          title="Server (secret, never EXPO_PUBLIC_)"
          names={[SERVER_ENV.url, SERVER_ENV.secretKey, SERVER_ENV.adminEmails]}
        />
      </View>
    </AdminPage>
  );
}

export function AdminSignedOut() {
  return (
    <AdminPage narrow testID="admin-signed-out">
      <View style={styles.state}>
        <StateMark icon="leaf" />
        <Text variant="title">Sign in to tend the garden.</Text>
        <Text variant="body" tone="muted" style={styles.para}>
          The admin area shows every account’s usage and AI allowance, so it’s only open to admins.
        </Text>
        <Button
          label="Sign in as an admin"
          icon="arrow-right"
          iconPosition="end"
          onPress={() => router.push(SIGN_IN)}
          testID="admin-sign-in"
        />
      </View>
    </AdminPage>
  );
}

export function AdminForbidden() {
  return (
    <AdminPage narrow testID="admin-forbidden">
      <View style={styles.state}>
        <StateMark icon="info" />
        <Text variant="title">This account isn’t an admin.</Text>
        <Text variant="body" tone="muted" style={styles.para}>
          Admins are listed in the server’s {SERVER_ENV.adminEmails} variable (comma-separated emails), or
          have profiles.is_admin set in the database. Ask an existing admin to switch it on for you, then come
          back.
        </Text>
        <Button
          label="Use another account"
          variant="secondary"
          onPress={() => router.push(SIGN_IN)}
          testID="admin-switch-account"
        />
      </View>
    </AdminPage>
  );
}

export function AdminError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <AdminPage narrow testID="admin-error">
      <View style={styles.state} accessibilityLiveRegion="polite" aria-live="polite">
        <StateMark icon="alert" />
        <Text variant="title">The ledger didn’t load.</Text>
        <Text variant="body" tone="muted" style={styles.para} testID="admin-error-message">
          {message}
        </Text>
        <Button label="Try again" icon="refresh" onPress={onRetry} testID="admin-retry" />
      </View>
    </AdminPage>
  );
}

/** Skeleton of the overview: header, stat grid, chart and a few table rows. */
export function AdminLoading() {
  const { wide } = useAdminLayout();
  const cols = wide ? 3 : 2;
  return (
    <AdminPage title="Overview" testID="admin-loading">
      <View
        style={styles.skeleton}
        accessibilityLabel="Loading admin stats"
        accessibilityLiveRegion="polite"
        role={Platform.OS === 'web' ? 'status' : undefined}
      >
        <Skeleton width={280} height={14} />
        <View style={styles.skelGrid}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={[styles.skelTile, { width: `${100 / cols - 3}%` }]}>
              <Skeleton width={96} height={34} />
              <Skeleton width={120} height={12} />
            </View>
          ))}
        </View>
        <Skeleton height={wide ? 260 : 220} radius={radii.md} />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} height={40} />
        ))}
      </View>
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  state: { gap: spacing.lg, paddingTop: spacing.md, maxWidth: 560 },
  para: { maxWidth: 540 },
  mark: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  envGroup: { gap: spacing.sm },
  envRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  env: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.xs },
  envText: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  skeleton: { gap: spacing.xl },
  skelGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.xl, columnGap: '4%' },
  skelTile: { gap: spacing.sm },
});
