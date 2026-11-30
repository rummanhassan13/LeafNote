import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './icons';
import { Text } from './Text';
import { useTheme } from './theme';
import { fontScaleCaps, radii, spacing } from './tokens';

export interface TagProps {
  label: string;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Quiet outlined metadata tag (zone, pot, "Pet-safe"). Non-interactive; use Chip for choices. */
export function Tag({ label, icon, style, testID }: TagProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tag, { borderColor: colors.hairline }, style]} testID={testID}>
      {icon ? <Icon name={icon} size={13} color={colors.inkMuted} /> : null}
      <Text variant="caption" tone="muted" maxFontSizeMultiplier={fontScaleCaps.dense}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.xs,
    borderWidth: 1,
  },
});
