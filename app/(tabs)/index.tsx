import { useState } from 'react';
import { Platform, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';

import { addDaysToDate, type Id } from '@/core';
import { DEMO_LOCATION } from '@/data/seed';
import { DueItem } from '@/screens/DueItem';
import { dueStatusLabel, greeting, localHour, longDate, nextDate, reasonFor } from '@/screens/format';
import { useQuickCare } from '@/screens/QuickCare';
import { RAIL_WIDTH, useTabLayout } from '@/screens/TabBar';
import { BriefBlock, InboxSheet, SkipRow, UpcomingRow, WeatherBlock } from '@/screens/TodayParts';
import { useAppStore, useBrief, useDashboard, useData, useWeather } from '@/state';
import {
  AlertCard,
  AllDone,
  Divider,
  EmptyState,
  IconButton,
  Screen,
  SectionHeader,
  Text,
  spacing,
  useTheme,
} from '@/ui';

/** Content width from which Today splits into plants + weather columns. */
const WIDE_MIN = 900;

function openPlant(id: Id) {
  router.push({ pathname: '/plant/[id]', params: { id } });
}

export default function TodayScreen() {
  const { colors } = useTheme();
  const data = useData();
  const dashboard = useDashboard();
  const brief = useBrief();
  const weather = useWeather();
  const weatherLoading = useAppStore((s) => s.weatherLoading);
  const clock = useAppStore((s) => s.clock);
  const care = useQuickCare();
  const [refreshing, setRefreshing] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const { width } = useWindowDimensions();
  const layout = useTabLayout();
  // Two columns (plants left, weather right) once the content area is roomy enough.
  const twoCol = layout.rail && width - RAIL_WIDTH - (layout.gutter ?? spacing.gutter) * 2 >= WIDE_MIN;

  if (!data || !dashboard) return <Screen edges={['top']} testID="today-screen" />;

  const settings = data.settings;
  const tz = settings.location?.timezone ?? 'UTC';
  const today = dashboard.today;
  const plantsById = new Map(data.plants.map((p) => [p.id, p] as const));
  const zonesById = new Map(data.zones.map((z) => [z.id, z] as const));
  const active = data.plants.filter((p) => p.status === 'active');
  const items = dashboard.briefInput.items;
  const unread = data.inbox.filter((i) => !i.readAt);
  const tomorrow = addDaysToDate(today, 1);
  const alerts = dashboard.activeAlerts.filter((a) => a.validFor >= today && a.validFor <= tomorrow);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await useAppStore.getState().refreshWeather({ force: true });
    } finally {
      setRefreshing(false);
    }
  };

  const openInbox = () => {
    setInboxOpen(true);
    if (unread.length) void useAppStore.getState().markInboxRead(unread.map((i) => i.id));
  };

  const showBell = Platform.OS === 'web' || data.inbox.length > 0;
  const bell = showBell ? (
    <View>
      <IconButton
        icon="bell"
        accessibilityLabel={unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'}
        onPress={openInbox}
        testID="inbox-button"
      />
      {unread.length ? <View style={[styles.dot, { backgroundColor: colors.clay }]} /> : null}
    </View>
  ) : null;

  const header = (
    <View style={styles.eyebrowRow}>
      <Text variant="overline" tone="moss">
        {longDate(today)}
      </Text>
      {bell}
    </View>
  );

  if (active.length === 0) {
    return (
      <Screen edges={['top']} align={layout.align} gutter={layout.gutter} testID="today-screen" top={header}>
        <EmptyState
          illustration="plants"
          title="Your windowsill is waiting."
          body="Add a plant and Leafnote will work out when it needs water, in its spot, in your weather."
          action={{ label: 'Add your first plant', icon: 'plus', onPress: () => router.push('/add') }}
          secondaryAction={{
            label: loadingDemo ? 'Planting…' : 'Explore with demo plants',
            onPress: () => {
              setLoadingDemo(true);
              void useAppStore
                .getState()
                .loadDemo(DEMO_LOCATION)
                .finally(() => setLoadingDemo(false));
            },
          }}
          testID="today-empty"
        />
        <InboxSheet
          visible={inboxOpen}
          onClose={() => setInboxOpen(false)}
          items={data.inbox}
          today={today}
          timezone={tz}
        />
      </Screen>
    );
  }

  const greetingLine = `${greeting(localHour(new Date(clock), tz))}.`;

  const aside = (
    <>
      <WeatherBlock
        weather={weather}
        units={settings.units}
        locationLabel={settings.location?.label ?? null}
        loading={weatherLoading}
      />

      {alerts.length ? (
        <View style={styles.section}>
          <SectionHeader title="Weather watch" meta={String(alerts.length)} />
          {alerts.map((a) => (
            <AlertCard
              key={a.id}
              alert={{
                ...a,
                plantNames: a.plantIds
                  .map((id) => plantsById.get(id)?.nickname)
                  .filter((n): n is string => !!n),
              }}
              units={settings.units}
              onDismiss={() => void useAppStore.getState().dismissAlert(a.id)}
              testID={`alert-card-${a.type}`}
            />
          ))}
        </View>
      ) : null}
    </>
  );

  const main = (
    <>
      <View style={styles.section}>
        <SectionHeader
          title="Needs you today"
          meta={dashboard.due.length ? String(dashboard.due.length) : undefined}
        />
        {dashboard.due.length ? (
          dashboard.due.map((id) => {
            const plant = plantsById.get(id);
            const schedule = dashboard.schedules[id];
            if (!plant || !schedule) return null;
            return (
              <DueItem
                key={id}
                plantId={id}
                nickname={plant.nickname}
                photoUri={plant.photoUris[0]}
                reason={reasonFor(id, items, schedule)}
                reminderType={schedule.reminderType}
                zone={zonesById.get(plant.zoneId)?.name}
                mood={dashboard.moods[id]}
                statusLabel={dueStatusLabel(schedule)}
                onWatered={() => void care.watered(id)}
                onCheckSoil={() => care.checkSoil(id)}
                onSnooze={() => void care.snooze(id)}
                onPressPlant={() => openPlant(id)}
              />
            );
          })
        ) : (
          <View style={[styles.allDone, { borderColor: colors.hairline }]} testID="all-done">
            <AllDone width={96} />
            <View style={styles.allDoneText}>
              <Text variant="label">All watered.</Text>
              <Text variant="bodySmall" tone="muted">
                Everyone’s comfortable. We’ll tell you when someone’s thirsty.
              </Text>
            </View>
          </View>
        )}
      </View>

      {dashboard.skipped.length ? (
        <View style={styles.section}>
          <SectionHeader title="Skipping today" meta={String(dashboard.skipped.length)} />
          <View>
            {dashboard.skipped.map((id, i) => {
              const plant = plantsById.get(id);
              if (!plant) return null;
              return (
                <View key={id}>
                  {i > 0 ? <Divider /> : null}
                  <SkipRow
                    plant={plant}
                    reason={reasonFor(id, items, dashboard.schedules[id])}
                    onPress={() => openPlant(id)}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {dashboard.upcoming.length ? (
        <View style={styles.section}>
          <SectionHeader title="Coming up" meta="Next 7 days" />
          <View>
            {dashboard.upcoming.map(({ plantId }, i) => {
              const plant = plantsById.get(plantId);
              const schedule = dashboard.schedules[plantId];
              if (!plant || !schedule) return null;
              return (
                <View key={plantId}>
                  {i > 0 ? <Divider /> : null}
                  <UpcomingRow
                    plant={plant}
                    schedule={schedule}
                    date={nextDate(schedule, tz)}
                    today={today}
                    zone={zonesById.get(plant.zoneId)?.name}
                    onPress={() => openPlant(plantId)}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </>
  );

  return (
    <Screen
      edges={['top']}
      testID="today-screen"
      top={header}
      align={layout.align}
      gutter={layout.gutter}
      contentContainerStyle={twoCol ? styles.wide : undefined}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.moss} />
      }
    >
      <BriefBlock brief={brief} greetingLine={greetingLine} />

      {twoCol ? (
        <View style={styles.columns}>
          <View style={styles.main}>{main}</View>
          <View style={styles.aside}>{aside}</View>
        </View>
      ) : (
        <>
          {aside}
          {main}
        </>
      )}

      {care.sheet}
      <InboxSheet
        visible={inboxOpen}
        onClose={() => setInboxOpen(false)}
        items={data.inbox}
        today={today}
        timezone={tz}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: -spacing.sm,
  },
  dot: { position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4 },
  section: { gap: spacing.md, marginBottom: spacing.xxl },
  wide: { maxWidth: 1040 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xxxl },
  main: { flex: 1, minWidth: 0 },
  aside: { width: 340 },
  allDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  allDoneText: { flex: 1, gap: 2 },
});
