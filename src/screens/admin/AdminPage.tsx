import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';

import { Badge, Icon, Screen, Text, Touchable, radii, spacing, useTheme } from '@/ui';

/** Width of the admin column on desktop (wider than the app's 720 reading column: tables need room). */
export const ADMIN_MAX_WIDTH = 1160;
/** From here the overview uses table rows and multi-column grids. */
export const ADMIN_WIDE = 860;

export function useAdminLayout() {
  const { width } = useWindowDimensions();
  return { width, wide: width >= ADMIN_WIDE, gutter: width >= ADMIN_WIDE ? 40 : spacing.gutter };
}

function leave(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** Quiet text link with a chevron, used for "Leafnote" / "Overview" breadcrumbs. */
export function BackLink({ label, fallback, testID }: { label: string; fallback: Href; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Touchable
      role="link"
      accessibilityLabel={`Back to ${label}`}
      onPress={() => leave(fallback)}
      focusRadius={radii.sm}
      hitSlop={10}
      testID={testID}
      style={({ pressed }) => [styles.back, pressed && { backgroundColor: colors.paperSunken }]}
    >
      <Icon name="chevron-left" size={16} color={colors.inkMuted} />
      <Text variant="label" tone="muted">
        {label}
      </Text>
    </Touchable>
  );
}

export interface AdminPageProps {
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  /** Breadcrumb target; defaults to the app. */
  back?: { label: string; fallback: Href };
  /** Narrow (720) column for state messages; wide (1160) for the dashboard. */
  narrow?: boolean;
  demo?: boolean;
  children?: ReactNode;
  testID?: string;
}

/** Admin scaffold: the app's paper Screen with an "Admin" eyebrow, a breadcrumb and a wider column. */
export function AdminPage({
  title,
  subtitle,
  right,
  back = { label: 'Leafnote', fallback: '/settings' },
  narrow = false,
  demo = false,
  children,
  testID,
}: AdminPageProps) {
  const { gutter } = useAdminLayout();
  return (
    <Screen
      eyebrow="Admin"
      title={title}
      titleSize="title"
      subtitle={subtitle}
      right={right}
      gutter={gutter}
      contentContainerStyle={{ maxWidth: narrow ? 720 : ADMIN_MAX_WIDTH }}
      top={
        <View style={styles.top}>
          <BackLink label={back.label} fallback={back.fallback} testID="admin-back" />
          {demo ? (
            <Badge
              label="Demo data"
              tone="water"
              icon="info"
              accessibilityLabel="Demo data: fixture shown locally, nothing is saved"
            />
          ) : null}
        </View>
      }
      testID={testID}
    >
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
    paddingRight: spacing.sm,
    paddingLeft: spacing.xxs,
    marginLeft: -spacing.xxs,
    borderRadius: radii.sm,
  },
});
