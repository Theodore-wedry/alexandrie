// A placeholder track, synthesised on the film's own beat grid (src/timeline.ts), so the cut can be
// judged with sound before the real track arrives. Replace public/music.mp3 with the chosen track
// and set BPM / MUSIC_OFFSET in src/timeline.ts.
import {execFileSync} from 'node:child_process';
import {unlinkSync, writeFileSync} from 'node:fs';
import {ALMA_DROP, ALMA_LETTERS, BPM, END_PULSE, MUSIC_OFFSET, SCENES, TOTAL_BEATS} from '../src/timeline.ts';

const SR = 44100;
const BEAT = 60 / BPM;
const at = (b) => MUSIC_OFFSET + b * BEAT; // seconds of a beat
const LEN = at(TOTAL_BEATS + 1);
const N = Math.ceil(LEN * SR);
const L = new Float32Array(N), R = new Float32Array(N), VL = new Float32Array(N), VR = new Float32Array(N);
const TAU = Math.PI * 2;
let seed = 3;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

const add = (t0, len, fn, gain = 1, pan = 0, send = 0) => {
  const s0 = Math.round(t0 * SR);
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, gr = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  for (let i = 0; i < len * SR; i++) {
    const n = s0 + i;
    if (n < 0 || n >= N) continue;
    const v = fn(i / SR);
    L[n] += v * gl; R[n] += v * gr;
    if (send) { VL[n] += v * gl * send; VR[n] += v * gr * send; }
  }
};
const kick = (t, g = 0.9) => { let ph = 0; add(t, 0.5, (x) => { ph += (TAU * (45 + 120 * Math.exp(-x * 28))) / SR; return Math.sin(ph) * Math.exp(-x * 7) + (x < 0.003 ? noise() * 0.3 : 0); }, g); };
const hat = (t, g = 0.05, pan = 0.3) => { let p = 0; add(t, 0.05, (x) => { const n = noise(); const h = n - p; p = n; return h * Math.exp(-x * 95); }, g, pan, 0.1); };
const clap = (t, g = 0.13) => { let p = 0; add(t, 0.28, (x) => { const n = noise(); const v = n - p * 0.6; p = n; return v * (x < 0.03 ? Math.exp(-((x % 0.01) * 300)) : Math.exp(-(x - 0.03) * 20)); }, g, -0.1, 0.4); };
const bass = (t, m, len, g = 0.22) => add(t, len, (x) => { const f = midi(m); return (Math.sin(TAU * f * x) + 0.3 * Math.sin(TAU * 2 * f * x)) * Math.min(1, x * 300) * Math.exp(-x * 2.5) * Math.min(1, (len - x) * 30); }, g);
// Future-bass style chord stab: detuned saws, fast filter-ish decay.
const stab = (t, notes, len = 0.45, g = 0.05) => notes.forEach((m, i) => [-0.12, 0.12].forEach((d, j) => {
  const f = midi(m) * 2 ** (d / 12);
  add(t, len, (x) => { const ph = (f * x) % 1; return (2 * ph - 1) * Math.exp(-x * 5) * Math.min(1, x * 400) * Math.min(1, (len - x) * 40); }, g, j ? 0.35 : -0.35, 0.5);
}));
const pluck = (t, m, g = 0.08, pan = 0, decay = 5) => add(t, 1.4, (x) => { const f = midi(m); return (Math.sin(TAU * f * x) + 0.3 * Math.sin(TAU * 2 * f * x) * Math.exp(-x * 10)) * Math.min(1, x * 500) * Math.exp(-x * decay); }, g, pan, 0.6);
const riser = (t, len, g = 0.12) => { let lp = 0, ph = 0; add(t, len, (x) => { const u = x / len; lp += (0.02 + 0.5 * u * u) * (noise() - lp); ph += (TAU * (200 + 1400 * u * u)) / SR; return (lp * 0.8 + Math.sin(ph) * 0.25) * u * u; }, g, 0, 0.4); };
const boom = (t, g = 0.9, len = 3) => { let ph = 0; add(t, len, (x) => { ph += (TAU * (30 + 45 * Math.exp(-x * 5))) / SR; return Math.sin(ph) * Math.exp(-x * 1.4) * Math.min(1, x * 400); }, g); };
const tick = (t, g = 0.02) => add(t, 0.03, (x) => Math.sin(TAU * 3200 * x) * Math.exp(-x * 200) + (x < 0.001 ? noise() * 0.4 : 0), g, 0.25);

// Harmony: Am9 – Fmaj9 – C – G, one chord per 4 beats from the drop.
const PROG = [[57, 60, 64, 67, 71], [53, 57, 60, 64, 67], [55, 60, 64, 67, 72], [55, 59, 62, 67, 71]];
const ROOTS = [33, 29, 36, 31];
const chordAt = (b) => Math.floor(b / 4) % 4;

// Pad under everything, darker before the drop.
{
  let lp = 0, lp2 = 0;
  const ph = PROG.map((c) => c.map(() => 0));
  for (let n = 0; n < N; n++) {
    const t = n / SR, b = (t - MUSIC_OFFSET) / BEAT;
    if (b < 1) continue;
    const c = chordAt(Math.max(0, b));
    let v = 0;
    PROG[c].forEach((m, i) => { ph[c][i] += (TAU * midi(m - 12)) / SR; v += Math.sin(ph[c][i]) + 0.3 * Math.sin(2 * ph[c][i]); });
    const open = b < ALMA_DROP + SCENES.alma[0] ? 0.02 : b < SCENES.promise[0] ? 0.05 : 0.035;
    lp += (v - lp) * open; lp2 += (lp - lp2) * open;
    const level = (b < 2 ? (b - 1) : 1) * (b > SCENES.alma[0] + ALMA_DROP - 1 && b < SCENES.alma[0] + ALMA_DROP ? 0.3 : 1) * 0.05;
    L[n] += lp2 * level; R[n] += lp2 * level; VL[n] += lp2 * level * 0.5; VR[n] += lp2 * level * 0.5;
  }
}

const drop = SCENES.alma[0] + ALMA_DROP;
// Opening: silence, then the first beat.
boom(at(1), 0.5, 2.5);
pluck(at(1), 69, 0.09);
pluck(at(3), 81, 0.07); // the dot of "Alexandrie."
// OpenMind: a soft pulse appears.
for (let b = SCENES.openmind[0]; b < SCENES.alma[0]; b++) {
  if (b % 2 === 0) kick(at(b), 0.5);
  hat(at(b + 0.5), 0.03);
}
pluck(at(SCENES.openmind[0] + 1.75), 76, 0.06, 0.3);
pluck(at(SCENES.openmind[0] + 2.5), 79, 0.06, -0.3);
// ALMA: one note per letter, a riser, a breath, then the drop on the dot.
ALMA_LETTERS.forEach((l, i) => { pluck(at(SCENES.alma[0] + l), [69, 72, 76, 81][i], 0.1, (i - 1.5) * 0.25, 4); kick(at(SCENES.alma[0] + l), 0.35); });
riser(at(SCENES.alma[0] + 1), (ALMA_DROP - 1.1) * BEAT, 0.16);
boom(at(drop), 1, 3.5);
stab(at(drop), PROG[0], 0.9, 0.06);
// The groove, from the drop to the promise.
for (let b = drop; b < SCENES.promise[0]; b += 0.5) {
  const on = Number.isInteger(b);
  const c = chordAt(b - drop);
  if (on) kick(at(b), 0.85);
  if (on && (b - drop) % 2 === 1) clap(at(b));
  hat(at(b + 0.25), on ? 0.02 : 0.045, on ? -0.3 : 0.3);
  if (!on) bass(at(b), ROOTS[c], BEAT * 0.45);
  if (on && (b - drop) % 4 === 2) stab(at(b), PROG[c]);
}
// Typing in the code scene: a fine tick texture.
for (let b = SCENES.code[0] + 4.4; b < SCENES.code[0] + 11.4; b += 0.125) tick(at(b));
// The promise: a breakdown, claps only, then a lift into the end card.
for (let b = SCENES.promise[0]; b < SCENES.end[0]; b++) if (b % 2 === 1) clap(at(b), 0.08);
riser(at(SCENES.end[0] - 3), 3 * BEAT, 0.1);
// End card: a last chord, and the final pulse of the dot.
boom(at(SCENES.end[0]), 0.8, 3);
stab(at(SCENES.end[0]), PROG[0], 1.4, 0.05);
for (let b = SCENES.end[0]; b < SCENES.end[0] + END_PULSE; b++) { kick(at(b), 0.55); hat(at(b + 0.5), 0.03); }
boom(at(SCENES.end[0] + END_PULSE), 0.7, 3);
pluck(at(SCENES.end[0] + END_PULSE), 81, 0.1, 0, 2.5);
pluck(at(SCENES.end[0] + END_PULSE), 88, 0.06, 0, 2.5);

// Reverb (comb + all-pass), then master and normalise.
const reverb = (src, dst, o) => {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => ({b: new Float32Array(d + o), i: 0, lp: 0}));
  const aps = [225, 556, 441].map((d) => ({b: new Float32Array(d + o), i: 0}));
  for (let n = 0; n < N; n++) {
    let s = 0;
    for (const c of combs) { const y = c.b[c.i]; c.lp = y * 0.7 + c.lp * 0.3; c.b[c.i] = src[n] * 0.5 + c.lp * 0.85; c.i = (c.i + 1) % c.b.length; s += y; }
    for (const a of aps) { const bb = a.b[a.i]; const y = -s + bb; a.b[a.i] = s + bb * 0.5; a.i = (a.i + 1) % a.b.length; s = y; }
    dst[n] += s * 0.09;
  }
};
reverb(VL, L, 0); reverb(VR, R, 23);
let peak = 0;
for (let n = 0; n < N; n++) { L[n] = Math.tanh(L[n] * 1.3); R[n] = Math.tanh(R[n] * 1.3); peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n])); }
const g = 0.89 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let n = 0; n < N; n++) { buf.writeInt16LE(Math.round(L[n] * g * 32767), 44 + n * 4); buf.writeInt16LE(Math.round(R[n] * g * 32767), 46 + n * 4); }
writeFileSync('public/music.wav', buf);
execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-i', 'public/music.wav', '-b:a', '192k', 'public/music.mp3'], {stdio: 'inherit'});
unlinkSync('public/music.wav');
console.log(`public/music.mp3 · ${LEN.toFixed(1)} s · ${BPM} BPM (placeholder)`);
