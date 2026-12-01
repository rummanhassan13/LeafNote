import { StyleSheet, View } from 'react-native';

import type { AppData } from '@/core';
import type { ChatReceipt } from '@/state';
import { Icon, Text, Touchable, radii, spacing, useTheme } from '@/ui';

/** An applied assistant action inside a chat bubble, with Undo (testID `receipt-undo`). */
export function ChatReceiptRow({ receipt, onUndo }: { receipt: ChatReceipt; onUndo: () => void }) {
  const { colors } = useTheme();
  const detail = [receipt.before, receipt.after].filter(Boolean).join(' → ');
  return (
    <View
      style={[styles.receipt, { backgroundColor: colors.mossSoft, borderColor: colors.hairline }]}
      testID="chat-receipt"
    >
      <Icon name={receipt.undone ? 'undo' : 'check'} size={16} color={colors.mossInk} />
      <View
        style={styles.text}
        accessible
        accessibilityLabel={`${receipt.undone ? 'Undone' : 'Done'}: ${receipt.label}${detail ? `, ${detail}` : ''}`}
      >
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
      {!receipt.undone ? (
        <Touchable
          role="button"
          accessibilityLabel={`Undo: ${receipt.label}`}
          onPress={onUndo}
          hitSlop={8}
          focusRadius={radii.sm}
          style={({ pressed }) => [styles.undo, pressed && { backgroundColor: colors.paperRaised }]}
          testID="receipt-undo"
        >
          <Icon name="undo" size={14} color={colors.mossInk} />
          <Text variant="label" tone="moss">
            Undo
          </Text>
        </Touchable>
      ) : null}
    </View>
  );
}

/** Starter prompts tailored to the user's own plants and spots. */
export function chatSuggestions(data: AppData | null): string[] {
  const fallback = [
    'I moved the monstera to the bedroom',
    'Watered all balcony plants',
    'Why are my basil leaves curling?',
    'What needs water today?',
  ];
  if (!data) return fallback;
  const plants = data.plants.filter((p) => p.status === 'active');
  if (!plants.length) return ['What needs water today?', 'How often should I water a monstera?'];
  const out: string[] = [];
  const zoneCounts = data.zones
    .map((z) => ({ z, n: plants.filter((p) => p.zoneId === z.id).length }))
    .sort((a, b) => b.n - a.n);
  const mover = plants.find((p) => /monstera/i.test(p.species.commonName)) ?? plants[0];
  const target =
    data.zones.find((z) => z.id !== mover.zoneId && /bed/i.test(z.name)) ??
    data.zones.find((z) => z.id !== mover.zoneId);
  if (target) out.push(`I moved ${mover.nickname} to the ${target.name.toLowerCase()}`);
  const outdoorZone =
    zoneCounts.find(({ z, n }) => n > 0 && z.defaultSetting !== 'indoor')?.z ?? zoneCounts[0]?.z;
  if (outdoorZone) out.push(`Watered all ${outdoorZone.name.toLowerCase()} plants`);
  const herb =
    plants.find((p) => /basil|mint|rosemary|tomato/i.test(p.species.commonName)) ?? plants[plants.length - 1];
  out.push(`Why are ${herb.nickname}’s leaves curling?`);
  out.push('What needs water today?');
  return out;
}

const styles = StyleSheet.create({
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
  text: { flex: 1, gap: 1, paddingVertical: spacing.xs },
  struck: { textDecorationLine: 'line-through' },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
  },
});
