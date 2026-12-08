// Bande-son de travail, synthétisée sur la grille du film (src/timeline.ts) : 128 BPM, drop à 10 s, second drop à 25 s,
// silence avant le logo, dernier impact. Remplace public/music.mp3 par le vrai morceau quand il existe (mêmes repères).
import {execFileSync} from 'node:child_process';
import {unlinkSync, writeFileSync} from 'node:fs';
import {ACTS, BEAT, NEW, toNew, BLACK, CROSS, DATE_DAY, FINAL, DATE_DOT, DATE_LINE, DATE_MONTH, DROP, DROP2, END, FLASHES, HEART, HOME_TEXT, IMPACT, IMPLODE, LOCK, LOCKS, ORBIT, PULSE, SHATTER, SILENCE, SLAM, SPIKE, TABS, TYPE} from '../src/timeline.ts';

const SR = 44100, TAU = Math.PI * 2, LEN = DROP + END * BEAT, N = Math.ceil(LEN * SR);
const L = new Float32Array(N), R = new Float32Array(N), VL = new Float32Array(N), VR = new Float32Array(N);
// Les repères d'origine (beats) sont recalés sur le film allongé par toNew ; atN prend un beat du film tel quel.
const at = (b) => DROP + toNew(b) * BEAT;
const atN = (b) => DROP + b * BEAT;
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const add = (t0, len, fn, gain = 1, pan = 0, send = 0) => {
  const s0 = Math.round(t0 * SR), gl = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, gr = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  for (let i = 0; i < len * SR; i++) {
    const n = s0 + i; if (n < 0 || n >= N) continue;
    const v = fn(i / SR, i);
    L[n] += v * gl; R[n] += v * gr;
    if (send) { VL[n] += v * gl * send; VR[n] += v * gr * send; }
  }
};
/** Filtre à variable d'état (passe-bande / passe-bas) pour les souffles. */
const svf = () => { let lo = 0, bp = 0; return (x, fc, q = 0.7) => { const f = 2 * Math.sin((Math.PI * Math.min(fc, SR / 6)) / SR); lo += f * bp; const hi = x - lo - q * bp; bp += f * hi; return {lo, bp, hi}; }; };

const kick = (t, g = 0.9, punch = 1) => { let ph = 0; add(t, 0.45, (x) => { ph += (TAU * (48 + 160 * punch * Math.exp(-x * 32))) / SR; return Math.tanh(Math.sin(ph) * 1.6) * Math.exp(-x * 7.5) + (x < 0.004 ? noise() * 0.4 : 0); }, g); };
const snare = (t, g = 0.18, pan = 0) => { const f = svf(); let ph = 0; add(t, 0.22, (x) => { ph += (TAU * (190 - 40 * x)) / SR; return f(noise(), 3500).bp * 1.6 * Math.exp(-x * 18) + Math.sin(ph) * 0.5 * Math.exp(-x * 30); }, g, pan, 0.35); };
const clap = (t, g = 0.16) => { const f = svf(); add(t, 0.3, (x) => f(noise(), 1600).bp * 2 * (x < 0.03 ? Math.exp(-((x % 0.01) * 300)) : Math.exp(-(x - 0.03) * 18)), g, -0.05, 0.45); };
const hat = (t, g = 0.05, pan = 0.3, open = false) => { const f = svf(); add(t, open ? 0.25 : 0.05, (x) => f(noise(), 9000).hi * Math.exp(-x * (open ? 14 : 90)), g, pan, 0.1); };
const bell = (t, m, g = 0.07, pan = 0) => { const f1 = midi(m), f2 = f1 * 1.48; const f = svf(); add(t, 0.4, (x) => { const sq = Math.sign(Math.sin(TAU * f1 * x)) + 0.7 * Math.sign(Math.sin(TAU * f2 * x)); return f(sq, 2400, 1.2).bp * Math.exp(-x * 9) * Math.min(1, x * 800); }, g, pan, 0.35); };
const b808 = (t, m, len, g = 0.42, drive = 2.2) => { let ph = 0; add(t, len, (x) => { ph += (TAU * midi(m) * (1 + 0.6 * Math.exp(-x * 40))) / SR; return Math.tanh(Math.sin(ph) * drive) * Math.min(1, x * 300) * Math.exp(-x * 0.9) * Math.min(1, (len - x) * 25); }, g); };
const boom = (t, g = 1, len = 3.5) => { let ph = 0; add(t, len, (x) => { ph += (TAU * (28 + 60 * Math.exp(-x * 4))) / SR; return Math.tanh(Math.sin(ph) * 2) * Math.exp(-x * 1.1) * Math.min(1, x * 500); }, g); };
const crash = (t, g = 0.18, len = 2.5) => { const f = svf(); add(t, len, (x) => f(noise(), 7000).hi * Math.exp(-x * 2.2), g, 0, 0.6); };
const click = (t, g = 0.09, pan = 0) => add(t, 0.04, (x) => (Math.sin(TAU * 2400 * x) * 0.6 + noise() * 0.5) * Math.exp(-x * 160), g, pan, 0.15);
const tick = (t, g = 0.025, pan = 0.2) => add(t, 0.025, (x) => Math.sin(TAU * 3600 * x) * Math.exp(-x * 260) + (x < 0.001 ? noise() * 0.4 : 0), g, pan);
const pluck = (t, m, g = 0.08, pan = 0, decay = 4) => add(t, 1.6, (x) => { const f = midi(m); return (Math.sin(TAU * f * x) + 0.35 * Math.sin(TAU * 2 * f * x) * Math.exp(-x * 9)) * Math.min(1, x * 500) * Math.exp(-x * decay); }, g, pan, 0.6);
const whoosh = (t, len, g = 0.2, f0 = 300, f1 = 6000, pan = 0) => { const f = svf(); add(t, len, (x) => { const u = x / len; return f(noise(), f0 * (f1 / f0) ** u, 0.5).bp * Math.sin(Math.PI * u) ** 1.5; }, g, pan, 0.3); };
const riser = (t, len, g = 0.16) => { const f = svf(); let ph = 0; add(t, len, (x) => { const u = x / len; ph += (TAU * (180 + 1600 * u * u)) / SR; return (f(noise(), 400 + 8000 * u * u, 0.4).bp * 1.2 + Math.sin(ph) * 0.18) * u * u; }, g, 0, 0.4); };
const shatter = (t, g = 0.22) => { crash(t, g * 0.8, 1.8); [88, 95, 100, 103, 107, 112].forEach((m, i) => pluck(t + i * 0.012, m, 0.03, (i % 2 ? 0.5 : -0.5), 3)); };
// Nappe : accord mineur filtré, ouverture réglable au cours du temps.
const pad = (t0, t1, notes, gain, open = () => 0.03) => {
  const ph = notes.map(() => 0); let lo = 0, lo2 = 0; const s0 = Math.round(t0 * SR), s1 = Math.min(N, Math.round(t1 * SR));
  for (let n = s0; n < s1; n++) {
    const t = n / SR; let v = 0;
    notes.forEach((m, i) => { ph[i] += (TAU * midi(m) * (1 + 0.003 * Math.sin(t * 0.7 + i))) / SR; v += (ph[i] / TAU % 1) * 2 - 1; });
    const k = open(t); lo += (v - lo) * k; lo2 += (lo - lo2) * k;
    const env = Math.min(1, (t - t0) * 2, (t1 - t) * 4) * gain(t);
    L[n] += lo2 * env; R[n] += lo2 * env; VL[n] += lo2 * env * 0.6; VR[n] += lo2 * env * 0.6;
  }
};

const FM = [53, 56, 60, 63], DB = [49, 53, 56, 60], AB = [48, 51, 56, 60], EB = [51, 55, 58, 63];
const PROG = [FM, DB, AB, EB], ROOTS = [29, 25, 32, 27];
const RIFF = [[0, 72], [3, 72], [6, 75], [8, 72], [10, 68], [12, 67], [14, 65]];

// 0:00 — bourdonnement sub et battements de cœur.
{ let ph = 0; add(0, at(-6), (x) => { ph += (TAU * (36 + 1.5 * Math.sin(x * 0.8))) / SR; return Math.sin(ph) * Math.min(1, x / 1.5) * (0.6 + 0.4 * Math.min(1, Math.max(0, (x - at(-16)) / 3))); }, 0.13); }
HEART.forEach((h) => { kick(at(h), 0.5, 0.4); kick(at(h + 0.32), 0.3, 0.3); tick(at(h), 0.03, 0); });
// La courbe file : pouls en doubles croches qui accélère, souffle de vitesse.
for (let b = -16; b < SPIKE; b += 0.25) hat(at(b), 0.015 + 0.03 * ((b + 16) / 2.5), b % 0.5 ? 0.4 : -0.4);
whoosh(at(-16), at(SPIKE) - at(-16), 0.12, 200, 4000);
whoosh(at(SPIKE), 0.5, 0.25, 800, 9000);
boom(at(CROSS), 0.35, 2); crash(at(CROSS), 0.1, 1.2); pluck(at(CROSS), 77, 0.1, 0, 2);
// Le X éclate : verre, puis ralenti (nappe sombre).
shatter(at(SHATTER), 0.24); boom(at(SHATTER), 0.3, 2);
pad(at(SHATTER), at(0) - 0.05, FM.map((m) => m - 12), (t) => 0.035 + 0.03 * Math.max(0, (t - at(-6)) / (at(0) - at(-6))), (t) => 0.01 + 0.06 * Math.max(0, (t - at(-6)) / (at(0) - at(-6))) ** 2);
// Montée : riser, roulement de caisse claire qui accélère, coups sur les images stroboscopiques.
riser(at(-8), at(-0.12) - at(-8), 0.2);
for (let b = -4; b < -0.12; b += b < -2 ? 0.5 : b < -1 ? 0.25 : 0.125) snare(at(b), 0.06 + 0.1 * ((b + 4) / 4));
FLASHES.forEach((f) => { snare(at(f), 0.16, 0); click(at(f), 0.05); });

// Groove phonk-tech : kick à chaque temps, clap sur 2 et 4, charleston, 808 saturée, cloche en mélodie.
const groove = (b0, b1, heavy = 1, cowbell = true, at = (b) => DROP + toNew(b) * BEAT) => {
  for (let b = b0; b < b1; b += 0.25) {
    const s = Math.round((b - b0) * 4), beat = s % 4 === 0, bar = Math.floor((b - b0) / 4), c = Math.floor(bar / 2) % 4;
    if (beat) kick(at(b), 0.85 * heavy);
    if (beat && Math.floor((b - b0)) % 2 === 1) { clap(at(b), 0.16); snare(at(b), 0.08); }
    hat(at(b), s % 2 ? 0.04 : 0.02, s % 2 ? 0.3 : -0.3, s % 8 === 6);
    if (s % 16 === 0 || s % 16 === 10) b808(at(b), ROOTS[c] + (s % 16 === 10 ? 3 : 0), BEAT * (s % 16 === 0 ? 2.4 : 1.4), 0.36 * heavy, 2 + heavy);
    if (cowbell) for (const [st, m] of RIFF) if (s % 16 === st) bell(at(b), m - (c === 1 ? 1 : 0), 0.06 * heavy, st % 2 ? 0.25 : -0.25);
  }
};
boom(at(0), 1.1, 3.5); crash(at(0), 0.2, 2.5);
groove(0, 24);
pad(at(0), at(24), FM, () => 0.02, () => 0.05);
LOCKS.forEach((l, i) => { click(at(l), 0.14, (i % 2 ? 0.3 : -0.3)); kick(at(l), 0.2, 0.2); });
whoosh(at(ORBIT[0]), at(ORBIT[1]) - at(ORBIT[0]), 0.28, 300, 5000);
whoosh(at(6.5), at(8) - at(6.5), 0.3, 200, 9000); boom(at(8), 0.5, 1.5);
// Indicateur : frappe au clavier, tissage, deux frappes de texte.
for (let i = 0; i < 48; i++) tick(at(TYPE[0] + (i / 48) * (TYPE[1] - TYPE[0])), 0.04, (i % 3 - 1) * 0.3);
click(at(TYPE[1] + 0.1), 0.15);
whoosh(at(19.75), 1.6, 0.18, 2000, 9000);
for (let k = 0; k < 3; k++) pluck(at(20.35 + k * 0.45), [84, 87, 91][k], 0.06, (k - 1) * 0.4, 5);
SLAM.forEach((s) => { boom(at(s), 0.55, 1.2); crash(at(s), 0.08, 0.8); });

// 0:21 — silence d'une demi-seconde, puis la nappe grave d'Herzig qui monte.
pad(at(SILENCE[1]), at(DROP2) - 0.06, FM.map((m) => m - 12).concat([72]), (t) => 0.02 + 0.06 * ((t - at(SILENCE[1])) / (at(DROP2) - at(SILENCE[1]))), (t) => 0.008 + 0.07 * ((t - at(SILENCE[1])) / (at(DROP2) - at(SILENCE[1]))) ** 2);
{ let ph = 0; add(at(SILENCE[1]), at(DROP2) - at(SILENCE[1]) - 0.06, (x) => { ph += (TAU * 41) / SR; return Math.sin(ph) * Math.min(1, x / 2) * (0.7 + 0.3 * Math.sin((x * Math.PI) / (BEAT * 2))); }, 0.3); }
pluck(at(28), 77, 0.09, 0, 1.5); pluck(at(28), 84, 0.05, 0, 1.5);
riser(at(29), at(DROP2 - 0.1) - at(29), 0.22);

// 0:25 — second drop, plus lourd ; un impact par action d'Herzig.
boom(at(DROP2), 1.2, 3.5); crash(at(DROP2), 0.22, 2.5);
groove(DROP2, 44, 1.15);
pad(at(DROP2), at(44), FM, () => 0.025, () => 0.07);
ACTS.slice(1).forEach((a) => { whoosh(at(a - 0.5), BEAT * 0.5, 0.2, 500, 8000); crash(at(a), 0.08, 1); });
for (let i = 0; i < 6; i++) whoosh(at(ACTS[0] + 1.4 + i * 0.12), 0.5, 0.06, 3000, 300, (i % 2 ? 0.5 : -0.5));
whoosh(at(ACTS[1] + 0.15), BEAT, 0.16, 400, 7000);
for (let i = 0; i < 5; i++) { const t = ACTS[2] + 0.53 + i * 0.4; click(at(t), 0.16, -0.4 + i * 0.2); pluck(at(t), [72, 75, 79, 80, 84][i], 0.05, -0.4 + i * 0.2, 6); }
whoosh(at(ACTS[3]), 0.45, 0.2, 6000, 600);

// 0:31 — ralenti : demi-tempo, nappe large, une note par onglet.
for (let b = 44; b < IMPLODE; b++) { if (b % 2 === 0) kick(at(b), 0.6); if (b % 4 === 2) clap(at(b), 0.12); hat(at(b + 0.5), 0.025); }
pad(at(44), at(IMPLODE + 0.9), FM.concat([67, 72]), () => 0.04, () => 0.04);
for (let b = 44; b < IMPLODE; b += 2) b808(at(b), ROOTS[Math.floor((b - 44) / 2) % 4], BEAT * 1.8, 0.28, 1.6);
TABS.forEach((t, i) => pluck(at(t), [72, 75, 79, 84][i], 0.09, (i - 1.5) * 0.3, 3));
for (let i = 0; i < 4; i++) { boom(at(45 + i * 1.75), 0.45, 1.2); kick(at(45 + i * 1.75), 0.7); }
// Implosion : aspiration jusqu'au silence net.
riser(at(IMPLODE), at(BLACK) - at(IMPLODE) - 0.01, 0.3);
whoosh(at(IMPLODE), at(BLACK) - at(IMPLODE) - 0.01, 0.3, 8000, 100);

// 0:35 — impact final, rotation, verrouillage, la date, la dernière pulsation.
boom(at(IMPACT), 1.5, 5); kick(at(IMPACT), 1, 1.5); crash(at(IMPACT), 0.3, 3.5);
pad(at(IMPACT), at(FINAL), FM.concat([72, 75]), (t) => 0.05 * Math.exp(-(t - at(IMPACT)) * 0.25), () => 0.03);
b808(at(IMPACT), 29, BEAT * 6, 0.4, 3);
whoosh(at(IMPACT), at(LOCK) - at(IMPACT), 0.2, 6000, 400);
click(at(LOCK), 0.2); boom(at(LOCK), 0.45, 1.5); pluck(at(LOCK), 84, 0.09, 0, 2.5);
whoosh(at(LOCK + 0.5), BEAT * 1.2, 0.1, 3000, 12000);
// La date en grand : coupe sur la pulsation, « 15 » frappe, « novembre » lettre à lettre, le point vert tombe.
for (let i = 0; i < 13; i++) tick(at(DATE_LINE + i * 0.05), 0.03, (i % 3 - 1) * 0.25);
boom(at(DATE_DAY), 0.8, 2); kick(at(DATE_DAY), 0.9); kick(at(DATE_DAY + 0.08), 0.5);
for (let i = 0; i < 8; i++) { kick(at(DATE_MONTH + i * 0.08), 0.35, 0.5); tick(at(DATE_MONTH + i * 0.08), 0.04, (i % 2 ? 0.3 : -0.3)); }
pluck(at(DATE_DOT + 0.21), 84, 0.1, 0, 2); pluck(at(DATE_DOT + 0.21), 91, 0.05, 0, 2); boom(at(DATE_DOT + 0.21), 0.6, 2.5);
boom(at(PULSE), 0.9, 2.5); pluck(at(PULSE), 77, 0.1, 0, 2); pluck(at(PULSE), 89, 0.05, 0, 2);

// Nouveaux plans (en beats du film) : la visite et les stratégies sur le groove, l'exemple de nuit plus calme.
groove(NEW.folio[0], NEW.chart[1], 1, true, atN);
[NEW.folio[0], NEW.chart[0]].forEach((t) => { whoosh(atN(t - 0.5), BEAT * 0.5, 0.2, 500, 8000); crash(atN(t), 0.1, 1.2); });
for (const k of [0.75, 1.5, 2.6, 3.6, 4.6, 5, 5.8, 6.3, 7.1, 8.4, 9.5, 9.9]) { click(atN(NEW.chart[0] + k), 0.12, (k % 2) - 0.5); pluck(atN(NEW.chart[0] + k), [72, 75, 79, 84][Math.round(k * 2) % 4], 0.04, 0, 6); }
groove(NEW.strat[0], NEW.strat[1], 0.9, true, atN);
for (let i = 0; i < 40; i++) tick(atN(NEW.strat[0] + 0.5 + (i / 40) * 1.9), 0.035, (i % 3 - 1) * 0.3);
[2.6, 3.1, 3.5, 4].forEach((k, i) => pluck(atN(NEW.strat[0] + k), [72, 76, 79, 84][i], 0.07, (i - 1.5) * 0.3, 4));
// L'Accueil : groove, une note par carte d'indice, clics sur les onglets, carillon des news, accent quand Nvidia bouge.
groove(NEW.home[0], NEW.home[1], 1, true, atN);
whoosh(atN(NEW.home[0] - 0.5), BEAT * 0.5, 0.2, 500, 8000); crash(atN(NEW.home[0]), 0.1, 1.2);
for (let i = 0; i < 6; i++) pluck(atN(NEW.home[0] + 0.5 + i * 0.3), [72, 74, 76, 79, 81, 84][i], 0.05, (i - 2.5) * 0.15, 6);
[4.5, 6.8, 9.2].forEach((k) => click(atN(NEW.home[0] + k), 0.16, 0.2));
[3, 4.6, 6.2].forEach((k) => { pluck(atN(NEW.home[0] + k), 91, 0.04, 0.4, 7); pluck(atN(NEW.home[0] + k + 0.12), 88, 0.035, 0.4, 7); });
boom(atN(NEW.home[0] + 9.6), 0.4, 1.4); riser(atN(NEW.home[0] + 9.7), BEAT * 3.6, 0.08);
// Stratégies : clic sur l'idée, enregistrer.
click(atN(NEW.strat[0] + 0.7), 0.16); click(atN(NEW.strat[0] + 6.2), 0.2); pluck(atN(NEW.strat[0] + 6.3), 84, 0.08, 0, 3); pluck(atN(NEW.strat[0] + 7.4), 88, 0.06, 0, 4);
// L'indicateur se construit : le code s'écrit, les couches claquent, les chiffres tombent, le scanner balaie.
groove(NEW.build[0], NEW.build[1], 1, true, atN);
for (let i = 0; i < 26; i++) tick(atN(NEW.build[0] + 0.2 + (i / 26) * 2.4), 0.03, (i % 3 - 1) * 0.3);
[1, 1.6, 2.4, 2.9, 3.15].forEach((k, i) => { click(atN(NEW.build[0] + k), 0.12, 0); pluck(atN(NEW.build[0] + k), [72, 75, 79, 84, 87][i], 0.05, 0, 5); });
[3.6, 4, 4.4].forEach((k) => { boom(atN(NEW.build[0] + k), 0.35, 1); kick(atN(NEW.build[0] + k), 0.5); });
for (let i = 0; i < 6; i++) tick(atN(NEW.build[0] + 6.6 + i * 0.3), 0.05, (i - 2.5) * 0.15);
// Herzig t'explique, puis tu choisis : le groove continue, une note par point.
groove(NEW.explain[0], NEW.choose[1], 0.9, true, atN);
[0.4, 1.1, 1.5, 2.1, 2.7].forEach((k, i) => pluck(atN(NEW.explain[0] + k), [72, 76, 79, 81, 84][i], 0.06, 0, 4));
[0.4, 0.6, 0.8].forEach((k, i) => pluck(atN(NEW.choose[0] + k), [72, 76, 79][i], 0.05, (i - 1) * 0.3, 5));
click(atN(NEW.choose[0] + 2.3), 0.2); boom(atN(NEW.choose[0] + 2.3), 0.35, 1);
for (let i = 0; i < 4; i++) tick(atN(NEW.choose[0] + 2.9 + i * 0.4), 0.05, 0);
pluck(atN(NEW.choose[0] + 6.3), 84, 0.09, 0, 3); pluck(atN(NEW.choose[0] + 6.4), 88, 0.06, 0, 3);
// 3 h 12 : nappe sombre, une horloge, la notification.
pad(atN(NEW.night[0]), atN(NEW.night[1]), FM.map((m) => m - 12), () => 0.04, () => 0.02);
for (let b = NEW.night[0]; b < NEW.night[1]; b++) tick(atN(b), 0.05, b % 2 ? 0.3 : -0.3);
boom(atN(NEW.night[0] + 1), 0.4, 2); pluck(atN(NEW.night[0] + 2), 88, 0.09, 0, 3); pluck(atN(NEW.night[0] + 2.12), 84, 0.07, 0, 3);
// Le matin, le téléphone : demi-tempo léger, une note par bulle, le « Valider ».
for (let b = NEW.phone[0]; b < NEW.phone[1]; b++) { if (b % 2 === 0) kick(atN(b), 0.5); if (b % 4 === 2) clap(atN(b), 0.1); hat(atN(b + 0.5), 0.022); }
pad(atN(NEW.phone[0]), atN(NEW.phone[1]), DB, () => 0.03, () => 0.04);
[0.6, 3.4, 4.1, 6.8].forEach((k, i) => pluck(atN(NEW.phone[0] + k), [76, 79, 81, 84][i], 0.08, 0, 4));
click(atN(NEW.phone[0] + 8), 0.2); pluck(atN(NEW.phone[0] + 8.3), 88, 0.08, 0, 3);

// Plan final (6 s) : nappe, battement lent, un souffle à chaque tour du symbole (vidéo en boucle de 2,5 s, prise à 0,3 s).
pad(at(FINAL), LEN, FM.concat([72, 77]), (t) => 0.045 * Math.min(1, (t - at(FINAL)) / 0.8), () => 0.03);
for (let b = FINAL; b < FINAL + 12.8; b += 2) { kick(at(b), 0.45, 0.5); hat(at(b + 1), 0.02); }
for (let k = 0; k < 3; k++) { const t = at(FINAL) + 0.15 + 2.5 * k; whoosh(t, 1.1, 0.12, 400, 5000); pluck(t + 1.2, [77, 81, 84][k], 0.07, 0, 3); }
// Les notifications : un petit carillon.
for (const t of [NEW.folio[0] + 2.5, NEW.folio[0] + 4, NEW.chart[0] + 8.6, NEW.strat[0] + 5.6, NEW.night[0] + 3.1, NEW.night[0] + 3.9]) { pluck(atN(t), 91, 0.05, 0.4, 7); pluck(atN(t + 0.12), 88, 0.04, 0.4, 7); }

// Silences imposés : la demi-seconde avant Herzig, la seconde noire avant le logo, la fin coupée.
const mute = (t0, t1, fade = 0.01) => { for (let n = Math.round((t0 - fade) * SR); n < Math.min(N, Math.round(t1 * SR)); n++) { if (n < 0) continue; const k = Math.max(0, Math.min(1, (t0 - n / SR) / fade)); L[n] *= k; R[n] *= k; VL[n] *= k; VR[n] *= k; } };
const reverb = (src, dst, o) => {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => ({b: new Float32Array(d + o), i: 0, lp: 0}));
  const aps = [225, 556, 441].map((d) => ({b: new Float32Array(d + o), i: 0}));
  for (let n = 0; n < N; n++) {
    let s = 0;
    for (const c of combs) { const y = c.b[c.i]; c.lp = y * 0.7 + c.lp * 0.3; c.b[c.i] = src[n] * 0.5 + c.lp * 0.86; c.i = (c.i + 1) % c.b.length; s += y; }
    for (const a of aps) { const bb = a.b[a.i]; const y = -s + bb; a.b[a.i] = s + bb * 0.5; a.i = (a.i + 1) % a.b.length; s = y; }
    dst[n] += s * 0.1;
  }
};
mute(at(SILENCE[0]), at(SILENCE[1]), 0.02); mute(at(BLACK), at(IMPACT) - 0.002, 0.01);
reverb(VL, L, 0); reverb(VR, R, 23);
mute(at(SILENCE[0]), at(SILENCE[1]) - 0.02, 0.05); mute(at(BLACK), at(IMPACT) - 0.002, 0.03); mute(LEN - 0.4, LEN, 0.4);
let peak = 0;
for (let n = 0; n < N; n++) { L[n] = Math.tanh(L[n] * 1.25); R[n] = Math.tanh(R[n] * 1.25); peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n])); }
const g = 0.92 / peak, buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let n = 0; n < N; n++) { buf.writeInt16LE(Math.round(L[n] * g * 32767), 44 + n * 4); buf.writeInt16LE(Math.round(R[n] * g * 32767), 46 + n * 4); }
writeFileSync('public/music.wav', buf);
execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-i', 'public/music.wav', '-b:a', '256k', 'public/music.mp3'], {stdio: 'inherit'});
unlinkSync('public/music.wav');
console.log(`public/music.mp3 · ${LEN.toFixed(1)} s · 128 BPM`);
