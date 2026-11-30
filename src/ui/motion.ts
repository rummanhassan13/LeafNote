import { Easing, useReducedMotion } from 'react-native-reanimated';

import { motion } from './tokens';

export const durations = motion.duration;
export const springs = motion.spring;

/** Standard easing curves (Material "emphasized" family, softened). */
export const easings = {
  out: Easing.bezier(0.2, 0, 0, 1),
  in: Easing.bezier(0.4, 0, 1, 1),
  inOut: Easing.bezier(0.4, 0, 0.2, 1),
};

export const timing = {
  fast: { duration: motion.duration.fast, easing: easings.out },
  base: { duration: motion.duration.base, easing: easings.out },
  slow: { duration: motion.duration.slow, easing: easings.inOut },
};

/** `false` when the user asked the OS to reduce motion — skip or shorten animations. */
export function useMotionEnabled(): boolean {
  return !useReducedMotion();
}
