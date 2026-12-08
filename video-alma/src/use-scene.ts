import {Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {SpringConfig} from 'remotion';
import {FRAMES_PER_BEAT} from './timeline';

type Cfg = Partial<SpringConfig>;
export const SOFT: Cfg = {damping: 200, mass: 0.6}; // no overshoot
export const POP: Cfg = {damping: 12, stiffness: 180, mass: 0.6}; // a light overshoot: the house style
export const SNAP: Cfg = {damping: 15, stiffness: 260, mass: 0.5}; // fast UI moves
export const BOUNCY: Cfg = {damping: 9, stiffness: 140, mass: 0.7};

/** Local clock of a scene in beats (b) and seconds (s), with spring/ease helpers keyed on beats. */
export const useScene = () => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const b = frame / FRAMES_PER_BEAT;
  const at = (beat: number, config: Cfg = POP) => spring({frame: frame - beat * FRAMES_PER_BEAT, fps, config});
  /** spring value one frame earlier, to measure speed (for motion blur) */
  const atPrev = (beat: number, config: Cfg = POP) => spring({frame: frame - 1 - beat * FRAMES_PER_BEAT, fps, config});
  const ease = (from: number, to: number, e = Easing.bezier(0.65, 0, 0.35, 1)) =>
    interpolate(b, [from, to], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e});
  return {frame, b, s: frame / fps, at, atPrev, ease, vertical: height > width, width, height, fps};
};
