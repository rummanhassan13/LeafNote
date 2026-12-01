import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as haptics from './haptics';
import { Icon, type IconName } from './icons';
import { useMotionEnabled } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';
import { motion, palettes, radii, spacing, zIndex } from './tokens';
import { Touchable } from './Touchable';

export interface ReceiptProps {
  /** What happened, e.g. "Logged watering for 3 balcony plants". */
  label: string;
  /** Optional state change shown as "before → after". */
  before?: string | null;
  after?: string | null;
  icon?: IconName;
  /** Shows an Undo button when provided. */
  onUndo?: () => void;
  /** Called on auto-dismiss, after Undo, and when closed. */
  onDismiss: () => void;
  /** Auto-dismiss delay in ms (default 6000). 0 disables auto-dismiss. */
  duration?: number;
  undoLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Snackbar-style action receipt on an inverse surface, with an Undo button
 * and a hairline that quietly runs down until it auto-dismisses.
 */
export function Receipt({
  label,
  before,
  after,
  icon = 'check',
  onUndo,
  onDismiss,
  duration = motion.duration.receipt,
  undoLabel = 'Undo',
  style,
  testID,
}: ReceiptProps) {
  const { scheme } = useTheme();
  const inv = palettes[scheme === 'dark' ? 'light' : 'dark'];
  const motionEnabled = useMotionEnabled();
  const progress = useSharedValue(1);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);
  const done = useRef(false);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    dismissRef.current();
  }, []);

  useEffect(() => {
    if (duration <= 0) return;
    const t = setTimeout(finish, duration);
    if (motionEnabled) progress.value = withTiming(0, { duration, easing: Easing.linear });
    return () => {
      clearTimeout(t);
      cancelAnimation(progress);
    };
  }, [duration, finish, motionEnabled, progress]);

  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  const detail = before || after ? [before, after].filter(Boolean).join(' → ') : null;

  return (
    <View
      style={[styles.receipt, { backgroundColor: inv.paperRaised, borderColor: inv.hairline }, style]}
      accessibilityLiveRegion="polite"
      aria-live="polite"
      role="alert"
      testID={testID}
    >
      <View style={styles.row}>
        <View style={[styles.iconWell, { backgroundColor: inv.mossSoft }]}>
          <Icon name={icon} size={16} color={inv.mossInk} />
        </View>
        <View style={styles.text}>
          <Text variant="label" style={{ color: inv.ink }}>
            {label}
          </Text>
          {detail ? (
            <Text variant="caption" style={{ color: inv.inkMuted }}>
              {detail}
            </Text>
          ) : null}
        </View>
        {onUndo ? (
          <Touchable
            role="button"
            accessibilityLabel={`${undoLabel}: ${label}`}
            onPress={() => {
              haptics.tick();
              onUndo();
              finish();
            }}
            focusRadius={radii.sm}
            hitSlop={8}
            style={({ pressed }) => [styles.undo, pressed && { backgroundColor: inv.mossSoft }]}
            testID="receipt-undo"
          >
            <Icon name="undo" size={16} color={inv.mossInk} />
            <Text variant="label" style={{ color: inv.mossInk }}>
              {undoLabel}
            </Text>
          </Touchable>
        ) : null}
      </View>
      {duration > 0 ? (
        <View style={[styles.track, { backgroundColor: inv.hairline }]}>
          <Animated.View style={[styles.bar, { backgroundColor: inv.moss }, bar]} testID="receipt-progress" />
        </View>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Host + hook                                                                */
/* -------------------------------------------------------------------------- */

export interface ReceiptInput {
  label: string;
  before?: string | null;
  after?: string | null;
  icon?: IconName;
  onUndo?: () => void;
  duration?: number;
}

interface ReceiptEntry extends ReceiptInput {
  id: number;
}

export interface ReceiptsApi {
  /** Shows a receipt (replacing the current one). Returns its id. */
  push: (receipt: ReceiptInput) => number;
  dismiss: (id?: number) => void;
}

const noop: ReceiptsApi = { push: () => -1, dismiss: () => undefined };
const ReceiptContext = createContext<ReceiptsApi | null>(null);

/** Push receipts from anywhere under `<ReceiptHost>`. Outside a host it is a safe no-op. */
export function useReceipts(): ReceiptsApi {
  return useContext(ReceiptContext) ?? noop;
}

export interface ReceiptHostProps {
  children: ReactNode;
  /** Extra space above the bottom safe area, e.g. a tab bar height. */
  bottomOffset?: number;
  /** Space taken by a left navigation rail, so receipts centre on the content. */
  leftOffset?: number;
}

/** Renders the latest receipt floating above content at the bottom of the screen. */
export function ReceiptHost({ children, bottomOffset = 0, leftOffset = 0 }: ReceiptHostProps) {
  const insets = useSafeAreaInsets();
  const motionEnabled = useMotionEnabled();
  const [current, setCurrent] = useState<ReceiptEntry | null>(null);
  const nextId = useRef(1);

  const push = useCallback((r: ReceiptInput) => {
    const id = nextId.current++;
    setCurrent({ ...r, id });
    return id;
  }, []);
  const dismiss = useCallback((id?: number) => {
    setCurrent((c) => (c && (id == null || c.id === id) ? null : c));
  }, []);
  const api = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ReceiptContext.Provider value={api}>
      {children}
      {current ? (
        <Animated.View
          key={current.id}
          entering={motionEnabled ? FadeInDown.duration(motion.duration.base) : undefined}
          exiting={motionEnabled ? FadeOutDown.duration(motion.duration.fast) : undefined}
          pointerEvents="box-none"
          style={[
            styles.host,
            { bottom: insets.bottom + bottomOffset + spacing.md, left: spacing.lg + leftOffset },
          ]}
        >
          <Receipt
            label={current.label}
            before={current.before}
            after={current.after}
            icon={current.icon}
            onUndo={current.onUndo}
            duration={current.duration}
            onDismiss={() => dismiss(current.id)}
          />
        </Animated.View>
      ) : null}
    </ReceiptContext.Provider>
  );
}

const styles = StyleSheet.create({
  receipt: {
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.18)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm + 2,
    minHeight: 56,
  },
  iconWell: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
  },
  track: { height: StyleSheet.hairlineWidth * 2 },
  bar: { height: '100%', width: '100%', transformOrigin: 'left' },
  host: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignSelf: 'center',
    maxWidth: 560,
    marginHorizontal: 'auto',
    zIndex: zIndex.toast,
  },
});
