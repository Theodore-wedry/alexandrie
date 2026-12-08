export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Avancement 0 → 1 de b entre a et z. */
export const prog = (b: number, a: number, z: number) => clamp((b - a) / (z - a));
export const outCubic = (t: number) => 1 - (1 - t) ** 3;
export const outQuart = (t: number) => 1 - (1 - t) ** 4;
export const outExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const inCubic = (t: number) => t ** 3;
export const inOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const inOutQuint = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
export const outBack = (t: number, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
/** Impulsion qui retombe : 0 avant t0, 1 à t0, décroît ensuite. */
export const hit = (b: number, t0: number, decay = 4) => (b < t0 ? 0 : Math.exp(-(b - t0) * decay));
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const H = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Bruit 1D lisse, −1 → 1. */
export const noise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (H(i) * (1 - u) + H(i + 1) * u) * 2 - 1; };

export type V3 = [number, number, number];
export type Cam = {x: number; y: number; z: number; yaw: number; pitch: number; roll?: number; f: number};
export type P2 = {x: number; y: number; s: number; z: number};
/** Projection perspective, monde y vers le haut, yaw > 0 tourne la caméra vers +x. */
export const project = (c: Cam, W: number, H2: number, p: V3): P2 | null => {
  const dx = p[0] - c.x, dy = p[1] - c.y, dz = p[2] - c.z;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const x = dx * cy - dz * sy; let z = dx * sy + dz * cy;
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const y = dy * cp - z * sp; z = dy * sp + z * cp;
  if (z < 4) return null;
  const s = c.f / z;
  let sx = x * s, sy2 = -y * s;
  if (c.roll) { const cr = Math.cos(c.roll), sr = Math.sin(c.roll); [sx, sy2] = [sx * cr - sy2 * sr, sx * sr + sy2 * cr]; }
  return {x: W / 2 + sx, y: H2 / 2 + sy2, s, z};
};
export const fmt = (n: number, d = 2) => n.toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d}).replace(/ /g, ' ');
