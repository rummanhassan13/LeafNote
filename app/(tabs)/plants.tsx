import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';

import { DEMO_LOCATION } from '@/data/seed';
import { statusLine } from '@/screens/format';
import { RAIL_WIDTH, useTabLayout } from '@/screens/TabBar';
import type { Plant } from '@/core';
import { useAppStore, useDashboard, useData, usePlantsByZone } from '@/state';
import {
  Button,
  Divider,
  EmptyState,
  Icon,
  PlantCard,
  PlantPhoto,
  Screen,
  SectionHeader,
  Text,
  Touchable,
  radii,
  spacing,
  useTheme,
} from '@/ui';

const GRID_MAX_WIDTH = 1120;
/** From this content width each spot gets a left label column (editorial index layout). */
const SIDE_LABEL_MIN = 860;
const SIDE_LABEL_WIDTH = 196;
const MIN_CARD = 220;

function columnsFor(gridWidth: number): number {
  return Math.max(2, Math.min(4, Math.floor((gridWidth + spacing.md) / (MIN_CARD + spacing.md))));
}

function openPlant(id: string) {
  router.push({ pathname: '/plant/[id]', params: { id } });
}

/** Quiet, collapsed list of archived plants — the way back to Restore once the Undo receipt is gone. */
function ArchivedSection({ plants }: { plants: Plant[] }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.archived, { borderTopColor: colors.hairline }]} testID="archived-section">
      <Touchable
        role="button"
        accessibilityLabel={`Archived plants, ${plants.length}`}
        accessibilityHint={open ? 'Hides archived plants' : 'Shows archived plants'}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        focusRadius={radii.sm}
        style={({ pressed }) => [styles.archivedHead, pressed && { backgroundColor: colors.paperSunken }]}
        testID="archived-toggle"
      >
        <Text variant="overline" tone="muted" style={styles.flex}>
          {`Archived · ${plants.length}`}
        </Text>
        <Icon
          name="chevron-down"
          size={18}
          color={colors.inkMuted}
          style={open ? styles.flipped : undefined}
        />
      </Touchable>
      {open ? (
        <View>
          {plants.map((p, i) => (
            <View key={p.id}>
              {i > 0 ? <Divider /> : null}
              <Touchable
                role="link"
                accessibilityLabel={`${p.nickname}, archived. Open to restore`}
                onPress={() => openPlant(p.id)}
                focusRadius={radii.sm}
                style={({ pressed }) => [
                  styles.archivedRow,
                  pressed && { backgroundColor: colors.paperSunken },
                ]}
                testID={`archived-plant-${p.id}`}
              >
                <PlantPhoto uri={p.photoUris[0]} style={styles.archivedThumb} />
                <View style={styles.flex}>
                  <Text variant="label">{p.nickname}</Text>
                  <Text variant="caption" tone="muted">
                    {p.species.commonName !== p.nickname
                      ? p.species.commonName
                      : 'No reminders while archived'}
                  </Text>
                </View>
                <Icon name="chevron-right" size={18} color={colors.inkSubtle} />
              </Touchable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export default function PlantsScreen() {
  const groups = usePlantsByZone();
  const dashboard = useDashboard();
  const archived = (useData()?.plants ?? []).filter((p) => p.status === 'archived');
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const layout = useTabLayout();
  const content = Math.min(
    width - (layout.rail ? RAIL_WIDTH : 0) - (layout.gutter ?? spacing.gutter) * 2,
    GRID_MAX_WIDTH,
  );
  const sideLabel = content >= SIDE_LABEL_MIN;
  const cols = columnsFor(sideLabel ? content - SIDE_LABEL_WIDTH - spacing.xxl : content);
  const total = groups.reduce((n, g) => n + g.plants.length, 0);

  const addButton = (
    <Button
      label="Add plant"
      icon="plus"
      size="sm"
      variant="secondary"
      onPress={() => router.push('/add')}
      testID="add-plant-button"
    />
  );

  return (
    <Screen
      edges={['top']}
      eyebrow={
        total
          ? `${total} plant${total === 1 ? '' : 's'} · ${groups.length} spot${groups.length === 1 ? '' : 's'}`
          : 'Your collection'
      }
      title="Plants"
      titleSize="display"
      right={addButton}
      contentContainerStyle={styles.wide}
      align={layout.align}
      gutter={layout.gutter}
      testID="plants-screen"
    >
      {total === 0 ? (
        <EmptyState
          illustration="plants"
          title="No plants yet."
          body="Snap a photo and we’ll identify it, ask where it lives, and write a care plan for that exact spot."
          action={{ label: 'Add your first plant', icon: 'plus', onPress: () => router.push('/add') }}
          secondaryAction={{
            label: 'Explore with demo plants',
            onPress: () => void useAppStore.getState().loadDemo(DEMO_LOCATION),
          }}
        />
      ) : (
        groups.map(({ zone, plants }) => (
          <View
            key={zone.id}
            style={[styles.group, sideLabel && [styles.groupSide, { borderTopColor: colors.hairline }]]}
            testID={`zone-${zone.id}`}
          >
            {sideLabel ? (
              <View style={styles.side}>
                <Text variant="heading" role="heading">
                  {zone.name}
                </Text>
                <Text variant="caption" tone="subtle">
                  {`${plants.length} plant${plants.length === 1 ? '' : 's'}`}
                </Text>
              </View>
            ) : (
              <SectionHeader title={zone.name} meta={String(plants.length)} />
            )}
            <View style={styles.grid}>
              {chunk(plants, cols).map((row, r) => (
                <View key={r} style={styles.row}>
                  {row.map((p) => (
                    <PlantCard
                      key={p.id}
                      nickname={p.nickname}
                      species={p.species.commonName !== p.nickname ? p.species.commonName : undefined}
                      photoUri={p.photoUris[0]}
                      mood={dashboard?.moods[p.id] ?? 'thriving'}
                      status={statusLine(dashboard?.schedules[p.id])}
                      onPress={() => openPlant(p.id)}
                      style={styles.cell}
                      testID={`plant-card-${p.id}`}
                    />
                  ))}
                  {Array.from({ length: cols - row.length }, (_, i) => (
                    <View key={`pad-${i}`} style={styles.cell} />
                  ))}
                </View>
              ))}
            </View>
          </View>
        ))
      )}
      {archived.length ? <ArchivedSection plants={archived} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wide: { maxWidth: GRID_MAX_WIDTH },
  group: { gap: spacing.md, marginBottom: spacing.xxl },
  groupSide: {
    flexDirection: 'row',
    gap: spacing.xxl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.lg,
  },
  side: { width: SIDE_LABEL_WIDTH, gap: spacing.xxs },
  grid: { flex: 1, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 },
  flex: { flex: 1, gap: 2 },
  flipped: { transform: [{ rotate: '180deg' }] },
  archived: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, marginTop: spacing.sm },
  archivedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  archivedThumb: { width: 40, height: 48, borderRadius: radii.sm, opacity: 0.75 },
});
