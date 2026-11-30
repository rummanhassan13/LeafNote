import { forwardRef, useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  type NativeSyntheticEvent,
  type PressableProps,
  type StyleProp,
  type HostInstance,
  type TargetedEvent,
  type ViewStyle,
} from 'react-native';

import { useTheme } from './theme';

/* ----------------------------------------------------------------------------
 * Keyboard-modality tracking (web): show focus rings for keyboard users only,
 * like `:focus-visible`. Native platforms use the OS focus/a11y highlights.
 * -------------------------------------------------------------------------- */

let keyboardModality = false;
let listening = false;

function ensureModalityListeners(): void {
  if (listening || Platform.OS !== 'web' || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (!e.metaKey && !e.altKey && !e.ctrlKey) keyboardModality = true;
    },
    true,
  );
  const pointer = () => {
    keyboardModality = false;
  };
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('mousedown', pointer, true);
  document.addEventListener('touchstart', pointer, true);
}

/** Tracks focus and reports whether a visible focus ring should be drawn (web keyboard focus). */
export function useFocusRing(
  onFocus?: ((e: NativeSyntheticEvent<TargetedEvent>) => void) | null,
  onBlur?: ((e: NativeSyntheticEvent<TargetedEvent>) => void) | null,
) {
  const [focusVisible, setFocusVisible] = useState(false);
  useEffect(ensureModalityListeners, []);
  const handleFocus = useCallback(
    (e: NativeSyntheticEvent<TargetedEvent>) => {
      if (Platform.OS === 'web' && keyboardModality) setFocusVisible(true);
      onFocus?.(e);
    },
    [onFocus],
  );
  const handleBlur = useCallback(
    (e: NativeSyntheticEvent<TargetedEvent>) => {
      setFocusVisible(false);
      onBlur?.(e);
    },
    [onBlur],
  );
  return { focusVisible, onFocus: handleFocus, onBlur: handleBlur };
}

export function useFocusRingStyle(visible: boolean, radius?: number): ViewStyle | null {
  const { colors } = useTheme();
  if (!visible) return null;
  return {
    outlineColor: colors.focus,
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineOffset: 2,
    ...(radius != null ? { borderRadius: radius } : null),
  };
}

export interface TouchableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** Corner radius used for the web focus ring. */
  focusRadius?: number;
}

/**
 * Pressable with a web keyboard focus ring and default 44pt hit slop.
 * All interactive design-system components are built on it.
 */
export const Touchable = forwardRef<HostInstance, TouchableProps>(function Touchable(
  { style, focusRadius, onFocus, onBlur, hitSlop, ...rest },
  ref,
) {
  const ring = useFocusRing(onFocus, onBlur);
  const ringStyle = useFocusRingStyle(ring.focusVisible, focusRadius);
  return (
    <Pressable
      ref={ref}
      hitSlop={hitSlop ?? 6}
      onFocus={ring.onFocus}
      onBlur={ring.onBlur}
      style={(state) => [typeof style === 'function' ? style(state) : style, ringStyle]}
      {...rest}
    />
  );
});
