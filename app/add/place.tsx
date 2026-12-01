import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';

import { AddHeader, addColumn } from '@/screens/AddHeader';
import { useAddDraft } from '@/screens/addDraft';
import { PlacementQuiz, type PlacementQuizResult } from '@/screens/PlacementQuiz';
import { addPlant, useData } from '@/state';
import {
  Button,
  Icon,
  PlantPhoto,
  Screen,
  Skeleton,
  Text,
  radii,
  spacing,
  useTheme,
  type IconName,
} from '@/ui';

const STEPS: { icon: IconName; label: string }[] = [
  { icon: 'sun', label: 'Reading the light in its spot' },
  { icon: 'pot', label: 'Sizing up the pot' },
  { icon: 'partly', label: 'Checking this week’s weather' },
];

export default function PlaceScreen() {
  const { colors } = useTheme();
  const data = useData();
  const species = useAddDraft((s) => s.species);
  const photo = useAddDraft((s) => s.photo);
  const nickname = useAddDraft((s) => s.nickname);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<PlacementQuizResult | null>(null);

  if (!species || !data) return <Redirect href="/add" />;
  const name = nickname || species.commonName;

  const create = async (result: PlacementQuizResult) => {
    setLast(result);
    setGenerating(true);
    setError(null);
    try {
      const { plant } = await addPlant({
        nickname: name,
        species,
        placement: result.placement,
        zoneId: result.zoneId,
        newZoneName: result.newZoneName,
        photoUri: photo?.uri ?? null,
      });
      router.replace({ pathname: '/add/reveal', params: { id: plant.id } });
    } catch {
      setError('We couldn’t write the plan just now. Your answers are kept — try again.');
      setGenerating(false);
    }
  };

  if (generating || error) {
    return (
      <Screen
        contentContainerStyle={addColumn}
        top={<AddHeader step={4} back={!generating} />}
        testID="add-generating"
      >
        <View style={styles.generating}>
          {photo ? <PlantPhoto uri={photo.uri} style={styles.photo} /> : null}
          <Text variant="display">{error ? 'Hmm.' : `Getting to know ${name}…`}</Text>
          <Text variant="body" tone="muted" style={styles.lede}>
            {error ?? 'Matching its needs to the light, the pot and this week’s weather where you live.'}
          </Text>
          {error ? (
            <Button label="Try again" icon="refresh" onPress={() => last && void create(last)} />
          ) : (
            <View
              style={[styles.steps, { borderColor: colors.hairline }]}
              role="progressbar"
              accessibilityLabel="Writing the care plan"
              accessibilityState={{ busy: true }}
              aria-busy
            >
              {STEPS.map((st) => (
                <View key={st.label} style={styles.step}>
                  <Icon name={st.icon} size={18} color={colors.mossInk} />
                  <Text variant="bodySmall" tone="muted" style={styles.stepLabel}>
                    {st.label}
                  </Text>
                  <Skeleton width={56} height={6} radius={3} />
                </View>
              ))}
            </View>
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={addColumn} top={<AddHeader step={4} />} testID="add-place-screen">
      <View style={styles.quiz}>
        <PlacementQuiz
          zones={data.zones}
          plantName={name}
          submitLabel="Write the care plan"
          onSubmit={(r) => void create(r)}
          onCancel={() => router.back()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  quiz: { marginTop: spacing.lg },
  generating: { gap: spacing.lg, marginTop: spacing.xxl },
  photo: { width: 120, height: 150, borderRadius: radii.lg, marginBottom: spacing.md },
  lede: { maxWidth: 440 },
  steps: {
    marginTop: spacing.sm,
    maxWidth: 440,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepLabel: { flex: 1 },
});
