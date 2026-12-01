import { Platform } from 'react-native';

/**
 * Accessibility props for react-native-svg `<Svg>`. On web react-native-svg
 * forwards props to the DOM, so RN-only props (`accessible`,
 * `importantForAccessibility`…) must become ARIA attributes there.
 */
export function svgA11y(label?: string): Record<string, unknown> {
  if (Platform.OS === 'web') {
    return label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  }
  return label
    ? { accessible: true, accessibilityLabel: label, role: 'img', importantForAccessibility: 'yes' }
    : {
        accessible: false,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      };
}
