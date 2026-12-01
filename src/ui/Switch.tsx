import { Platform, Switch as RNSwitch, type StyleProp, type ViewStyle } from 'react-native';

import * as haptics from './haptics';
import { useTheme } from './theme';

export interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Required unless the switch sits inside a labelled ListRow. */
  accessibilityLabel?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Themed platform switch (native control on iOS/Android, accessible checkbox on web). */
export function Switch({ value, onValueChange, accessibilityLabel, disabled, style, testID }: SwitchProps) {
  const { colors } = useTheme();
  return (
    <RNSwitch
      value={value}
      onValueChange={(v) => {
        haptics.tick();
        onValueChange(v);
      }}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      role="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      aria-disabled={disabled || undefined}
      trackColor={{ false: colors.border, true: colors.moss }}
      thumbColor={Platform.OS === 'android' ? (value ? colors.paperRaised : colors.paper) : undefined}
      ios_backgroundColor={colors.border}
      style={style}
      testID={testID}
    />
  );
}

/** Alias — some screens read better with "Toggle". */
export const Toggle = Switch;
