import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';

import { AddHeader, addColumn } from '@/screens/AddHeader';
import { useAddDraft } from '@/screens/addDraft';
import { Button, Chip, PlantPhoto, Screen, Text, TextField, radii, spacing } from '@/ui';

const IDEAS = ['Fern Gully', 'Sir Leafalot', 'Basil Brush', 'Olive', 'Monty', 'Goldie'];

export default function NameScreen() {
  const species = useAddDraft((s) => s.species);
  const photo = useAddDraft((s) => s.photo);
  const initial = useAddDraft((s) => s.nickname);
  const [name, setName] = useState(initial);

  if (!species) return <Redirect href="/add" />;

  const next = () => {
    useAddDraft.getState().set({ nickname: name.trim() || species.commonName });
    router.push('/add/place');
  };

  return (
    <Screen contentContainerStyle={addColumn} top={<AddHeader step={3} />} testID="add-name-screen">
      <View style={styles.head}>
        {photo ? <PlantPhoto uri={photo.uri} style={styles.photo} /> : null}
        <View style={styles.flex}>
          <Text variant="overline" tone="moss">
            {species.commonName}
          </Text>
          <Text variant="display">What do you call it?</Text>
        </View>
      </View>
      <Text variant="body" tone="muted" style={styles.lede}>
        A name makes reminders feel less like chores. The species name works fine too.
      </Text>
      <View style={styles.form}>
        <TextField
          label="Nickname"
          value={name}
          onChangeText={setName}
          placeholder={species.commonName}
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={next}
          maxLength={40}
          testID="nickname-input"
        />
        <View style={styles.chips}>
          {IDEAS.map((idea) => (
            <Chip key={idea} label={idea} selected={name === idea} onPress={() => setName(idea)} />
          ))}
        </View>
        <Button
          label="Continue"
          icon="arrow-right"
          iconPosition="end"
          onPress={next}
          testID="nickname-continue"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg, marginTop: spacing.lg },
  photo: { width: 88, height: 110, borderRadius: radii.md },
  lede: { marginTop: spacing.md, marginBottom: spacing.xl, maxWidth: 440 },
  form: { gap: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1, gap: spacing.xs },
});
