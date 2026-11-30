import type { ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from './theme';
import { radii, spacing, type ColorTokens } from './tokens';
import { Touchable } from './Touchable';

export type CardVariant = 'flat' | 'raised' | 'sunken' | 'moss' | 'clay' | 'water';

export interface CardProps {
  children?: ReactNode;
  /** `flat` (default): raised paper + hairline. `raised` adds the one soft shadow. Tints for callouts. */
  variant?: CardVariant;
  /** Inner padding (px). Default 16. Use 0 for edge-to-edge photos. */
  padding?: number;
  /** Makes the whole card a button. */
  onPress?: (e: GestureResponderEvent) => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function surface(colors: ColorTokens, variant: CardVariant, scheme: 'light' | 'dark'): ViewStyle {
  switch (variant) {
    case 'flat':
      return { backgroundColor: colors.paperRaised, borderColor: colors.hairline };
    case 'raised':
      return {
        backgroundColor: colors.paperRaised,
        borderColor: colors.hairline,
        boxShadow:
          scheme === 'dark'
            ? '0px 1px 2px rgba(0, 0, 0, 0.4), 0px 10px 28px rgba(0, 0, 0, 0.35)'
            : '0px 1px 2px rgba(30, 38, 32, 0.05), 0px 10px 28px rgba(30, 38, 32, 0.08)',
      };
    case 'sunken':
      return { backgroundColor: colors.paperSunken, borderColor: 'transparent' };
    case 'moss':
      return { backgroundColor: colors.mossSoft, borderColor: 'transparent' };
    case 'clay':
      return { backgroundColor: colors.claySoft, borderColor: 'transparent' };
    case 'water':
      return { backgroundColor: colors.waterSoft, borderColor: 'transparent' };
  }
}

export function Card({
  children,
  variant = 'flat',
  padding = spacing.lg,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: CardProps) {
  const { colors, scheme } = useTheme();
  const base = [styles.card, surface(colors, variant, scheme), { padding }];
  if (onPress) {
    return (
      <Touchable
        onPress={onPress}
        role="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        focusRadius={radii.lg}
        testID={testID}
        style={({ pressed }) => [base, pressed && { opacity: 0.92 }, style]}
      >
        {children}
      </Touchable>
    );
  }
  return (
    <View style={[base, style]} accessibilityLabel={accessibilityLabel} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
