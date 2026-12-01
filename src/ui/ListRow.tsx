import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import * as haptics from './haptics';
import { Icon, type IconName } from './icons';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export interface ListRowProps {
  label: string;
  /** Secondary line under the label. */
  description?: string;
  /** Right-aligned value text, e.g. "08:00" or "Lisbon". */
  value?: string;
  icon?: IconName;
  /** Custom leading element (thumbnail). Overrides `icon`. */
  leading?: ReactNode;
  onPress?: () => void;
  /** Show a chevron. Defaults to true when `onPress` is set and there is no switch. */
  chevron?: boolean;
  /** Renders a switch; the whole row toggles it. */
  switchValue?: boolean;
  onSwitchChange?: (value: boolean) => void;
  destructive?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function ListRow({
  label,
  description,
  value,
  icon,
  leading,
  onPress,
  chevron,
  switchValue,
  onSwitchChange,
  destructive = false,
  disabled = false,
  accessibilityHint,
  style,
  testID,
}: ListRowProps) {
  const { colors } = useTheme();
  const hasSwitch = switchValue !== undefined && onSwitchChange !== undefined;
  const showChevron = chevron ?? (!!onPress && !hasSwitch);
  const fg = destructive ? colors.danger : colors.ink;

  const content = (
    <>
      {leading ??
        (icon ? <Icon name={icon} size={22} color={destructive ? colors.danger : colors.inkMuted} /> : null)}
      <View style={styles.text}>
        <Text variant="body" style={{ color: fg }}>
          {label}
        </Text>
        {description ? (
          <Text variant="bodySmall" tone="muted">
            {description}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="bodySmall" tone="muted" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      {hasSwitch ? <SwitchTrack on={switchValue} /> : null}
      {showChevron ? <Icon name="chevron-right" size={18} color={colors.inkSubtle} /> : null}
    </>
  );

  if (!onPress && !hasSwitch) {
    return (
      <View
        style={[styles.row, style]}
        accessible
        accessibilityLabel={[label, description, value].filter(Boolean).join(', ')}
        testID={testID}
      >
        {content}
      </View>
    );
  }

  return (
    <Touchable
      onPress={() => {
        if (hasSwitch) {
          haptics.tick();
          onSwitchChange(!switchValue);
        } else {
          onPress?.();
        }
      }}
      disabled={disabled}
      role={hasSwitch ? 'switch' : 'button'}
      accessibilityLabel={[label, description, value].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={hasSwitch ? { checked: switchValue, disabled } : { disabled }}
      aria-checked={hasSwitch ? switchValue : undefined}
      aria-disabled={disabled || undefined}
      focusRadius={radii.sm}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.paperSunken },
        disabled && styles.disabled,
        style,
      ]}
    >
      {content}
    </Touchable>
  );
}

/**
 * Purely visual switch for switch rows: the row itself is the single labelled
 * `role="switch"`, so the track carries no semantics or focus of its own.
 */
function SwitchTrack({ on }: { on: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      pointerEvents="none"
      style={[styles.track, { backgroundColor: on ? colors.moss : colors.border }]}
    >
      <View
        style={[
          styles.thumb,
          { backgroundColor: on ? colors.onMoss : colors.paperRaised },
          on ? styles.thumbOn : null,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  thumb: { width: 20, height: 20, borderRadius: 10 },
  thumbOn: { alignSelf: 'flex-end' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  text: { flex: 1, gap: 2 },
  value: { maxWidth: '45%', textAlign: 'right' },
  disabled: { opacity: 0.45 },
});
