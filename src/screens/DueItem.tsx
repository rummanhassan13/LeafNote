/**
 * A plant that needs you today. Mirrors `DueRow` from the design system but
 * carries per-plant testIDs (`due-row-<id>`, `watered-<id>`…) for e2e tests;
 * DueRow hard-codes its button testIDs.
 */
import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type HostInstance } from 'react-native';

import type { PlantMood, ReminderType } from '@/core';
import {
  Button,
  Icon,
  MoodBadge,
  PlantPhoto,
  Text,
  Touchable,
  WaterRipple,
  haptics,
  radii,
  spacing,
  useTheme,
} from '@/ui';

export interface DueItemProps {
  plantId: string;
  nickname: string;
  photoUri?: string | null;
  reason: string;
  reminderType: ReminderType;
  zone?: string;
  mood?: PlantMood;
  statusLabel?: string;
  onWatered: () => void;
  onCheckSoil: () => void;
  onSnooze: () => void;
  onPressPlant?: () => void;
}

export function DueItem({
  plantId,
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
}: DueItemProps) {
  const { colors } = useTheme();
  const rowRef = useRef<HostInstance>(null);
  const [ripple, setRipple] = useState<{ n: number; origin: { x: number; y: number } | null }>({
    n: 0,
    origin: null,
  });

  const onPressIn = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const node = rowRef.current;
    if (node && typeof node.measureInWindow === 'function' && Number.isFinite(pageX)) {
      node.measureInWindow((x, y) => setRipple((r) => ({ n: r.n, origin: { x: pageX - x, y: pageY - y } })));
    }
  };

  const watered = (
    <Button
      key="watered"
      label="Watered"
      icon="drop"
      size="sm"
      variant={reminderType === 'water' ? 'primary' : 'secondary'}
      haptic="none"
      onPressIn={onPressIn}
      onPress={() => {
        haptics.success();
        setRipple((r) => ({ n: r.n + 1, origin: r.origin }));
        onWatered();
      }}
      accessibilityLabel={`Watered ${nickname}`}
      testID={`watered-${plantId}`}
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
      testID={`check-${plantId}`}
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
      accessibilityLabel={`Snooze ${nickname} until tomorrow`}
      testID={`snooze-${plantId}`}
    />
  );

  const photo = <PlantPhoto uri={photoUri} style={styles.thumb} />;

  return (
    <View
      ref={rowRef}
      style={[styles.row, { backgroundColor: colors.paperRaised, borderColor: colors.hairline }]}
      testID={`due-row-${plantId}`}
    >
      <View style={styles.top}>
        {onPressPlant ? (
          <Touchable
            onPress={onPressPlant}
            role="link"
            accessibilityLabel={`Open ${nickname}`}
            focusRadius={radii.md}
          >
            {photo}
          </Touchable>
        ) : (
          photo
        )}
        <View style={styles.text}>
          {statusLabel || zone ? (
            <Text variant="caption" tone={statusLabel ? 'clay' : 'muted'} style={styles.meta}>
              {[statusLabel, zone].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <View style={styles.titleRow}>
            <Text variant="heading" numberOfLines={1} style={styles.shrink}>
              {nickname}
            </Text>
            {mood ? <MoodBadge mood={mood} /> : null}
          </View>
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
    gap: spacing.md + 2,
    overflow: 'hidden',
  },
  top: { flexDirection: 'row', gap: spacing.md + 2 },
  thumb: { width: 72, height: 90, borderRadius: radii.md },
  text: { flex: 1, gap: spacing.xs },
  meta: { textTransform: 'uppercase', letterSpacing: 0.8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  reason: { flexDirection: 'row', gap: spacing.xs + 2, alignItems: 'flex-start', marginTop: 2 },
  reasonIcon: { marginTop: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  snooze: { marginLeft: 'auto', paddingHorizontal: spacing.sm },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
});
