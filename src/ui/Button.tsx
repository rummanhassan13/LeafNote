import {
  ActivityIndicator,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { success, tap, tick } from './haptics';
import { Icon, type IconName } from './icons';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing, type ColorTokens } from './tokens';
import { Touchable } from './Touchable';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: (e: GestureResponderEvent) => void;
  /** Fires before onPress — useful to read the press location (ripples). */
  onPressIn?: (e: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconPosition?: 'start' | 'end';
  loading?: boolean;
  disabled?: boolean;
  /** Haptic on press: 'tap' (default), 'success', 'tick' or 'none'. No-op on web. */
  haptic?: 'tap' | 'success' | 'tick' | 'none';
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const hapticFns = { tap, success, tick };

const heights: Record<ButtonSize, number> = { sm: 36, md: 48, lg: 56 };
const padX: Record<ButtonSize, number> = { sm: spacing.md, md: spacing.lg + 2, lg: spacing.xl };

function palette(colors: ColorTokens, variant: ButtonVariant, pressed: boolean) {
  switch (variant) {
    case 'primary':
      return { bg: pressed ? colors.mossInk : colors.moss, fg: colors.onMoss, border: 'transparent' };
    case 'danger':
      return { bg: colors.danger, fg: colors.onDanger, border: 'transparent', dim: pressed };
    case 'secondary':
      return { bg: pressed ? colors.paperSunken : colors.paperRaised, fg: colors.ink, border: colors.border };
    case 'ghost':
      return { bg: pressed ? colors.mossSoft : 'transparent', fg: colors.mossInk, border: 'transparent' };
  }
}

export function Button({
  label,
  onPress,
  onPressIn,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'start',
  loading = false,
  disabled = false,
  haptic = 'tap',
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const iconSize = size === 'sm' ? 16 : 20;

  const handlePress = (e: GestureResponderEvent) => {
    if (inactive) return;
    if (haptic !== 'none') hapticFns[haptic]();
    onPress?.(e);
  };

  return (
    <Touchable
      onPress={handlePress}
      onPressIn={onPressIn}
      disabled={inactive}
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      aria-disabled={inactive || undefined}
      aria-busy={loading || undefined}
      focusRadius={radii.md}
      hitSlop={size === 'sm' ? 8 : 4}
      testID={testID}
      style={({ pressed }) => {
        const p = palette(colors, variant, pressed);
        return [
          styles.base,
          {
            minHeight: heights[size],
            paddingHorizontal: padX[size],
            backgroundColor: p.bg,
            borderColor: p.border,
            borderWidth: p.border === 'transparent' ? 0 : 1,
          },
          fullWidth && styles.fullWidth,
          inactive && !loading && styles.disabled,
          'dim' in p && p.dim ? styles.dim : null,
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const fg = palette(colors, variant, pressed).fg;
        return (
          <View style={styles.row}>
            {loading ? (
              <ActivityIndicator size="small" color={fg} testID="button-spinner" />
            ) : icon && iconPosition === 'start' ? (
              <Icon name={icon} size={iconSize} color={fg} />
            ) : null}
            <Text
              variant={size === 'sm' ? 'label' : 'label'}
              style={[{ color: fg }, size === 'lg' && styles.lgLabel]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.6}
            >
              {label}
            </Text>
            {!loading && icon && iconPosition === 'end' ? (
              <Icon name={icon} size={iconSize} color={fg} />
            ) : null}
          </View>
        );
      }}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fullWidth: { alignSelf: 'stretch' },
  disabled: { opacity: 0.45 },
  dim: { opacity: 0.88 },
  lgLabel: { fontSize: 16, lineHeight: 20 },
});
