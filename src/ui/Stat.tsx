import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text, type TextTone } from './Text';
import { spacing } from './tokens';

export interface StatProps {
  value: string | number;
  label: string;
  /** Small unit after the number, e.g. "°", "d", "%". */
  unit?: string;
  tone?: TextTone;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Big serif number over a small label. Read as one phrase by screen readers. */
export function Stat({ value, label, unit, tone = 'ink', style, testID }: StatProps) {
  return (
    <View
      style={[styles.stat, style]}
      accessible
      accessibilityLabel={`${value}${unit ?? ''} ${label}`}
      testID={testID}
    >
      <View style={styles.valueRow}>
        <Text variant="number" tone={tone}>
          {value}
        </Text>
        {unit ? (
          <Text variant="subheading" tone="muted" style={styles.unit}>
            {unit}
          </Text>
        ) : null}
      </View>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { gap: spacing.xxs },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  unit: { marginLeft: 2, marginTop: 2 },
});
