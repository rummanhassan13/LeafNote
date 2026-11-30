/* global jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// --- design-system (src/ui) ---------------------------------------------------
// Reanimated 4 + Worklets ship official Jest mocks; use them so animated
// components render synchronously (animations jump to their end value).
// Native-only internals are redirected by `resolver` in jest.config.js.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
// Safe-area insets without a native provider.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
