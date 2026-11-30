import { Fragment } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { TemperatureUnit } from '@/core/types';

import { Divider } from './Divider';
import { Icon, type WeatherIconName } from './icons';
import { Text } from './Text';
import { useTheme } from './theme';
import { fontFamilies, radii, spacing } from './tokens';

export interface WeatherStripDay {
  /** ISO date, used as key. */
  date: string;
  /** "Today", "Thu"… */
  label: string;
  maxC: number;
  minC: number;
  /** 0..100 */
  precipProbPct: number;
  icon: WeatherIconName;
}

export interface WeatherStripProps {
  days: readonly WeatherStripDay[];
  units: TemperatureUnit;
  /** Days shown (default 3). */
  count?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const weatherIconLabels: Record<WeatherIconName, string> = {
  sun: 'Sunny',
  partly: 'Partly cloudy',
  cloud: 'Cloudy',
  fog: 'Fog',
  drizzle: 'Drizzle',
  rain: 'Rain',
  storm: 'Thunderstorms',
  snow: 'Snow',
};

/** Temperatures are stored in °C; convert only for display. */
export function toDisplayTemp(celsius: number, units: TemperatureUnit): number {
  return Math.round(units === 'F' ? (celsius * 9) / 5 + 32 : celsius);
}

export function formatTemp(celsius: number, units: TemperatureUnit, withUnit = true): string {
  return `${toDisplayTemp(celsius, units)}°${withUnit ? units : ''}`;
}

const tabular = { fontVariant: ['tabular-nums' as const] };

/** Compact 3-day forecast: icon, high/low and chance of rain, in tabular figures. */
export function WeatherStrip({ days, units, count = 3, style, testID }: WeatherStripProps) {
  const { colors } = useTheme();
  const shown = days.slice(0, count);
  return (
    <View
      style={[styles.strip, { borderColor: colors.hairline, backgroundColor: colors.paperRaised }, style]}
      testID={testID}
    >
      {shown.map((d, i) => (
        <Fragment key={d.date}>
          {i > 0 ? <Divider vertical /> : null}
          <View
            style={styles.day}
            accessible
            accessibilityLabel={`${d.label}: ${weatherIconLabels[d.icon]}, high ${formatTemp(d.maxC, units)}, low ${formatTemp(
              d.minC,
              units,
            )}, ${Math.round(d.precipProbPct)}% chance of rain`}
          >
            <Text variant="caption" tone="muted" style={styles.dayLabel}>
              {d.label}
            </Text>
            <Icon name={d.icon} size={28} color={d.icon === 'sun' ? colors.clay : colors.ink} />
            <View style={styles.temps}>
              <Text variant="heading" style={[styles.max, tabular]}>
                {toDisplayTemp(d.maxC, units)}
              </Text>
              <Text variant="caption" tone="muted" style={styles.unit}>
                °{units}
              </Text>
              <Text variant="bodySmall" tone="muted" style={[styles.min, tabular]}>
                {toDisplayTemp(d.minC, units)}°
              </Text>
            </View>
            <View style={styles.precip}>
              <Icon name="drop" size={13} color={colors.waterInk} />
              <Text variant="caption" tone="water" style={tabular}>
                {Math.round(d.precipProbPct)}%
              </Text>
            </View>
          </View>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
  },
  day: { flex: 1, paddingHorizontal: spacing.md, gap: spacing.xs + 2 },
  dayLabel: { fontFamily: fontFamilies.sansMedium },
  temps: { flexDirection: 'row', alignItems: 'flex-start' },
  max: { fontFamily: fontFamilies.sansSemibold },
  unit: { marginTop: 2, marginRight: spacing.sm },
  min: { alignSelf: 'flex-end', marginBottom: 2 },
  precip: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
