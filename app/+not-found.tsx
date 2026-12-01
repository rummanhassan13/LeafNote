import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { Screen, Text, Button, EmptyPlants, spacing } from '@/ui';

export default function NotFound() {
  return (
    <Screen testID="not-found-screen">
      <View style={styles.wrap}>
        <EmptyPlants width={180} />
        <Text variant="overline" tone="moss">
          404
        </Text>
        <Text variant="display">Nothing’s growing here.</Text>
        <Text variant="body" tone="muted" style={styles.lede}>
          This page may have been moved, like a fern chasing the light.
        </Text>
        <Button
          label="Back to Today"
          icon="arrow-right"
          iconPosition="end"
          onPress={() => router.replace('/')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, paddingTop: spacing.xxl },
  lede: { maxWidth: 420, marginBottom: spacing.md },
});
