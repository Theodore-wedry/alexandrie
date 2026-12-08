import {FPS, FRAMES_PER_BEAT} from './timeline';

/**
 * A dot that falls onto the baseline and lands on `land` (a beat): gravity on the way down,
 * a squash on impact, then two small rebounds. Distances in em, so it scales with the type.
 */
export const dropDot = (b: number, land: number, {height = 1.6, fall = 0.7, bounce = 0.16} = {}) => {
  const visible = b >= land - fall;
  if (b < land) {
    const u = Math.max(0, (b - (land - fall)) / fall);
    return {visible, y: -height * (1 - u * u), sx: 1 - 0.12 * u, sy: 1 + 0.18 * u, since: -1};
  }
  const s = ((b - land) * FRAMES_PER_BEAT) / FPS; // seconds since impact
  const y = -bounce * height * Math.exp(-s / 0.16) * Math.abs(Math.sin((Math.PI * s) / 0.2));
  const squash = 0.32 * Math.exp(-s / 0.07);
  return {visible, y, sx: 1 + squash, sy: 1 - squash, since: s};
};
