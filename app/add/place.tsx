import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';

import { AddHeader } from '@/screens/AddHeader';
import { useAddDraft } from '@/screens/addDraft';
import { PlacementQuiz, type PlacementQuizResult } from '@/screens/PlacementQuiz';
import { addPlant, useData } from '@/state';
import { Button, PlantPhoto, Screen, Text, radii, spacing, useTheme } from '@/ui';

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
      <Screen top={<AddHeader step={4} back={!generating} />} testID="add-generating">
        <View style={styles.generating}>
          {photo ? <PlantPhoto uri={photo.uri} style={styles.photo} /> : null}
          <Text variant="display">{error ? 'Hmm.' : `Getting to know ${name}…`}</Text>
          <Text variant="body" tone="muted" style={styles.lede}>
            {error ?? 'Matching its needs to the light, the pot and this week’s weather where you live.'}
          </Text>
          {error ? (
            <Button label="Try again" icon="refresh" onPress={() => last && void create(last)} />
          ) : (
            <ActivityIndicator color={colors.moss} style={styles.spinner} />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen top={<AddHeader step={4} />} testID="add-place-screen">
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
  spinner: { alignSelf: 'flex-start', marginTop: spacing.md },
});
