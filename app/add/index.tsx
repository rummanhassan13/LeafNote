import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { pickPlantPhoto, PhotoPermissionError, type PhotoSource } from '@/data/photos';
import { AddHeader, addColumn } from '@/screens/AddHeader';
import { SAMPLE_PHOTOS, samplePhoto, useAddDraft, type DraftPhoto } from '@/screens/addDraft';
import { Button, Divider, PlantPhoto, Screen, Text, Touchable, radii, spacing, useTheme } from '@/ui';

export default function AddPhotoScreen() {
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<PhotoSource | null>(null);

  // A fresh start every time the flow opens.
  useEffect(() => {
    useAddDraft.getState().reset();
  }, []);

  const choosePhoto = (photo: DraftPhoto) => {
    useAddDraft.getState().set({ photo, species: null, nickname: '' });
    router.push('/add/identify');
  };

  const pick = async (source: PhotoSource) => {
    setError(null);
    setBusy(source);
    try {
      const photo = await pickPlantPhoto(source);
      if (photo) choosePhoto(photo);
    } catch (e) {
      setError(
        e instanceof PhotoPermissionError
          ? 'Camera access is off. Choose a photo from your library instead, or allow the camera in Settings.'
          : 'That photo didn’t work. Try another one.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      contentContainerStyle={addColumn}
      top={<AddHeader step={1} back={false} />}
      testID="add-photo-screen"
    >
      <View style={styles.head}>
        <Text variant="display">Who’s joining?</Text>
        <Text variant="body" tone="muted" style={styles.lede}>
          A clear photo of the leaves is enough. We’ll suggest what it is — you have the final say.
        </Text>
      </View>

      <View style={styles.actions}>
        {Platform.OS !== 'web' ? (
          <Button
            label="Take a photo"
            icon="camera"
            size="lg"
            fullWidth
            loading={busy === 'camera'}
            onPress={() => void pick('camera')}
            testID="take-photo"
          />
        ) : null}
        <Button
          label={Platform.OS === 'web' ? 'Choose a photo' : 'Choose from library'}
          icon="image"
          size="lg"
          variant={Platform.OS === 'web' ? 'primary' : 'secondary'}
          fullWidth
          loading={busy === 'library'}
          onPress={() => void pick('library')}
          testID="choose-photo"
        />
        {error ? (
          <Text variant="bodySmall" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button
          label="Skip photo — I know the name"
          variant="ghost"
          icon="arrow-right"
          iconPosition="end"
          onPress={() => {
            useAddDraft.getState().set({ photo: null, species: null, nickname: '' });
            router.push('/add/identify');
          }}
          testID="skip-photo"
        />
      </View>

      <Divider spacing={spacing.xl} />

      <View style={styles.samples}>
        <Text variant="overline" tone="muted">
          No plant handy?
        </Text>
        <Text variant="bodySmall" tone="muted">
          Try a sample photo to see how it works.
        </Text>
        <View style={styles.grid}>
          {SAMPLE_PHOTOS.map((s) => (
            <Touchable
              key={s.key}
              role="button"
              accessibilityLabel={`Use sample photo: ${s.label}`}
              onPress={() => choosePhoto(samplePhoto(s.key))}
              focusRadius={radii.md}
              style={({ pressed }) => [styles.sample, pressed && styles.pressed]}
              testID={`sample-photo-${s.key}`}
            >
              <PlantPhoto
                uri={`seed:${s.key}`}
                style={[styles.sampleImg, { borderColor: colors.hairline }]}
              />
              <Text variant="caption" tone="muted">
                {s.label}
              </Text>
            </Touchable>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.md, marginTop: spacing.lg, marginBottom: spacing.xxl },
  lede: { maxWidth: 440 },
  actions: { gap: spacing.md },
  samples: { gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  sample: { width: 96, gap: spacing.xs },
  sampleImg: { width: 96, height: 120, borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.85 },
});
