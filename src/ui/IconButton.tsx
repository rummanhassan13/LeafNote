import { StyleSheet, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

import * as haptics from './haptics';
import { Icon, type IconName } from './icons';
import { useTheme } from './theme';
import { radii, touchTarget } from './tokens';
import { Touchable } from './Touchable';

export interface IconButtonProps {
  icon: IconName;
  /** Required: icon-only controls must be named for screen readers. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: (e: GestureResponderEvent) => void;
  /** `plain` (default), `tonal` (soft moss fill) or `outline` (hairline ring). */
  variant?: 'plain' | 'tonal' | 'outline';
  /** Box size in px (never below 44). */
  size?: number;
  iconSize?: number;
  color?: string;
  disabled?: boolean;
  /** Toggle-style buttons: exposes `accessibilityState.selected`. */
  selected?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function IconButton({
  icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  variant = 'plain',
  size = touchTarget,
  iconSize = 22,
  color,
  disabled = false,
  selected,
  haptic = true,
  style,
  testID,
}: IconButtonProps) {
  const { colors } = useTheme();
  const box = Math.max(size, touchTarget);
  return (
    <Touchable
      onPress={(e) => {
        if (haptic) haptics.tick();
        onPress?.(e);
      }}
      disabled={disabled}
      role="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, selected }}
      aria-disabled={disabled || undefined}
      aria-pressed={selected}
      focusRadius={radii.pill}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        { width: box, height: box, borderRadius: box / 2 },
        variant === 'tonal' && { backgroundColor: selected ? colors.moss : colors.mossSoft },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.border },
        pressed && { backgroundColor: variant === 'tonal' ? colors.moss : colors.paperSunken },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Icon
        name={icon}
        size={iconSize}
        color={color ?? (variant === 'tonal' && selected ? colors.onMoss : colors.ink)}
      />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});
