import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { localDate, relativeDay } from '@/core';
import { AddHeader, addColumn } from '@/screens/AddHeader';
import { useCloseAddFlow } from '@/screens/addDraft';
import { capitalise } from '@/screens/format';
import { Tips } from '@/screens/PlantParts';
import { useAppStore, useDashboard, useData, usePlant } from '@/state';
import {
  Button,
  Divider,
  EmptyState,
  Icon,
  LightLevel,
  PlantPhoto,
  Screen,
  SectionHeader,
  Stat,
  Text,
  toDisplayTemp,
  lightLevelLabels,
  radii,
  spacing,
  useMotionEnabled,
  useReceipts,
  useTheme,
} from '@/ui';

export default function RevealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const view = usePlant(id);
  const data = useData();
  const dashboard = useDashboard();
  const { colors } = useTheme();
  const motion = useMotionEnabled();
  const receipts = useReceipts();
  const close = useCloseAddFlow();

  if (!view || !data || !dashboard) {
    return (
      <Screen contentContainerStyle={addColumn} top={<AddHeader step={5} back={false} />}>
        <EmptyState title="That plant isn’t here any more." action={{ label: 'Close', onPress: close }} />
      </Screen>
    );
  }

  const { plant, zone, profile } = view;
  const schedule = dashboard.schedules[plant.id];
  const tz = data.settings.location?.timezone ?? 'UTC';
  const units = data.settings.units;
  const first = schedule ? relativeDay(localDate(new Date(schedule.nextWaterAt), tz), dashboard.today) : null;

  const done = () => {
    const log = data.actionLog.find((l) => !l.undoneAt && l.label.startsWith(`Added ${plant.nickname}`));
    close();
    if (log) {
      receipts.push({
        label: log.label,
        icon: 'leaf',
        onUndo: () => void useAppStore.getState().undo(log.id),
      });
    }
  };

  const openPlant = () => {
    close();
    router.push({ pathname: '/plant/[id]', params: { id: plant.id } });
  };

  const enter = (delay: number) => (motion ? FadeInDown.delay(delay).duration(420) : undefined);

  return (
    <Screen
      contentContainerStyle={addColumn}
      top={<AddHeader step={5} back={false} />}
      testID="add-reveal-screen"
    >
      <Animated.View entering={enter(0)} style={styles.hero}>
        <PlantPhoto
          uri={plant.photoUris[0]}
          style={styles.photo}
          accessibilityLabel={`Photo of ${plant.nickname}`}
        />
        <View style={styles.heroText}>
          <Text variant="overline" tone="moss">
            {zone?.name ?? 'New plant'}
          </Text>
          <Text variant="display" testID="reveal-title">{`Meet ${plant.nickname}.`}</Text>
          <Text variant="subheading" tone="muted">
            {[plant.species.commonName, plant.species.scientificName].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Animated.View>

      {profile ? (
        <Animated.View entering={enter(140)} style={styles.section}>
          <Text variant="body" style={styles.summary}>
            {profile.summary}
          </Text>
          <View style={[styles.stats, { borderColor: colors.hairline }]}>
            {schedule ? (
              <Stat value={schedule.intervalDays} unit="d" label="Between drinks" tone="moss" />
            ) : null}
            <Stat
              value={`${toDisplayTemp(profile.idealTempC.min, units)}–${toDisplayTemp(profile.idealTempC.max, units)}`}
              unit={`°${units}`}
              label="Comfortable"
            />
            <View
              style={styles.light}
              accessible
              accessibilityLabel={`Light: ${lightLevelLabels[profile.lightNeed]}`}
            >
              <LightLevel level={profile.lightNeed} width={40} />
              <Text variant="caption" tone="muted">
                {lightLevelLabels[profile.lightNeed]}
              </Text>
            </View>
          </View>
          <View style={styles.pets}>
            <Icon
              name={profile.toxicToPets ? 'alert' : 'check'}
              size={16}
              color={profile.toxicToPets ? colors.clayInk : colors.mossInk}
            />
            <Text variant="bodySmall" tone={profile.toxicToPets ? 'clay' : 'moss'}>
              {profile.toxicToPets ? 'Toxic to cats and dogs' : 'Safe around pets'}
            </Text>
          </View>
        </Animated.View>
      ) : null}

      {schedule ? (
        <Animated.View entering={enter(260)} style={styles.section}>
          <SectionHeader title="First drink" />
          <Text variant="title">{capitalise(first ?? '')}</Text>
          <View style={styles.why}>
            {schedule.explanation.map((r, i) => (
              <View key={`${r.code}-${i}`} style={styles.whyRow}>
                <Text
                  variant="caption"
                  tone={r.effect === 'sooner' ? 'clay' : r.effect === 'later' ? 'water' : 'subtle'}
                  style={styles.effect}
                >
                  {r.effect === 'sooner' ? 'Sooner' : r.effect === 'later' ? 'Later' : 'Why'}
                </Text>
                <Text variant="bodySmall" tone="muted" style={styles.flex}>
                  {capitalise(r.text)}
                </Text>
              </View>
            ))}
          </View>
        </Animated.View>
      ) : null}

      {profile?.placementTips.length ? (
        <Animated.View entering={enter(380)} style={styles.section}>
          <SectionHeader title="In its spot" />
          <Tips tips={profile.placementTips.slice(0, 4)} />
        </Animated.View>
      ) : null}

      <Divider spacing={spacing.lg} />
      <View style={styles.actions}>
        <Button label="Done" icon="check" size="lg" onPress={done} testID="reveal-done" />
        <Button
          label={`Open ${plant.nickname}’s page`}
          variant="ghost"
          onPress={openPlant}
          testID="reveal-open"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.xl, marginTop: spacing.md, marginBottom: spacing.xl },
  photo: { width: '100%', aspectRatio: 4 / 5, maxHeight: 420, borderRadius: radii.xl },
  heroText: { gap: spacing.sm },
  section: { gap: spacing.md, marginBottom: spacing.xxl },
  summary: { fontSize: 18, lineHeight: 28 },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xl,
    alignItems: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.lg,
  },
  light: { gap: spacing.xs },
  pets: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  why: { gap: spacing.sm },
  whyRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'baseline' },
  effect: { width: 56, textTransform: 'uppercase', letterSpacing: 0.8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  flex: { flex: 1 },
});
