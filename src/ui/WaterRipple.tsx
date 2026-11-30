import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { easings, useMotionEnabled } from './motion';
import { useTheme } from './theme';
import { motion } from './tokens';

export interface WaterRippleProps {
  /** Increment to play a ripple (0 = idle). */
  trigger: number;
  /** Ripple centre within the overlay (px). Defaults to the centre. */
  origin?: { x: number; y: number } | null;
  color?: string;
  onDone?: () => void;
  style?: StyleProp<ViewStyle>;
}

const RINGS = 3;
const STAGGER = 140;

function Ring({
  progress,
  cx,
  cy,
  radius,
  color,
}: {
  progress: SharedValue<number>;
  cx: number;
  cy: number;
  radius: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: progress.value <= 0 || progress.value >= 1 ? 0 : (1 - progress.value) * 0.7,
    transform: [{ scale: 0.05 + progress.value * 0.95 }],
  }));
  return (
    <Animated.View
      style={[
        styles.ring,
        {
          left: cx - radius,
          top: cy - radius,
          width: radius * 2,
          height: radius * 2,
          borderRadius: radius,
          borderColor: color,
        },
        style,
      ]}
    />
  );
}

/**
 * Concentric water-coloured rings spreading from the press point — the
 * "watered" confirmation. Under reduced motion it is a brief soft wash instead.
 * Place it as the last child of a `position: relative` container; it never
 * intercepts touches.
 */
export function WaterRipple({ trigger, origin, color, onDone, style }: WaterRippleProps) {
  const { colors } = useTheme();
  const motionEnabled = useMotionEnabled();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const p0 = useSharedValue(0);
  const p1 = useSharedValue(0);
  const p2 = useSharedValue(0);
  const wash = useSharedValue(0);
  const rings = [p0, p1, p2];

  useEffect(() => {
    if (trigger <= 0) return;
    const total = motionEnabled ? motion.duration.ripple + STAGGER * (RINGS - 1) : motion.duration.slow;
    if (motionEnabled) {
      [p0, p1, p2].forEach((p, i) => {
        p.value = 0;
        p.value = withDelay(
          i * STAGGER,
          withTiming(1, { duration: motion.duration.ripple, easing: easings.out }),
        );
      });
    } else {
      wash.value = 0.35;
      wash.value = withTiming(0, { duration: motion.duration.slow });
    }
    const t = setTimeout(() => onDone?.(), total);
    return () => clearTimeout(t);
    // onDone intentionally excluded: a new callback identity must not replay the ripple.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, motionEnabled]);

  const washStyle = useAnimatedStyle(() => ({ opacity: wash.value }));
  const c = color ?? colors.water;
  const cx = origin?.x ?? size.w / 2;
  const cy = origin?.y ?? size.h / 2;
  // Radius reaching the farthest corner from the origin.
  const radius = Math.max(24, Math.hypot(Math.max(cx, size.w - cx), Math.max(cy, size.h - cy)));

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.clip, style]}
      onLayout={(e: LayoutChangeEvent) =>
        setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
      }
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="water-ripple"
    >
      {motionEnabled ? (
        size.w > 0 ? (
          rings.map((p, i) => <Ring key={i} progress={p} cx={cx} cy={cy} radius={radius} color={c} />)
        ) : null
      ) : (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c }, washStyle]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 2 },
});
