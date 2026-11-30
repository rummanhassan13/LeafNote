import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from './theme';

export interface DividerProps {
  /** Left inset (px), e.g. to align with list text after a thumbnail. */
  inset?: number;
  vertical?: boolean;
  /** Vertical breathing room above/below a horizontal divider. */
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

/** A true 1px hairline. */
export function Divider({ inset = 0, vertical = false, spacing = 0, style }: DividerProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        vertical
          ? { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: spacing }
          : { height: StyleSheet.hairlineWidth, marginLeft: inset, marginVertical: spacing },
        { backgroundColor: colors.hairline },
        style,
      ]}
    />
  );
}
