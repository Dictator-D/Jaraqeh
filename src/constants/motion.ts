import type { Transition } from 'framer-motion';

export const SPRING_IOS_SHEET: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};

export const SPRING_LIQUID_PILL: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 23,
  mass: 0.85,
};

export const SPRING_TACTILE_TAP: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 28,
  mass: 0.65,
};

export const SPRING_FEED_DECK: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 29,
  mass: 0.95,
};

export const INSTANT_TRANSITION: Transition = {
  duration: 0.08,
  ease: 'easeOut',
};

export function getSpring(transition: Transition, enabled: boolean): Transition {
  return enabled ? transition : INSTANT_TRANSITION;
}
