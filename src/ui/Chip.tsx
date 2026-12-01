import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import * as haptics from './haptics';
import { Icon, type IconName } from './icons';
import { Text } from './Text';
import { useTheme } from './theme';
import { fontScaleCaps, radii, spacing } from './tokens';
import { Touchable } from './Touchable';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  /** A small illustration (e.g. `<LightLevel level="low" />`) — renders a taller tile chip. */
  illustration?: ReactNode;
  /** Secondary line under the label (tile chips only). */
  description?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Internal: role inside a ChipGroup. */
  role?: 'button' | 'radio' | 'checkbox';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Chip({
  label,
  selected: selectedProp,
  onPress,
  icon,
  illustration,
  description,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  role = 'button',
  style,
  testID,
}: ChipProps) {
  const { colors } = useTheme();
  const selected = selectedProp ?? false;
  const fg = selected ? colors.onMoss : colors.ink;
  // Web (react-native-web) ignores accessibilityState, so mirror it in ARIA.
  const aria =
    role === 'button'
      ? selectedProp === undefined
        ? {}
        : { 'aria-pressed': selected }
      : { 'aria-checked': selected };
  const tile = illustration != null;
  return (
    <Touchable
      onPress={() => {
        haptics.tick();
        onPress?.();
      }}
      disabled={disabled}
      role={role}
      accessibilityLabel={accessibilityLabel ?? (description ? `${label}, ${description}` : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        selected,
        disabled,
        ...(role !== 'button' ? { checked: selected } : null),
      }}
      {...aria}
      aria-disabled={disabled || undefined}
      focusRadius={tile ? radii.md : radii.pill}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => [
        tile ? styles.tile : styles.chip,
        {
          backgroundColor: selected ? colors.moss : pressed ? colors.paperSunken : colors.paperRaised,
          borderColor: selected ? colors.moss : colors.border,
        },
        disabled && styles.disabled,
        style,
      ]}
    >
      {tile ? (
        <>
          <View style={[styles.tileArt, { backgroundColor: selected ? colors.paperRaised : 'transparent' }]}>
            {illustration}
          </View>
          <View style={styles.tileText}>
            <View style={styles.row}>
              {selected ? <Icon name="check" size={14} color={fg} /> : null}
              <Text variant="label" style={{ color: fg }} maxFontSizeMultiplier={fontScaleCaps.dense}>
                {label}
              </Text>
            </View>
            {description ? (
              <Text
                variant="caption"
                style={{ color: selected ? colors.onMoss : colors.inkMuted }}
                maxFontSizeMultiplier={fontScaleCaps.dense}
              >
                {description}
              </Text>
            ) : null}
          </View>
        </>
      ) : (
        <View style={styles.row}>
          {selected ? (
            <Icon name="check" size={16} color={fg} />
          ) : icon ? (
            <Icon name={icon} size={16} color={colors.inkMuted} />
          ) : null}
          <Text
            variant="label"
            style={{ color: fg }}
            maxFontSizeMultiplier={fontScaleCaps.dense}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </Touchable>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  illustration?: ReactNode;
  description?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
}

interface ChipGroupBase<T extends string> {
  options: readonly ChipOption<T>[];
  /** Names the group for screen readers, e.g. "Window direction". */
  accessibilityLabel?: string;
  /** `wrap` (default) flows onto lines; `scroll` is a single horizontal row. */
  layout?: 'wrap' | 'scroll';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface SingleChipGroupProps<T extends string> extends ChipGroupBase<T> {
  mode?: 'single';
  value: T | null;
  onChange: (value: T) => void;
}

export interface MultiChipGroupProps<T extends string> extends ChipGroupBase<T> {
  mode: 'multi';
  value: readonly T[];
  onChange: (value: T[]) => void;
}

export type ChipGroupProps<T extends string> = SingleChipGroupProps<T> | MultiChipGroupProps<T>;

/** Single- (radio) or multi-select (checkbox) chips with proper a11y state. */
export function ChipGroup<T extends string>(props: ChipGroupProps<T>) {
  const { options, accessibilityLabel, layout = 'wrap', style, testID } = props;
  const isSelected = (v: T) => (props.mode === 'multi' ? props.value.includes(v) : props.value === v);
  const toggle = (v: T) => {
    if (props.mode === 'multi') {
      const next = props.value.includes(v) ? props.value.filter((x) => x !== v) : [...props.value, v];
      props.onChange(next);
    } else {
      props.onChange(v);
    }
  };
  const chips = options.map((o) => (
    <Chip
      key={o.value}
      label={o.label}
      icon={o.icon}
      illustration={o.illustration}
      description={o.description}
      accessibilityLabel={o.accessibilityLabel}
      disabled={o.disabled}
      selected={isSelected(o.value)}
      role={props.mode === 'multi' ? 'checkbox' : 'radio'}
      onPress={() => toggle(o.value)}
      testID={testID ? `${testID}-${o.value}` : `chip-${o.value}`}
    />
  ));
  const groupA11y = {
    role: props.mode === 'multi' ? ('group' as const) : ('radiogroup' as const),
    accessibilityLabel,
    testID,
  };
  if (layout === 'scroll') {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        style={style}
        {...groupA11y}
      >
        {chips}
      </ScrollView>
    );
  }
  return (
    <View style={[styles.wrap, style]} {...groupA11y}>
      {chips}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 38,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  tile: {
    minWidth: 128,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.sm,
    flexGrow: 1,
    flexBasis: 128,
  },
  tileArt: { alignSelf: 'flex-start', borderRadius: radii.sm, padding: 2 },
  tileText: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  scroll: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.lg },
  disabled: { opacity: 0.45 },
});
