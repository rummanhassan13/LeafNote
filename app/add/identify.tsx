import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { SpeciesCandidate } from '@/ai';
import { findSpecies } from '@/ai/mock';
import { AddHeader, addColumn } from '@/screens/AddHeader';
import { speciesSuggestions, useAddDraft } from '@/screens/addDraft';
import { identifyPhoto } from '@/state';
import {
  Button,
  Chip,
  Icon,
  PlantPhoto,
  Screen,
  Text,
  TextField,
  Touchable,
  radii,
  spacing,
  useTheme,
} from '@/ui';

function confidenceLabel(c: number): string {
  if (c >= 0.6) return 'Likely';
  if (c >= 0.2) return 'Possible';
  return 'Outside chance';
}

export default function IdentifyScreen() {
  const { colors } = useTheme();
  const photo = useAddDraft((s) => s.photo);
  const [candidates, setCandidates] = useState<SpeciesCandidate[] | null>(null);
  const [loading, setLoading] = useState(photo != null);
  const [failed, setFailed] = useState(false);
  const [typing, setTyping] = useState(photo == null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    if (!photo) return;
    const controller = new AbortController();
    identifyPhoto({
      base64: photo.base64,
      mimeType: photo.mimeType,
      hint: photo.hint,
      signal: controller.signal,
    })
      .then((res) => setCandidates(res.candidates))
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setTyping(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [photo]);

  const next = (commonName: string, scientificName: string, source: 'ai' | 'user') => {
    useAddDraft.getState().set({ species: { commonName, scientificName, source }, nickname: commonName });
    router.push('/add/name');
  };

  const submitTyped = () => {
    const name = query.trim();
    if (!name) return;
    const match = findSpecies(name);
    if (match && match.key !== 'generic') next(match.commonName, match.scientificName, 'user');
    else next(name.charAt(0).toUpperCase() + name.slice(1), '', 'user');
  };

  const suggestions = speciesSuggestions(query);

  return (
    <Screen contentContainerStyle={addColumn} top={<AddHeader step={2} />} testID="add-identify-screen">
      <View style={styles.head}>
        {photo ? <PlantPhoto uri={photo.uri} style={styles.photo} accessibilityLabel="Your photo" /> : null}
        <View style={styles.headText}>
          <Text variant="display">
            {loading ? 'Taking a look…' : typing && !candidates ? 'What is it?' : 'Is it one of these?'}
          </Text>
          <Text variant="body" tone="muted">
            {loading
              ? 'Reading the leaf shape, the veins and the growth habit.'
              : failed
                ? 'We couldn’t identify it this time. Type the name instead.'
                : typing && !candidates
                  ? 'Type the name you know it by. Common or Latin both work.'
                  : 'Tap the best match. Confidence is our honest guess, not a promise.'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loading} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.moss} />
          <Text variant="bodySmall" tone="muted">
            Identifying…
          </Text>
        </View>
      ) : null}

      {candidates && !typing ? (
        <View style={styles.list} role="radiogroup" accessibilityLabel="Possible species">
          {candidates.map((c, i) => {
            const pct = Math.round(c.confidence * 100);
            const selected = picked === i;
            return (
              <Touchable
                key={`${c.scientificName}-${i}`}
                role="radio"
                accessibilityState={{ selected, checked: selected }}
                aria-checked={selected}
                accessibilityLabel={`${c.commonName}, ${c.scientificName}. ${confidenceLabel(c.confidence)}, ${pct} percent`}
                onPress={() => {
                  setPicked(i);
                  next(c.commonName, c.scientificName, 'ai');
                }}
                focusRadius={radii.lg}
                style={({ pressed }) => [
                  styles.candidate,
                  {
                    borderColor: selected ? colors.moss : colors.hairline,
                    backgroundColor: pressed || selected ? colors.mossSoft : colors.paperRaised,
                  },
                ]}
                testID={`candidate-${i}`}
              >
                <View style={styles.flex}>
                  <Text variant="caption" tone={i === 0 ? 'moss' : 'muted'} style={styles.conf}>
                    {`${confidenceLabel(c.confidence)} · ${pct}%`}
                  </Text>
                  <Text variant="heading">{c.commonName}</Text>
                  <Text variant="subheading" tone="muted">
                    {c.scientificName}
                  </Text>
                </View>
                <View style={[styles.meter, { backgroundColor: colors.paperSunken }]}>
                  <View
                    style={[
                      styles.meterFill,
                      { backgroundColor: colors.moss, height: `${Math.max(6, pct)}%` },
                    ]}
                  />
                </View>
                <Icon name="chevron-right" size={18} color={colors.inkSubtle} />
              </Touchable>
            );
          })}
          <Button
            label="None of these — type the name"
            variant="ghost"
            icon="edit"
            onPress={() => setTyping(true)}
            testID="type-name"
          />
        </View>
      ) : null}

      {typing && !loading ? (
        <View style={styles.typing}>
          <TextField
            label="Plant name"
            placeholder="e.g. Peace lily"
            value={query}
            onChangeText={setQuery}
            autoFocus
            autoCapitalize="words"
            returnKeyType="next"
            onSubmitEditing={submitTyped}
            testID="species-input"
          />
          {suggestions.length ? (
            <View style={styles.chips}>
              {suggestions.map((s) => (
                <Chip
                  key={s.scientificName}
                  label={s.commonName}
                  onPress={() => next(s.commonName, s.scientificName, 'user')}
                  accessibilityLabel={`${s.commonName}, ${s.scientificName}`}
                  testID={`species-suggestion-${s.commonName.toLowerCase().replace(/\s+/g, '-')}`}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            <Button
              label="Continue"
              icon="arrow-right"
              iconPosition="end"
              disabled={!query.trim()}
              onPress={submitTyped}
              testID="species-continue"
            />
            {candidates ? (
              <Button label="Back to suggestions" variant="ghost" onPress={() => setTyping(false)} />
            ) : null}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.xl },
  headText: { gap: spacing.sm },
  photo: { width: 120, height: 150, borderRadius: radii.lg },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  list: { gap: spacing.md },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  conf: { textTransform: 'uppercase', letterSpacing: 0.8 },
  meter: { width: 6, height: 56, borderRadius: 3, overflow: 'hidden', justifyContent: 'flex-end' },
  meterFill: { width: 6, borderRadius: 3 },
  typing: { gap: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
});
