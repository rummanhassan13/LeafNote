import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AdminPage, useAdminLayout } from '@/screens/admin/AdminPage';
import { useAdmin, useAdminStats } from '@/screens/admin/AdminData';
import { DailyChart } from '@/screens/admin/DailyChart';
import { timeUtc } from '@/screens/admin/format';
import { ModelTable } from '@/screens/admin/ModelTable';
import { AiConfigLine, HeadlineStats } from '@/screens/admin/Overview';
import { UsersTable } from '@/screens/admin/UsersTable';
import { Divider, IconButton, Text, spacing } from '@/ui';

function Section({
  title,
  meta,
  children,
  style,
}: {
  title: string;
  meta?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.section, style]}>
      <Divider />
      <View style={styles.sectionHead}>
        <Text variant="heading">{title}</Text>
        {meta ? (
          <Text variant="caption" tone="subtle">
            {meta}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export default function AdminOverview() {
  const { state, reload, demo } = useAdmin();
  const stats = useAdminStats();
  const { width, wide } = useAdminLayout();
  if (!stats) return null;
  const refreshing = state.status === 'ready' && state.refreshing;
  const columns = width >= 1100 ? 6 : width >= 600 ? 3 : 2;
  const split = width >= 1100;

  return (
    <AdminPage
      title="Overview"
      subtitle={`Last ${stats.daily.length} days · updated ${timeUtc(stats.generatedAt)}`}
      demo={demo}
      right={
        <IconButton
          icon="refresh"
          variant="outline"
          accessibilityLabel="Refresh stats"
          onPress={reload}
          disabled={refreshing}
          testID="admin-refresh"
        />
      }
      testID="admin-overview"
    >
      <View style={[styles.body, refreshing && styles.refreshing]} aria-busy={refreshing || undefined}>
        <AiConfigLine ai={stats.ai} />
        <HeadlineStats stats={stats} columns={columns} />

        <View style={split ? styles.split : styles.stack}>
          <Section title="Daily activity" meta="UTC days" style={split ? styles.main : null}>
            <DailyChart days={stats.daily} />
          </Section>
          <Section title="AI by model" meta="This month" style={split ? styles.aside : null}>
            <ModelTable rows={stats.byModel} wide={wide && !split} />
          </Section>
        </View>

        <Section title="Users" meta="Tokens are this month’s, against each allowance">
          <UsersTable
            users={stats.users}
            defaultTokens={stats.ai.defaultMonthlyTokens}
            now={stats.generatedAt}
            wide={wide}
          />
        </Section>
      </View>
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.xxl },
  refreshing: { opacity: 0.6 },
  section: { gap: spacing.lg },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.md,
    flexWrap: 'wrap',
    paddingTop: spacing.sm,
  },
  split: { flexDirection: 'row', gap: 48, alignItems: 'flex-start' },
  stack: { gap: spacing.xxl },
  main: { flex: 2, minWidth: 0 },
  aside: { flex: 1, minWidth: 0 },
});
