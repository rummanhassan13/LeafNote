import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { SoilReading } from '@/core/types';

import * as haptics from './haptics';
import { Icon } from './icons';
import { SoilIllustration } from './illustrations';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export const soilReadingMeta: Record<SoilReading, { label: string; hint: string }> = {
  bone_dry: { label: 'Bone dry', hint: 'Dusty, pulling away from the pot' },
  dry: { label: 'Dry', hint: 'Dry a finger-joint down' },
  slightly_damp: { label: 'Slightly damp', hint: 'Cool, a little moist' },
  still_wet: { label: 'Still wet', hint: 'Soil sticks to your finger' },
};

export const soilReadings: readonly SoilReading[] = ['bone_dry', 'dry', 'slightly_damp', 'still_wet'];

export interface SoilReadingPickerProps {
  onSelect: (reading: SoilReading) => void;
  value?: SoilReading | null;
  /** Default "How was the soil?" */
  question?: string;
  /** Optional line under the question, e.g. the plant's check method. */
  helper?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** "How was the soil?" — four illustrated answers in a 2×2 grid. */
export function SoilReadingPicker({
  onSelect,
  value = null,
  question = 'How was the soil?',
  helper,
  style,
  testID,
}: SoilReadingPickerProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, style]} testID={testID}>
      <View style={styles.head}>
        <Text variant="heading">{question}</Text>
        {helper ? (
          <Text variant="bodySmall" tone="muted">
            {helper}
          </Text>
        ) : null}
      </View>
      <View style={styles.grid} role="radiogroup" accessibilityLabel={question}>
        {soilReadings.map((r) => {
          const selected = value === r;
          const m = soilReadingMeta[r];
          return (
            <Touchable
              key={r}
              role="radio"
              accessibilityLabel={`${m.label}. ${m.hint}`}
              accessibilityState={{ selected, checked: selected }}
              aria-checked={selected}
              onPress={() => {
                haptics.tick();
                onSelect(r);
              }}
              focusRadius={radii.md}
              testID={`soil-option-${r}`}
              style={({ pressed }) => [
                styles.option,
                {
                  borderColor: selected ? colors.moss : colors.hairline,
                  borderWidth: selected ? 1.5 : 1,
                  backgroundColor: selected
                    ? colors.mossSoft
                    : pressed
                      ? colors.paperSunken
                      : colors.paperRaised,
                },
              ]}
            >
              <View style={styles.optionTop}>
                <SoilIllustration reading={r} width={48} />
                {selected ? <Icon name="check" size={18} color={colors.mossInk} /> : null}
              </View>
              <Text variant="label">{m.label}</Text>
              <Text variant="caption" tone="muted">
                {m.hint}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  head: { gap: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 2 },
  option: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 120,
    padding: spacing.md,
    borderRadius: radii.md,
    gap: spacing.xs,
  },
  optionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
});
