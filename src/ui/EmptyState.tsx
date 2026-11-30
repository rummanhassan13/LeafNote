import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from './Button';
import type { IconName } from './icons';
import { AllDone, ChatEmpty, EmptyPlants, NoAlerts, Onboarding } from './illustrations';
import { Text } from './Text';
import { spacing } from './tokens';

const illustrations = {
  plants: EmptyPlants,
  done: AllDone,
  alerts: NoAlerts,
  chat: ChatEmpty,
  onboarding: Onboarding,
} as const;

export type EmptyStateIllustration = keyof typeof illustrations;

export interface EmptyStateProps {
  /** A named illustration or any custom node. */
  illustration?: EmptyStateIllustration | ReactNode;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void; icon?: IconName };
  secondaryAction?: { label: string; onPress: () => void; icon?: IconName };
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Left-aligned, editorial empty state: drawing, serif headline, a kind sentence, one action. */
export function EmptyState({
  illustration,
  title,
  body,
  action,
  secondaryAction,
  style,
  testID,
}: EmptyStateProps) {
  let art: ReactNode = null;
  if (typeof illustration === 'string' && illustration in illustrations) {
    const Art = illustrations[illustration as EmptyStateIllustration];
    art = <Art />;
  } else if (illustration != null) {
    art = illustration;
  }
  return (
    <View style={[styles.wrap, style]} testID={testID}>
      {art ? <View style={styles.art}>{art}</View> : null}
      <Text variant="title">{title}</Text>
      {body ? (
        <Text variant="body" tone="muted" style={styles.body}>
          {body}
        </Text>
      ) : null}
      {action || secondaryAction ? (
        <View style={styles.actions}>
          {action ? <Button label={action.label} icon={action.icon} onPress={action.onPress} /> : null}
          {secondaryAction ? (
            <Button
              label={secondaryAction.label}
              icon={secondaryAction.icon}
              onPress={secondaryAction.onPress}
              variant="ghost"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.xl, maxWidth: 480 },
  art: { marginBottom: spacing.md, marginLeft: -spacing.sm },
  body: { maxWidth: 420 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});
