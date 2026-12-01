/**
 * Pieces of the Today screen: brief header, weather block, quiet lists and the
 * web notification inbox.
 */
import { Linking, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Brief, InboxItem, Plant, PlantSchedule, TemperatureUnit } from '@/core';
import type { WeatherState } from '@/state';
import {
  Divider,
  Icon,
  PlantPhoto,
  Sheet,
  Skeleton,
  Tag,
  Text,
  Touchable,
  WeatherStrip,
  radii,
  spacing,
  useTheme,
} from '@/ui';
import { forecastStrip } from '@/weather';

import { agoLabel, relativeDayCap } from './format';

export function BriefBlock({
  brief,
  greetingLine,
}: {
  brief: (Brief & { pending: boolean }) | null;
  greetingLine: string;
}) {
  const { colors } = useTheme();
  if (!brief) {
    return (
      <View style={styles.brief}>
        <Skeleton height={44} width="80%" />
        <Skeleton height={16} />
        <Skeleton height={16} width="60%" />
      </View>
    );
  }
  const ai = brief.generatedBy === 'ai' && !brief.pending;
  return (
    <View style={styles.brief}>
      <Text variant="subheading" tone="muted">
        {greetingLine}
      </Text>
      <Text variant="display" testID="brief-headline" style={styles.headline}>
        {brief.headline}
      </Text>
      {brief.sentences.length ? (
        <Text variant="body" tone="muted" style={styles.sentences} testID="brief-body">
          {brief.sentences.join(' ')}
        </Text>
      ) : null}
      <View style={styles.source}>
        <Icon name={ai ? 'assistant' : 'leaf'} size={14} color={colors.inkSubtle} />
        <Text variant="caption" tone="subtle" testID="brief-source">
          {ai
            ? 'Written by AI from your care notes and the forecast'
            : 'From your care notes and the forecast'}
        </Text>
      </View>
    </View>
  );
}

export function WeatherBlock({
  weather,
  units,
  locationLabel,
  loading,
}: {
  weather: WeatherState | null;
  units: TemperatureUnit;
  locationLabel: string | null;
  loading: boolean;
}) {
  const { colors } = useTheme();
  if (!locationLabel) return null;
  return (
    <View style={styles.weather} testID="weather-block">
      <View style={styles.weatherHead}>
        <View style={styles.row}>
          <Icon name="location" size={14} color={colors.inkMuted} />
          <Text variant="label" tone="muted">
            {locationLabel}
          </Text>
        </View>
        {weather?.stale ? (
          <Tag label="Showing last forecast" icon="info" testID="weather-stale" />
        ) : weather?.snapshot.scenario && weather.snapshot.scenario !== 'live' ? (
          <Tag label={`Scenario · ${weather.snapshot.scenario.replace('_', ' ')}`} icon="settings" />
        ) : null}
      </View>
      {weather ? (
        <WeatherStrip days={forecastStrip(weather.snapshot, 3)} units={units} testID="weather-strip" />
      ) : loading ? (
        <Skeleton height={112} radius={radii.lg} />
      ) : null}
      {weather ? <WeatherCredit style={styles.creditRight} /> : null}
    </View>
  );
}

const OPEN_METEO_URL = 'https://open-meteo.com';

/** Open-Meteo's CC BY 4.0 attribution: a quiet caption that opens open-meteo.com. */
export function WeatherCredit({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <Touchable
      role="link"
      accessibilityLabel="Weather data by Open-Meteo.com, CC BY 4.0. Opens open-meteo.com"
      onPress={() => void Linking.openURL(OPEN_METEO_URL).catch(() => undefined)}
      focusRadius={radii.xs}
      hitSlop={8}
      style={[styles.credit, style]}
    >
      <Text variant="caption" tone="subtle" style={styles.creditText}>
        Weather data by Open-Meteo.com (CC BY 4.0)
      </Text>
    </Touchable>
  );
}

export function SkipRow({ plant, reason, onPress }: { plant: Plant; reason: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Touchable
      role="link"
      accessibilityLabel={`${plant.nickname}, skipping today. ${reason}`}
      onPress={onPress}
      style={({ pressed }) => [styles.compact, pressed && { backgroundColor: colors.paperSunken }]}
      testID={`skip-row-${plant.id}`}
    >
      <PlantPhoto uri={plant.photoUris[0]} style={styles.smallThumb} />
      <View style={styles.flex}>
        <Text variant="label">{plant.nickname}</Text>
        <Text variant="bodySmall" tone="muted">
          {reason}
        </Text>
      </View>
      <Icon name="rain" size={18} color={colors.waterInk} />
    </Touchable>
  );
}

export function UpcomingRow({
  plant,
  schedule,
  date,
  today,
  zone,
  onPress,
}: {
  plant: Plant;
  schedule: PlantSchedule;
  date: string;
  today: string;
  zone?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const day = relativeDayCap(date, today);
  const what = schedule.reminderType === 'check' ? 'Soil check' : 'Water';
  return (
    <Touchable
      role="link"
      accessibilityLabel={`${plant.nickname}: ${what} ${day}`}
      onPress={onPress}
      style={({ pressed }) => [styles.upcoming, pressed && { backgroundColor: colors.paperSunken }]}
      testID={`upcoming-${plant.id}`}
    >
      <Text variant="subheading" style={styles.day}>
        {day}
      </Text>
      <View style={styles.flex}>
        <Text variant="label">{plant.nickname}</Text>
        <Text variant="caption" tone="muted">
          {[what, zone].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Icon name={schedule.reminderType === 'check' ? 'soil' : 'drop'} size={16} color={colors.inkSubtle} />
    </Touchable>
  );
}

export function InboxSheet({
  visible,
  onClose,
  items,
  today,
  timezone,
}: {
  visible: boolean;
  onClose: () => void;
  items: InboxItem[];
  today: string;
  timezone: string;
}) {
  const { colors } = useTheme();
  const sorted = [...items].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30);
  return (
    <Sheet visible={visible} onClose={onClose} title="Notifications" subtitle="Briefs, reminders and alerts">
      <ScrollView style={styles.inbox} contentContainerStyle={styles.inboxContent}>
        {sorted.length === 0 ? (
          <Text variant="body" tone="muted">
            Nothing yet. Your morning brief will land here.
          </Text>
        ) : (
          sorted.map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <Divider spacing={spacing.md} /> : null}
              <View style={styles.inboxRow}>
                <View
                  style={[styles.unreadDot, { backgroundColor: item.readAt ? 'transparent' : colors.clay }]}
                />
                <View style={styles.flex}>
                  <Text variant="caption" tone="subtle">
                    {`${item.kind === 'brief' ? 'Brief' : item.kind === 'alert' ? 'Alert' : 'Reminder'} · ${agoLabel(item.at, today, timezone)}${item.readAt ? '' : ' · New'}`}
                  </Text>
                  <Text variant="label">{item.title}</Text>
                  <Text variant="bodySmall" tone="muted">
                    {item.body}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  brief: { gap: spacing.md, marginBottom: spacing.xxl },
  headline: { marginTop: -spacing.xs },
  sentences: { maxWidth: 560 },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, marginTop: spacing.xs },
  weather: { gap: spacing.md, marginBottom: spacing.xxl },
  credit: { alignSelf: 'flex-start', paddingVertical: 2 },
  creditRight: { alignSelf: 'flex-end', marginTop: -spacing.xs },
  creditText: { textDecorationLine: 'underline' },
  weatherHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    minHeight: 56,
  },
  smallThumb: { width: 44, height: 52, borderRadius: radii.sm },
  upcoming: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 52,
    borderRadius: radii.sm,
  },
  day: { width: 96 },
  flex: { flex: 1, gap: 2 },
  inbox: { flexGrow: 0 },
  inboxContent: { paddingBottom: spacing.lg },
  inboxRow: { flexDirection: 'row', gap: spacing.sm },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
