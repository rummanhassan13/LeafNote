import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Icon } from './icons';
import { easings, useMotionEnabled } from './motion';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export interface ChatActionReceipt {
  label: string;
  before?: string | null;
  after?: string | null;
  /** When set, the action has been undone and the receipt reads as struck. */
  undone?: boolean;
  onUndo?: () => void;
}

export interface ChatBubbleProps {
  from: 'user' | 'assistant';
  text?: string;
  /** Assistant only: an applied action shown as a receipt inside the bubble. */
  receipt?: ChatActionReceipt;
  /** Assistant is still thinking — shows three soft dots. */
  pending?: boolean;
  /** e.g. "09:41". */
  timestamp?: string;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function Dot({ delay, enabled, colour }: { delay: number; enabled: boolean; colour: string }) {
  const o = useSharedValue(enabled ? 0.3 : 0.6);
  useEffect(() => {
    if (!enabled) return;
    o.value = withDelay(delay, withRepeat(withTiming(1, { duration: 520, easing: easings.inOut }), -1, true));
    return () => cancelAnimation(o);
  }, [delay, enabled, o]);
  return <AnimatedDot o={o} colour={colour} />;
}

function AnimatedDot({ o, colour }: { o: SharedValue<number>; colour: string }) {
  const s = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: colour }, s]} />;
}

function ReceiptBlock({ receipt }: { receipt: ChatActionReceipt }) {
  const { colors } = useTheme();
  const detail = [receipt.before, receipt.after].filter(Boolean).join(' → ');
  return (
    <View
      style={[styles.receipt, { backgroundColor: colors.mossSoft, borderColor: colors.hairline }]}
      accessible={!receipt.onUndo || receipt.undone}
      accessibilityLabel={`${receipt.undone ? 'Undone: ' : 'Done: '}${receipt.label}${detail ? `, ${detail}` : ''}`}
      testID="chat-receipt"
    >
      <Icon name={receipt.undone ? 'undo' : 'check'} size={16} color={colors.mossInk} />
      <View style={styles.receiptText}>
        <Text variant="label" tone="moss" style={receipt.undone ? styles.struck : undefined}>
          {receipt.label}
        </Text>
        {detail ? (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        ) : null}
        {receipt.undone ? (
          <Text variant="caption" tone="muted">
            Undone
          </Text>
        ) : null}
      </View>
      {receipt.onUndo && !receipt.undone ? (
        <Touchable
          role="button"
          accessibilityLabel={`Undo: ${receipt.label}`}
          onPress={receipt.onUndo}
          hitSlop={8}
          focusRadius={radii.sm}
          style={styles.undo}
        >
          <Text variant="label" tone="moss">
            Undo
          </Text>
        </Touchable>
      ) : null}
    </View>
  );
}

/**
 * Chat message. User messages sit right in a soft moss bubble; the assistant
 * writes left-aligned on paper, signed with a small sprout mark.
 */
export function ChatBubble({
  from,
  text,
  receipt,
  pending = false,
  timestamp,
  children,
  style,
  testID,
}: ChatBubbleProps) {
  const { colors } = useTheme();
  const motionEnabled = useMotionEnabled();
  const isUser = from === 'user';
  return (
    <View
      style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant, style]}
      testID={testID}
      accessibilityLabel={pending ? 'Assistant is typing' : undefined}
    >
      {!isUser ? (
        <View style={[styles.mark, { borderColor: colors.hairline, backgroundColor: colors.paperRaised }]}>
          <Icon name="assistant" size={16} color={colors.moss} />
        </View>
      ) : null}
      <View
        style={[
          styles.bubble,
          isUser
            ? [styles.user, { backgroundColor: colors.mossSoft }]
            : [styles.assistant, { backgroundColor: colors.paperRaised, borderColor: colors.hairline }],
        ]}
      >
        {pending ? (
          <View style={styles.dots} accessible accessibilityLabel="Assistant is typing">
            {[0, 160, 320].map((d) => (
              <Dot key={d} delay={d} enabled={motionEnabled} colour={colors.inkSubtle} />
            ))}
          </View>
        ) : null}
        {text ? (
          <Text variant="body" selectable>
            {text}
          </Text>
        ) : null}
        {children}
        {receipt && !isUser ? <ReceiptBlock receipt={receipt} /> : null}
        {timestamp ? (
          <Text variant="caption" tone="subtle" style={isUser ? styles.timeUser : undefined}>
            {timestamp}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.xs },
  rowUser: { justifyContent: 'flex-end', paddingLeft: spacing.xxxl },
  rowAssistant: { justifyContent: 'flex-start', paddingRight: spacing.xl },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bubble: {
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 2,
    gap: spacing.sm,
    flexShrink: 1,
  },
  user: { borderRadius: radii.lg, borderBottomRightRadius: radii.xs },
  assistant: { borderRadius: radii.lg, borderTopLeftRadius: radii.xs, borderWidth: StyleSheet.hairlineWidth },
  timeUser: { textAlign: 'right' },
  dots: { flexDirection: 'row', gap: 5, paddingVertical: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 3 },
  receipt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    minHeight: 44,
  },
  receiptText: { flex: 1, gap: 1, paddingVertical: spacing.xs },
  struck: { textDecorationLine: 'line-through' },
  undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
});
