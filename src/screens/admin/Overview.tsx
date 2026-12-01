/** Overview parts: headline figures and the active AI configuration. */
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';

import type { AdminStats } from '@/backend/contract';
import { SERVER_ENV } from '@/backend/contract';
import { Button, Card, Icon, Text, fontFamilies, spacing, useTheme } from '@/ui';

import { compact, full } from './format';

interface Figure {
  key: string;
  label: string;
  value: number;
  note?: string;
}

export function headlineFigures(stats: AdminStats): Figure[] {
  const t = stats.totals;
  return [
    { key: 'users', label: 'Users', value: t.users },
    { key: 'new', label: 'New this week', value: t.newUsers7d },
    { key: 'active', label: 'Active this week', value: t.activeUsers7d },
    { key: 'plants', label: 'Plants', value: t.plants },
    { key: 'calls', label: 'AI calls this month', value: t.aiCallsMonth },
    { key: 'tokens', label: 'Tokens this month', value: t.tokensMonth },
  ];
}

/** Six large serif figures in a ruled grid (3 × 2 on desktop, 2 × 3 on phones). */
export function HeadlineStats({ stats, columns }: { stats: AdminStats; columns: 2 | 3 | 6 }) {
  const { colors } = useTheme();
  const figures = headlineFigures(stats);
  return (
    <View style={[styles.grid, { borderColor: colors.hairline }]} testID="admin-headline">
      {figures.map((f, i) => {
        const col = i % columns;
        return (
          <View
            key={f.key}
            accessible
            accessibilityLabel={`${f.label}: ${full(f.value)}`}
            testID={`admin-stat-${f.key}`}
            style={[
              styles.tile,
              {
                width: `${100 / columns}%`,
                borderColor: colors.hairline,
                borderLeftWidth: col === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopWidth: i < columns ? 0 : StyleSheet.hairlineWidth,
                paddingLeft: col === 0 ? 0 : spacing.lg,
              },
            ]}
          >
            <Text
              variant="display"
              role="none"
              style={styles.figure}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.4}
            >
              {compact(f.value)}
            </Text>
            <Text variant="caption" tone="muted">
              {f.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** "AI · google · gemini-3.5-flash · 200K tokens a month by default", or a clay warning on the mock. */
export function AiConfigLine({ ai }: { ai: AdminStats['ai'] }) {
  const { colors } = useTheme();
  if (ai.mock) {
    return (
      <Card variant="clay" testID="admin-ai-mock">
        <View style={styles.mockRow}>
          <Icon name="alert" size={18} color={colors.clayInk} />
          <View style={styles.flex}>
            <Text variant="label" tone="clay">
              AI is running on the mock
            </Text>
            <Text variant="bodySmall" tone="muted">
              No provider key is set, so identify, care plans, briefs and chat use Leafnote’s built-in rules.
              Choose a provider and paste its API key in AI settings (or set AI_PROVIDER and its key in the
              server environment) to use a real model. Allowances still apply once it’s on (
              {compact(ai.defaultMonthlyTokens)} tokens a month by default, {SERVER_ENV.defaultMonthlyTokens}
              ).
            </Text>
            <AISettingsLink />
          </View>
        </View>
      </Card>
    );
  }
  return (
    <View
      style={styles.aiLine}
      accessible
      accessibilityLabel={`AI provider ${ai.provider}, model ${ai.model}. Default allowance ${full(ai.defaultMonthlyTokens)} tokens a month.`}
      testID="admin-ai-config"
    >
      <View style={[styles.dot, { backgroundColor: colors.moss }]} />
      <Text variant="bodySmall" tone="muted">
        <Text variant="bodySmall" style={styles.strong}>
          {ai.provider}
        </Text>
        {'  ·  '}
        <Text variant="bodySmall" style={styles.strong}>
          {ai.model}
        </Text>
        {'  ·  '}
        {compact(ai.defaultMonthlyTokens)} tokens a month by default
      </Text>
      <AISettingsLink />
    </View>
  );
}

export const AI_SETTINGS_HREF = '/admin/ai' as Href;

function AISettingsLink() {
  return (
    <Button
      label="AI settings"
      variant="ghost"
      size="sm"
      icon="arrow-right"
      iconPosition="end"
      onPress={() => router.push(AI_SETTINGS_HREF)}
      accessibilityLabel="Open AI settings: provider, model and API keys"
      style={styles.link}
      testID="admin-ai-settings-link"
    />
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth },
  tile: { paddingVertical: spacing.lg, paddingRight: spacing.md, gap: spacing.xxs },
  figure: { fontVariant: ['lining-nums'], fontSize: 44, lineHeight: 52 },
  mockRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  flex: { flex: 1, gap: spacing.xxs },
  aiLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  link: { alignSelf: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  strong: { fontFamily: fontFamilies.sansMedium },
});
