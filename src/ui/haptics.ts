import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Haptics never throw and no-op on web or devices without a haptic engine. */
function safely(run: () => Promise<void>): void {
  if (Platform.OS === 'web') return;
  try {
    run().catch(() => undefined);
  } catch {
    // Module unavailable (e.g. Expo Go without haptics, simulator) — ignore.
  }
}

/** Light selection tick: chips, toggles, segmented controls. */
export function tick(): void {
  safely(() => Haptics.selectionAsync());
}

/** Soft impact for primary presses. */
export function tap(): void {
  safely(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Confirmation: watered, saved. */
export function success(): void {
  safely(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** Destructive or attention moments. */
export function warning(): void {
  safely(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}

export const haptics = { tick, tap, success, warning };
