import { StyleSheet, View } from 'react-native';

import type { AdminStats } from '@/backend/contract';
import { Divider, Text, fontFamilies, spacing } from '@/ui';

import { compact, full } from './format';

/** AI calls, tokens and failures per provider/model this month, busiest first. */
export function ModelTable({ rows, wide }: { rows: AdminStats['byModel']; wide: boolean }) {
  const sorted = [...rows].sort((a, b) => b.calls - a.calls);
  if (sorted.length === 0) {
    return (
      <Text variant="bodySmall" tone="muted" testID="admin-models-empty">
        No AI calls yet this month.
      </Text>
    );
  }
  return (
    <View role="table" accessibilityLabel="AI usage by model" testID="admin-models">
      <View role="row" style={styles.row}>
        <Text variant="caption" tone="muted" style={styles.model} role="columnheader">
          Model
        </Text>
        <Text variant="caption" tone="muted" style={styles.num} role="columnheader">
          Calls
        </Text>
        <Text variant="caption" tone="muted" style={styles.num} role="columnheader">
          Tokens
        </Text>
        <Text variant="caption" tone="muted" style={styles.num} role="columnheader">
          Failures
        </Text>
        {wide ? (
          <Text variant="caption" tone="muted" style={styles.num} role="columnheader">
            Failure rate
          </Text>
        ) : null}
      </View>
      <Divider />
      {sorted.map((m) => {
        const rate = m.calls > 0 ? (m.failures / m.calls) * 100 : 0;
        return (
          <View key={`${m.provider}/${m.model}`}>
            <View role="row" style={styles.row} testID={`admin-model-${m.provider}-${m.model}`}>
              <View style={styles.model} role="cell">
                <Text variant="bodySmall" style={styles.strong} numberOfLines={1}>
                  {m.model}
                </Text>
                <Text variant="caption" tone="subtle">
                  {m.provider === 'mock' ? 'mock (fallback)' : m.provider}
                </Text>
              </View>
              <Text variant="bodySmall" style={styles.num} role="cell">
                {full(m.calls)}
              </Text>
              <Text variant="bodySmall" style={styles.num} role="cell">
                {compact(m.tokens)}
              </Text>
              <Text variant="bodySmall" tone={m.failures > 0 ? 'clay' : 'ink'} style={styles.num} role="cell">
                {full(m.failures)}
              </Text>
              {wide ? (
                <Text variant="bodySmall" tone="muted" style={styles.num} role="cell">
                  {rate === 0 ? '0%' : rate < 0.1 ? '<0.1%' : `${rate.toFixed(1)}%`}
                </Text>
              ) : null}
            </View>
            <Divider />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingVertical: 6 },
  model: { flex: 2.2, minWidth: 0 },
  num: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  strong: { fontFamily: fontFamilies.sansMedium },
});
