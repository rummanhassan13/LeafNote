import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';

import { DEMO_LOCATION } from '@/data/seed';
import { statusLine } from '@/screens/format';
import { useAppStore, useDashboard, usePlantsByZone } from '@/state';
import { Button, EmptyState, PlantCard, Screen, SectionHeader, spacing } from '@/ui';

const GRID_MAX_WIDTH = 1120;

function columnsFor(width: number): number {
  if (width >= 1000) return 4;
  if (width >= 680) return 3;
  return 2;
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export default function PlantsScreen() {
  const groups = usePlantsByZone();
  const dashboard = useDashboard();
  const { width } = useWindowDimensions();
  const cols = columnsFor(Math.min(width, GRID_MAX_WIDTH));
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
          <View key={zone.id} style={styles.group} testID={`zone-${zone.id}`}>
            <SectionHeader title={zone.name} meta={String(plants.length)} />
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
                    onPress={() => router.push({ pathname: '/plant/[id]', params: { id: p.id } })}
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
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wide: { maxWidth: GRID_MAX_WIDTH },
  group: { gap: spacing.md, marginBottom: spacing.xxl },
  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 },
});
