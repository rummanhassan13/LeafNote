import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { AlertSeverity, AlertType, TemperatureUnit } from '@/core/types';

import { IconButton } from './IconButton';
import { Icon, type IconName } from './icons';
import { Text, type TextTone } from './Text';
import { useTheme } from './theme';
import { radii, spacing, type ColorTokens } from './tokens';
import { toDisplayTemp } from './WeatherStrip';

export interface AlertCardData {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  advice: readonly string[];
  metric: { label: string; value: number; unit: string };
  /** Nicknames of affected plants. */
  plantNames?: readonly string[];
}

export interface AlertCardProps {
  alert: AlertCardData;
  onDismiss?: () => void;
  /** Converts °C metrics for display. */
  units?: TemperatureUnit;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const alertTypeIcon: Record<AlertType, IconName> = {
  heatwave: 'heat',
  heavy_rain: 'rain',
  strong_wind: 'wind',
  cold_snap: 'cold',
  dry_air: 'humidity',
  high_uv: 'uv',
};

export const severityLabel: Record<AlertSeverity, string> = {
  info: 'Heads-up',
  warning: 'Warning',
  severe: 'Severe',
};

function severityStyle(
  colors: ColorTokens,
  severity: AlertSeverity,
): { accent: string; soft: string; ink: string; tone: TextTone } {
  switch (severity) {
    case 'info':
      return { accent: colors.water, soft: colors.waterSoft, ink: colors.waterInk, tone: 'water' };
    case 'warning':
      return { accent: colors.clay, soft: colors.claySoft, ink: colors.clayInk, tone: 'clay' };
    case 'severe':
      return { accent: colors.danger, soft: colors.dangerSoft, ink: colors.danger, tone: 'danger' };
  }
}

function formatMetric(metric: AlertCardData['metric'], units: TemperatureUnit): string {
  if (metric.unit === '°C') return `${toDisplayTemp(metric.value, units)}°${units}`;
  const v = Number.isInteger(metric.value) ? metric.value : metric.value.toFixed(1);
  return `${v}${metric.unit.startsWith('%') || metric.unit.startsWith('°') ? '' : ' '}${metric.unit}`;
}

/**
 * Weather alert: a tinted slip (severity tint, no side stripe), type icon,
 * severity in words, metric, advice. Never colour alone: the word is always there.
 */
export function AlertCard({ alert, onDismiss, units = 'C', style, testID }: AlertCardProps) {
  const { colors } = useTheme();
  const s = severityStyle(colors, alert.severity);
  const metric = formatMetric(alert.metric, units);
  return (
    <View style={[styles.card, { backgroundColor: s.soft }, style]} testID={testID}>
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={[styles.iconWell, { backgroundColor: colors.paperRaised, borderColor: s.accent }]}>
            <Icon name={alertTypeIcon[alert.type]} size={22} color={s.ink} />
          </View>
          <View style={styles.headText}>
            <View style={styles.severity}>
              <Icon name="alert" size={13} color={s.ink} />
              <Text variant="caption" tone={s.tone} style={styles.severityText}>
                {severityLabel[alert.severity]}
              </Text>
            </View>
            <Text variant="heading">{alert.title}</Text>
          </View>
          {onDismiss ? (
            <IconButton
              icon="close"
              iconSize={18}
              accessibilityLabel={`Dismiss alert: ${alert.title}`}
              onPress={onDismiss}
              style={styles.dismiss}
            />
          ) : null}
        </View>
        <Text variant="body" tone="muted">
          {alert.message}
        </Text>
        <View style={[styles.rule, { backgroundColor: colors.hairline }]} />
        <View style={styles.metric} accessible accessibilityLabel={`${alert.metric.label}: ${metric}`}>
          <Text variant="caption" tone="muted">
            {alert.metric.label}
          </Text>
          <Text variant="subheading" style={styles.metricValue}>
            {metric}
          </Text>
        </View>
        {alert.advice.length > 0 ? (
          <View style={styles.advice} role="list">
            {alert.advice.map((line) => (
              <View key={line} style={styles.adviceRow} role="listitem">
                <Icon name="check" size={16} color={colors.mossInk} style={styles.bullet} />
                <Text variant="bodySmall" style={styles.flex}>
                  {line}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {alert.plantNames && alert.plantNames.length > 0 ? (
          <Text variant="caption" tone="subtle">
            Affects {alert.plantNames.join(', ')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, overflow: 'hidden' },
  rule: { height: StyleSheet.hairlineWidth },
  content: { padding: spacing.lg + 2, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  iconWell: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1, gap: 2 },
  severity: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  severityText: { textTransform: 'uppercase', letterSpacing: 0.8 },
  dismiss: { marginTop: -10, marginRight: -10 },
  metric: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  metricValue: { fontStyle: 'normal' },
  advice: { gap: spacing.xs + 2 },
  adviceRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  bullet: { marginTop: 2 },
  flex: { flex: 1 },
});
