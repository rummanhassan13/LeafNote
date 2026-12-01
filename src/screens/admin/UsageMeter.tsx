import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text, spacing, useTheme } from '@/ui';

import { NEAR_LIMIT, compact, usageRatio } from './format';

export interface UsageMeterProps {
  tokens: number;
  allowance: number;
  /** Thin (4px) in table rows, 8px on the user page. */
  size?: 'thin' | 'regular';
  showLabel?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Tokens used against the monthly allowance: moss, clay past 80 %. The track is the same hue, softer. */
export function UsageMeter({
  tokens,
  allowance,
  size = 'thin',
  showLabel = true,
  style,
  testID,
}: UsageMeterProps) {
  const { colors } = useTheme();
  const ratio = usageRatio(tokens, allowance);
  const near = ratio > NEAR_LIMIT;
  const pct = Number.isFinite(ratio) ? Math.round(ratio * 100) : null;
  const height = size === 'thin' ? 4 : 8;
  const fill = Math.min(1, Number.isFinite(ratio) ? ratio : 1);
  const summary =
    allowance <= 0
      ? `${compact(tokens)} tokens, no allowance`
      : `${compact(tokens)} of ${compact(allowance)} tokens, ${pct}%${ratio > 1 ? ', over the allowance' : near ? ', near the allowance' : ''}`;
  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel={summary} testID={testID}>
      {showLabel ? (
        <View style={styles.labels}>
          <Text variant="caption" style={styles.nums}>
            {compact(tokens)}
            <Text variant="caption" tone="subtle">
              {' '}
              / {allowance <= 0 ? '0' : compact(allowance)}
            </Text>
          </Text>
          <Text variant="caption" tone={near ? 'clay' : 'subtle'} style={styles.nums}>
            {pct == null ? 'Off' : `${pct}%`}
          </Text>
        </View>
      ) : null}
      <View
        style={[
          styles.track,
          { height, borderRadius: height / 2, backgroundColor: near ? colors.claySoft : colors.mossSoft },
        ]}
      >
        {fill > 0 ? (
          <View
            testID={testID ? `${testID}-fill` : undefined}
            style={{
              width: `${Math.max(fill * 100, 2)}%`,
              height,
              borderRadius: height / 2,
              backgroundColor: near ? colors.clay : colors.moss,
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, minWidth: 0 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  nums: { fontVariant: ['tabular-nums'] },
  track: { width: '100%', overflow: 'hidden' },
});
