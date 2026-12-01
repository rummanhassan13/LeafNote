import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import * as haptics from './haptics';
import { Icon, type IconName } from './icons';
import { springs, useMotionEnabled } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';
import { fontScaleCaps, radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  accessibilityLabel?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const PAD = 3;

/** Equal-width segments with a sliding paper indicator. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
  testID,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();
  const motionEnabled = useMotionEnabled();
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const segW = width > 0 ? (width - PAD * 2) / options.length : 0;
  const x = useSharedValue(0);

  useEffect(() => {
    const target = index * segW;
    x.value = motionEnabled ? withSpring(target, springs.snappy) : target;
  }, [index, segW, motionEnabled, x]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      role="radiogroup"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: colors.paperSunken }, style]}
    >
      {segW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            { width: segW, backgroundColor: colors.paperRaised, borderColor: colors.hairline },
            indicator,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Touchable
            key={o.value}
            role="radio"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected, checked: selected }}
            aria-checked={selected}
            onPress={() => {
              if (selected) return;
              haptics.tick();
              onChange(o.value);
            }}
            focusRadius={radii.sm}
            style={[styles.segment, segW === 0 && selected ? { backgroundColor: colors.paperRaised } : null]}
            testID={`segment-${o.value}`}
          >
            {o.icon ? <Icon name={o.icon} size={16} color={selected ? colors.ink : colors.inkMuted} /> : null}
            <Text
              variant="label"
              tone={selected ? 'ink' : 'muted'}
              numberOfLines={1}
              maxFontSizeMultiplier={fontScaleCaps.dense}
            >
              {o.label}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radii.md, padding: PAD, minHeight: 44 },
  indicator: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radii.sm + 1,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
    minHeight: 38,
    borderRadius: radii.sm + 1,
  },
});
