import { useEffect } from 'react';
import type { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { easings, useMotionEnabled } from './motion';
import { useTheme } from './theme';
import { radii } from './tokens';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Placeholder block with a slow breathing pulse (static under reduced motion). */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm, style }: SkeletonProps) {
  const { colors } = useTheme();
  const motionEnabled = useMotionEnabled();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!motionEnabled) return;
    opacity.value = withRepeat(withTiming(0.55, { duration: 900, easing: easings.inOut }), -1, true);
    return () => cancelAnimation(opacity);
  }, [motionEnabled, opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="skeleton"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.paperSunken }, animated, style]}
    />
  );
}
