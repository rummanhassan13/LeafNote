import { useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { PlantMood, ReminderType } from '@/core/types';

import { Button } from './Button';
import * as haptics from './haptics';
import { Icon } from './icons';
import { MoodBadge } from './MoodBadge';
import { PlantPhoto } from './seedPhotos';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';
import { WaterRipple } from './WaterRipple';

export interface DueRowProps {
  nickname: string;
  photoUri?: string | null;
  /** The "because…" line, e.g. "Hot, dry week on the balcony → 2 days sooner". */
  reason: string;
  /** `water` → primary action "Watered"; `check` → primary action "Check soil". */
  reminderType: ReminderType;
  zone?: string;
  mood?: PlantMood;
  /** e.g. "Overdue by 2 days" — shown in clay text before the zone. */
  statusLabel?: string;
  onWatered: () => void;
  onCheckSoil: () => void;
  onSnooze: () => void;
  onPressPlant?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A plant that needs you today, with its reason and one-tap actions. */
export function DueRow({
  nickname,
  photoUri,
  reason,
  reminderType,
  zone,
  mood,
  statusLabel,
  onWatered,
  onCheckSoil,
  onSnooze,
  onPressPlant,
  style,
  testID,
}: DueRowProps) {
  const { colors } = useTheme();
  const rowRef = useRef<HostInstance>(null);
  const [ripple, setRipple] = useState<{ n: number; origin: { x: number; y: number } | null }>({
    n: 0,
    origin: null,
  });

  const handleWateredPressIn = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const node = rowRef.current;
    if (node && typeof node.measureInWindow === 'function' && Number.isFinite(pageX)) {
      node.measureInWindow((x, y) => {
        setRipple((r) => ({ n: r.n, origin: { x: pageX - x, y: pageY - y } }));
      });
    }
  };

  const handleWatered = () => {
    haptics.success();
    setRipple((r) => ({ n: r.n + 1, origin: r.origin }));
    onWatered();
  };

  const watered = (
    <Button
      key="watered"
      label="Watered"
      icon="drop"
      size="sm"
      variant={reminderType === 'water' ? 'primary' : 'secondary'}
      haptic="none"
      onPressIn={handleWateredPressIn}
      onPress={handleWatered}
      accessibilityLabel={`Watered ${nickname}`}
      testID={testID ? `${testID}-watered` : 'due-watered'}
    />
  );
  const check = (
    <Button
      key="check"
      label="Check soil"
      icon="soil"
      size="sm"
      variant={reminderType === 'check' ? 'primary' : 'secondary'}
      onPress={onCheckSoil}
      accessibilityLabel={`Check soil for ${nickname}`}
      testID={testID ? `${testID}-check` : 'due-check'}
    />
  );
  const snooze = (
    <Button
      key="snooze"
      label="Snooze"
      size="sm"
      variant="ghost"
      haptic="tick"
      onPress={onSnooze}
      style={styles.snooze}
      accessibilityLabel={`Snooze ${nickname}`}
      testID={testID ? `${testID}-snooze` : 'due-snooze'}
    />
  );

  return (
    <View
      ref={rowRef}
      style={[styles.row, { backgroundColor: colors.paperRaised, borderColor: colors.hairline }, style]}
      testID={testID}
    >
      <View style={styles.top}>
        {onPressPlant ? (
          <Touchable
            onPress={onPressPlant}
            role="button"
            accessibilityLabel={`Open ${nickname}`}
            focusRadius={radii.md}
          >
            <PlantPhoto uri={photoUri} style={styles.thumb} />
          </Touchable>
        ) : (
          <PlantPhoto uri={photoUri} style={styles.thumb} />
        )}
        <View style={styles.text}>
          <View style={styles.titleRow}>
            <Text variant="heading" numberOfLines={1} style={styles.flexShrink}>
              {nickname}
            </Text>
            {mood ? <MoodBadge mood={mood} /> : null}
          </View>
          {zone || statusLabel ? (
            <Text variant="caption" tone={statusLabel ? 'clay' : 'muted'}>
              {[statusLabel, zone].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <View style={styles.reason}>
            <Icon
              name={reminderType === 'water' ? 'drop' : 'soil'}
              size={14}
              color={colors.inkSubtle}
              style={styles.reasonIcon}
            />
            <Text variant="bodySmall" tone="muted" style={styles.flex}>
              {reason}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        {reminderType === 'water' ? [watered, check, snooze] : [check, watered, snooze]}
      </View>
      <WaterRipple trigger={ripple.n} origin={ripple.origin} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md + 2,
    gap: spacing.md,
    overflow: 'hidden',
  },
  top: { flexDirection: 'row', gap: spacing.md + 2 },
  thumb: { width: 64, height: 80, borderRadius: radii.md },
  text: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  reason: { flexDirection: 'row', gap: spacing.xs + 2, alignItems: 'flex-start', marginTop: 2 },
  reasonIcon: { marginTop: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  snooze: { marginLeft: 'auto', paddingHorizontal: spacing.sm },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
});
