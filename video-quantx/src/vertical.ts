import type {ReactNode} from 'react';

/** Version iPhone (9:16) : le film 16:9 est recadré plan par plan, les légendes passent sous l'image. */
export const VERT = {on: false, captions: [] as {node: ReactNode; k: number; out: number}[]};
/** Où regarder dans le cadre 16:9 (x du centre, échelle), en beats du film. Deux clés au même beat = coupe nette. */
export const FRAMING: [number, number, number][] = [
  [-30, 960, 0.75], [16, 960, 0.75], [16, 790, 0.75], [24.8, 790, 0.75], [25.6, 1130, 0.75], [30, 1130, 0.75],
  [30, 800, 0.75], [37, 800, 0.75], [37, 960, 0.75], [54.3, 960, 0.75], [54.8, 1180, 0.75], [55.8, 1180, 0.75], [56.2, 960, 0.75],
  [58, 700, 0.75], [60.8, 700, 0.75], [61.6, 1200, 0.75], [68, 1200, 0.75],
  [68, 1180, 0.75], [74.2, 1180, 0.75], [74.8, 960, 0.75], [78, 960, 0.75],
  [78, 960, 0.75], [98, 960, 0.75], [98, 1100, 0.75], [106, 1100, 0.75], [106, 960, 0.75],
  [122, 960, 0.75], [122, 1150, 0.75], [134, 1150, 0.75], [134, 960, 0.75],
  [142.6, 960, 0.75], [143.2, 960, 0.68], [200, 960, 0.68],
];
export const framing = (b: number) => {
  let i = 0;
  while (i < FRAMING.length - 1 && FRAMING[i + 1][0] <= b) i++;
  const [a, x0, s0] = FRAMING[i], next = FRAMING[Math.min(FRAMING.length - 1, i + 1)];
  const [z, x1, s1] = next;
  if (z <= a || b >= z) return {x: x0, s: s0};
  const t = (b - a) / (z - a), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  return {x: x0 + (x1 - x0) * e, s: s0 + (s1 - s0) * e};
};
