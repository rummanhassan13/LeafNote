import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './icons';
import { Text, type TextTone } from './Text';
import { useTheme } from './theme';
import { fontFamilies, fontScaleCaps, radii, spacing, type ColorTokens } from './tokens';

export type BadgeTone = 'neutral' | 'moss' | 'clay' | 'water' | 'danger';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: IconName;
  /** Accessible text when the visible label is terse (e.g. "3" → "3 plants due"). */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function badgeColors(
  colors: ColorTokens,
  tone: BadgeTone,
): { bg: string; fg: string; text: TextTone } {
  switch (tone) {
    case 'neutral':
      return { bg: colors.paperSunken, fg: colors.inkMuted, text: 'muted' };
    case 'moss':
      return { bg: colors.mossSoft, fg: colors.mossInk, text: 'moss' };
    case 'clay':
      return { bg: colors.claySoft, fg: colors.clayInk, text: 'clay' };
    case 'water':
      return { bg: colors.waterSoft, fg: colors.waterInk, text: 'water' };
    case 'danger':
      return { bg: colors.dangerSoft, fg: colors.danger, text: 'danger' };
  }
}

/** Small soft-tinted pill: icon + text (never colour alone). */
export function Badge({ label, tone = 'neutral', icon, accessibilityLabel, style, testID }: BadgeProps) {
  const { colors } = useTheme();
  const c = badgeColors(colors, tone);
  return (
    <View
      style={[styles.badge, { backgroundColor: c.bg }, style]}
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
    >
      {icon ? <Icon name={icon} size={14} color={c.fg} /> : null}
      <Text variant="caption" tone={c.text} style={styles.text} maxFontSizeMultiplier={fontScaleCaps.dense}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  text: { fontFamily: fontFamilies.sansMedium },
});
