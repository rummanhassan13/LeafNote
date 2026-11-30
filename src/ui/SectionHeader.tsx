import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export interface SectionHeaderProps {
  title: string;
  /** Optional quiet aside after the title, e.g. a count "3". */
  meta?: string;
  action?: { label: string; onPress: () => void; accessibilityLabel?: string };
  style?: StyleProp<ViewStyle>;
}

/** Serif, letter-spaced small-caps-style label with an optional text action on the right. */
export function SectionHeader({ title, meta, action, style }: SectionHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleRow}>
        <Text variant="overline" tone="muted" role="heading">
          {title}
        </Text>
        {meta ? (
          <Text variant="caption" tone="subtle">
            {meta}
          </Text>
        ) : null}
      </View>
      {action ? (
        <Touchable
          onPress={action.onPress}
          role="button"
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          focusRadius={radii.sm}
          hitSlop={12}
          style={({ pressed }) => [styles.action, pressed && { backgroundColor: colors.mossSoft }]}
        >
          <Text variant="label" tone="moss">
            {action.label}
          </Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    gap: spacing.md,
  },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flexShrink: 1 },
  action: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.sm },
});
