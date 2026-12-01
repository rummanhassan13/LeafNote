import { StyleSheet, View } from 'react-native';
import { router, useCanGoBack } from 'expo-router';

import { IconButton, Text, spacing } from '@/ui';

import { useCloseAddFlow } from './addDraft';

const STEPS = ['Photo', 'Identify', 'Name', 'Placement', 'Care plan'];

/** Top row of every add-flow step: back, step label, close. */
export function AddHeader({ step, back = true }: { step: number; back?: boolean }) {
  const close = useCloseAddFlow();
  const canGoBack = useCanGoBack();
  return (
    <View style={styles.row}>
      {back && canGoBack ? (
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          testID="add-back"
        />
      ) : (
        <View style={styles.spacer} />
      )}
      <Text
        variant="caption"
        tone="muted"
        style={styles.label}
        accessibilityLabel={`Step ${step} of ${STEPS.length}: ${STEPS[step - 1]}`}
      >
        {`${step} of ${STEPS.length} · ${STEPS[step - 1]}`}
      </Text>
      <IconButton icon="close" accessibilityLabel="Close" onPress={close} testID="add-close" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -spacing.sm,
  },
  spacer: { width: 44 },
  label: { textTransform: 'uppercase', letterSpacing: 1 },
});

/** The add flow is a short form: keep it to a narrow, centred column on wide screens. */
export const addColumn = StyleSheet.create({ column: { maxWidth: 600 } }).column;
