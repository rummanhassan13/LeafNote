import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './IconButton';
import { springs, timing, useMotionEnabled } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Short line under the title. */
  subtitle?: string;
  children?: ReactNode;
  /** Accessible name when there is no title. */
  accessibilityLabel?: string;
  /** Hide the close button (swipe/backdrop/back still close). */
  hideCloseButton?: boolean;
  /** Max height as a fraction of the window (default 0.9). */
  maxHeightRatio?: number;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

const CLOSE_DISTANCE = 96;
const CLOSE_VELOCITY = 0.9;

/**
 * Modal bottom sheet: springs up, backdrop fades, closes by swipe-down on the
 * header, backdrop tap, the close button or Android back / Escape on web.
 */
const FLOAT_MIN_WIDTH = 760;

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  accessibilityLabel,
  hideCloseButton = false,
  maxHeightRatio = 0.9,
  contentStyle,
  testID,
}: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: winH, width: winW } = useWindowDimensions();
  // On wide screens the sheet floats as a centred card instead of hugging the bottom edge.
  const floating = winW >= FLOAT_MIN_WIDTH;
  const motionEnabled = useMotionEnabled();
  const translateY = useSharedValue(winH);
  const backdrop = useSharedValue(0);

  // Stay mounted while the close animation plays ("adjust state on prop change" pattern).
  const [prevVisible, setPrevVisible] = useState(visible);
  const [closing, setClosing] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setClosing(!visible && motionEnabled);
  }
  const mounted = visible || closing;

  useEffect(() => {
    if (visible) {
      if (motionEnabled) {
        translateY.set(winH);
        translateY.set(withSpring(0, springs.sheet));
        backdrop.set(withTiming(1, timing.base));
      } else {
        translateY.set(0);
        backdrop.set(1);
      }
      return;
    }
    if (!closing) return;
    translateY.set(withTiming(winH, timing.base));
    backdrop.set(withTiming(0, timing.base));
    const t = setTimeout(() => setClosing(false), timing.base.duration + 40);
    return () => clearTimeout(t);
  }, [visible, closing, motionEnabled, winH, translateY, backdrop]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          translateY.set(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) {
            onClose();
          } else {
            translateY.set(withSpring(0, springs.sheet));
          }
        },
        onPanResponderTerminate: () => {
          translateY.set(withSpring(0, springs.sheet));
        },
      }),
    [translateY, onClose],
  );

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.get() }));

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={[styles.root, floating && styles.rootFloating]}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropStyle]}
        />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close sheet"
          role="button"
          testID="sheet-backdrop"
        />
        <Animated.View
          role="dialog"
          aria-modal
          accessibilityViewIsModal
          accessibilityLabel={accessibilityLabel ?? title}
          style={[
            styles.sheet,
            floating && styles.sheetFloating,
            {
              backgroundColor: colors.paperRaised,
              borderColor: colors.hairline,
              maxHeight: winH * maxHeightRatio,
              paddingBottom: floating ? spacing.lg : Math.max(insets.bottom, spacing.lg),
            },
            sheetStyle,
          ]}
        >
          <View {...pan.panHandlers} style={[styles.header, floating && styles.headerFloating]}>
            {floating ? null : <View style={[styles.handle, { backgroundColor: colors.border }]} />}
            {title || !hideCloseButton ? (
              <View style={styles.titleRow}>
                <View style={styles.titles}>
                  {title ? <Text variant="title">{title}</Text> : null}
                  {subtitle ? (
                    <Text variant="body" tone="muted">
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
                {!hideCloseButton ? (
                  <IconButton
                    icon="close"
                    accessibilityLabel="Close"
                    onPress={onClose}
                    variant="tonal"
                    size={40}
                    iconSize={18}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
          <View style={[styles.content, contentStyle]}>{children}</View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  rootFloating: { justifyContent: 'center', padding: spacing.xl },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    ...(Platform.OS === 'web' ? { boxShadow: '0px -8px 40px rgba(0, 0, 0, 0.12)' } : null),
  },
  sheetFloating: {
    borderRadius: radii.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    maxWidth: 560,
    ...(Platform.OS === 'web' ? { boxShadow: '0px 16px 48px rgba(0, 0, 0, 0.18)' } : null),
  },
  headerFloating: { paddingTop: spacing.xl },
  header: { paddingTop: spacing.sm, paddingHorizontal: spacing.gutter, paddingBottom: spacing.md },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
    opacity: 0.6,
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  titles: { flex: 1, gap: spacing.xs },
  content: { paddingHorizontal: spacing.gutter, flexShrink: 1 },
});
