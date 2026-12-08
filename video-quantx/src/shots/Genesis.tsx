import {useEffect, useState} from 'react';
import {AbsoluteFill, continueRender, delayRender, staticFile} from 'remotion';
import {Canvas, glowLine} from '../Canvas';
import type {Cam, V3} from '../math';
import {clamp, hit, inOutCubic, lerp, outExpo, prog, project, rng} from '../math';
import {C, FONT, G, GR} from '../theme';
import {CROSS, FLASHES, HEART, SHATTER, SPIKE} from '../timeline';

// Plans 1 à 3 : le pixel → la courbe → la courbe écrit « QuantX. » → les particules → le vortex. Un seul monde, une seule caméra.
const STEP = 24, FLAT = 12, A_I = 200, S = 640;
const green: V3[] = [], white: V3[] = [];
{
  const r = rng(11);
  let y = 0, m = 0;
  for (let i = 0; i <= A_I; i++) {
    if (i > FLAT) y += (r() - 0.46) * 38 + (i % 37 === 0 ? -90 : 0) + (i > A_I - 30 ? -9 : 0);
    m += (y - m) * 0.09;
    green.push([i * STEP, y, 0]);
    white.push([i * STEP, m, 0]);
  }
}
const A = green[A_I];
const O: V3 = [A[0] + S / 2, A[1] + S / 2, 0];
// Le mot « QuantX. » (logo officiel HD) posé dans le monde, centré sur O.
const WW = 1150, WH = WW / 5.234, LX = O[0] - WW / 2;

const at = (line: V3[], s: number): V3 => {
  const i = Math.min(line.length - 2, Math.floor(s)), f = s - i;
  return [lerp(line[i][0], line[i + 1][0], f), lerp(line[i][1], line[i + 1][1], f), 0];
};
/** Position de la pointe (indice flottant le long de la courbe) : lente, puis accélération brutale. */
const tipAt = (b: number) => {
  if (b < -18) return 0;
  if (b < -16) return FLAT * inOutCubic(prog(b, -18, -16));
  return FLAT + (A_I - FLAT) * prog(b, -16, SPIKE) ** 2.1;
};
const camAt = (b: number): Cam => {
  const s = tipAt(b), T = at(white, s);
  const chase: Cam = {x: T[0] - 430, y: T[1] + 70, z: -560, yaw: 0.66, pitch: -0.06, f: 1150};
  const d = Math.max(0, b - CROSS);
  const front: Cam = {x: O[0] + d * 6, y: O[1] - d * 3, z: -1250 + d * 26, yaw: -0.012 * d, pitch: 0.004 * d, f: 1150};
  const k = inOutCubic(prog(b, -14.4, -12.6));
  return {x: lerp(chase.x, front.x, k), y: lerp(chase.y, front.y, k), z: lerp(chase.z, front.z, k), yaw: lerp(chase.yaw, front.yaw, k), pitch: lerp(chase.pitch, front.pitch, k), f: 1150};
};

// Le logo HD (noir sur blanc) devient un calque : lettres blanches, point vert, fond transparent.
let WORD: HTMLCanvasElement | null = null;
const processWord = (img: HTMLImageElement) => {
  const c = document.createElement('canvas'); c.width = 1340; c.height = 256;
  const g = c.getContext('2d')!; g.drawImage(img, 338, 238, 1340, 256, 0, 0, 1340, 256);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255;
    const ink = clamp(0.85 * r - 1.5 * gg - 0.65 * b + 1.3), dot = clamp(2 * (gg - r));
    if (dot > ink) { px[i + 3] = dot * 255; } else { px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = ink * 255; }
  }
  g.putImageData(d, 0, 0);
  return c;
};
// Particules : échantillonnées dans les lettres (blanches) et le point (vert).
type Part = {p: V3; v: V3; w: boolean; sz: number};
const parts: Part[] = [];
const buildParts = (c: HTMLCanvasElement) => {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, r = rng(5), pts: [number, number, boolean][] = [];
  for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const i = (y * c.width + x) * 4; if (d[i + 3] > 140) pts.push([x, y, d[i] < 200]); }
  for (let i = 0; i < 2800; i++) {
    const [x, y, isDot] = pts[Math.floor(r() * pts.length)];
    const p: V3 = [LX + (x / c.width) * WW + (r() - 0.5) * 3, O[1] + WH / 2 - (y / c.height) * WH + (r() - 0.5) * 3, (r() - 0.5) * 8];
    const dx = p[0] - O[0], dy = p[1] - O[1], n = Math.hypot(dx, dy) || 1, sp = 0.35 + 1.9 * r() ** 2;
    parts.push({p, v: [(dx / n) * sp + (r() - 0.5) * 0.9, (dy / n) * sp * 1.6 + (r() - 0.5) * 0.9, (r() - 0.5) * 3], w: !isDot, sz: 0.6 + r() * 1.2});
  }
};
const partAt = (q: Part, b: number): V3 => {
  const t = Math.max(0, b - SHATTER), d = 38 * (1 - Math.exp(-t * 5)) + 9 * t;
  let x = q.p[0] + q.v[0] * d - O[0], y = q.p[1] + q.v[1] * d - O[1], z = q.p[2] + q.v[2] * d * 1.3;
  const u = prog(b, -6, 0);
  if (u > 0) {
    const k = u ** 2.3, r = Math.hypot(x, y), th = Math.atan2(y, x) + (1.2 + 2.2 / (r / 300 + 0.35)) * u ** 3 * 3.2;
    const r2 = r * (1 - k);
    x = Math.cos(th) * r2; y = Math.sin(th) * r2; z *= 1 - k;
  }
  return [O[0] + x, O[1] + y, z];
};
const dust: V3[] = [];
{ const r = rng(9); for (let i = 0; i < 520; i++) dust.push([-600 + r() * 6400, -500 + r() * 1300, -500 + r() * 1200]); }

const draw = (b: number, word: HTMLCanvasElement | null) => (ctx: CanvasRenderingContext2D, W: number, H: number) => {
  const cam = camAt(b), prev = camAt(b - 0.05);
  const P = (p: V3, c = cam) => project(c, W, H, p);
  ctx.globalCompositeOperation = 'lighter';
  const s = tipAt(b), chaseK = 1 - inOutCubic(prog(b, -14.4, -12.6));
  const lineOn = b < SHATTER + 0.2;

  // Poussière en suspension : traînées dans le sens du mouvement de la caméra (vitesse).
  if (b > -17 && chaseK > 0) {
    for (const d of dust) {
      const a = P(d), z = P(d, prev);
      if (!a || !z) continue;
      const al = Math.min(0.5, 30 / a.z) * chaseK;
      ctx.strokeStyle = `rgba(200, 255, 225, ${al})`; ctx.lineWidth = Math.max(0.6, a.s * 2);
      ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(a.x, a.y); ctx.stroke();
    }
    // Lignes de prix horizontales, très discrètes, pour la perspective.
    const T = at(white, s);
    for (let k = -3; k <= 5; k++) {
      const pts = [] as {x: number; y: number}[];
      for (let x = T[0] - 1600; x <= T[0] + 2600; x += 200) { const q = P([x, k * 160, 0]); if (q) pts.push(q); }
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.045 * chaseK})`; ctx.lineWidth = 1;
      ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
    }
  }

  // Le pixel qui bat au rythme du cœur.
  const beat = HEART.reduce((v, h) => v + hit(b, h, 5) + 0.55 * hit(b, h + 0.32, 6), 0);
  const tip = P(at(green, s));
  if (tip && b < -13) {
    const r0 = 2.2 + beat * 2.5, halo = 26 + beat * 60;
    const g = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, halo);
    g.addColorStop(0, `rgba(${GR}, ${0.35 + beat * 0.5})`); g.addColorStop(1, `rgba(${GR}, 0)`);
    ctx.fillStyle = g; ctx.fillRect(tip.x - halo, tip.y - halo, halo * 2, halo * 2);
    ctx.fillStyle = `rgba(230, 255, 240, ${Math.min(1, 0.55 + beat)})`;
    ctx.beginPath(); ctx.arc(tip.x, tip.y, r0, 0, Math.PI * 2); ctx.fill();
  }

  if (lineOn) {
    const fade = 1 - prog(b, SHATTER, SHATTER + 0.2);
    // Traînées : la courbe verte (le prix) et la moyenne blanche, plus anciennes = plus pâles.
    const trail = (line: V3[], rgb: string, w: number, a0: number) => {
      const n = Math.floor(s);
      for (let i = Math.max(0, n - 140); i < n + 1; i++) {
        const p0 = P(at(line, i)), p1 = P(at(line, Math.min(s, i + 1)));
        if (!p0 || !p1) continue;
        const age = s - i, al = Math.max(0.12, Math.exp(-age / 55)) * a0 * fade * (1 - prog(b, CROSS + 0.4, CROSS + 1.6));
        glowLine(ctx, [p0, p1], w * Math.min(2.2, p0.s * 1.4 + 0.4), al, rgb);
      }
    };
    if (b >= -18) { trail(white, '255, 255, 255', 0.9, 0.55); trail(green, GR, 2.4, 1); }
    // La courbe s'envole vers le début du mot, puis l'écrit de gauche à droite : « QuantX. » se révèle derrière la pointe.
    const sp = outExpo(prog(b, SPIKE, CROSS)), wr = inOutCubic(prog(b, CROSS, CROSS + 1.1)), tipX = LX + WW * wr;
    const BY = O[1] - WH / 2 - 26, Lp: V3 = [LX - 30, BY, 0];
    if (sp > 0) {
      const end: V3 = wr > 0 ? [tipX, BY, 0] : [lerp(A[0], Lp[0], sp), lerp(A[1], Lp[1], sp), 0];
      const pts = [A, ...(wr > 0 ? [Lp] : []), end].map((q) => P(q)).filter(Boolean) as {x: number; y: number}[];
      glowLine(ctx, pts, 4, fade * (1 - prog(b, CROSS + 1.1, CROSS + 1.8)), GR);
      const t = P(end);
      if (t && wr < 1) { const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, 70); g.addColorStop(0, 'rgba(235,255,244,0.95)'); g.addColorStop(0.3, `rgba(${GR},0.5)`); g.addColorStop(1, `rgba(${GR},0)`); ctx.fillStyle = g; ctx.fillRect(t.x - 70, t.y - 70, 140, 140); }
    }
    if (word && wr > 0) {
      const tl = P([LX, O[1] + WH / 2, 0]), br = P([LX + WW, O[1] - WH / 2, 0]);
      if (tl && br) {
        const w = (br.x - tl.x) * wr, h = br.y - tl.y, a = fade * (1 + hit(b, SHATTER, 8));
        ctx.save(); ctx.globalAlpha = 0.55 * Math.min(1, a) * (0.8 + 0.2 * Math.sin(b * 6)); ctx.filter = 'blur(18px)';
        ctx.drawImage(word, 0, 0, word.width * wr, word.height, tl.x, tl.y, w, h); ctx.restore();
        ctx.save(); ctx.globalAlpha = Math.min(1, a); ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(word, 0, 0, word.width * wr, word.height, tl.x, tl.y, w, h); ctx.restore();
      }
    }
  }

  // Les particules : figées au ralenti, profondeur de champ, puis aspirées dans le vortex.
  if (b >= SHATTER) {
    const focus = project(cam, W, H, O)?.z ?? 1250, u = prog(b, -6, 0);
    for (const q of parts) {
      const a = P(partAt(q, b));
      if (!a) continue;
      const dz = Math.abs(a.z - focus), rad = clamp(q.sz * (1 + dz * 0.011), 0.6, 9), al = (0.95 / (1 + dz * 0.018)) * (1 + u);
      const rgb = q.w ? '255, 255, 255' : GR;
      if (u > 0.05) {
        const z = P(partAt(q, b - 0.07));
        if (z) { ctx.strokeStyle = `rgba(${rgb}, ${0.5 * al})`; ctx.lineWidth = rad; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(a.x, a.y); ctx.stroke(); }
      }
      ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, al)})`;
      ctx.beginPath(); ctx.arc(a.x, a.y, rad, 0, Math.PI * 2); ctx.fill();
    }
    // Le cœur du vortex se charge.
    const o = P(O);
    if (o && u > 0) {
      const R = 30 + 260 * u ** 3;
      const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, R);
      g.addColorStop(0, `rgba(230, 255, 240, ${0.9 * u ** 2})`); g.addColorStop(0.3, `rgba(${GR}, ${0.5 * u ** 2})`); g.addColorStop(1, `rgba(${GR}, 0)`);
      ctx.fillStyle = g; ctx.fillRect(o.x - R, o.y - R, R * 2, R * 2);
    }
  }
};

/** Images stroboscopiques sur le roulement de caisse claire. */
const FLASH_CARDS = [
  {big: 'NVDA', small: '+3,21 %'},
  {candles: true},
  {big: '98 412,50', small: 'BTC · EUR'},
  {grid: true},
  {big: 'TSLA', small: '+5,74 %'},
  {candles: true},
  {big: '+4,82 %', small: 'Portefeuille'},
  {white: true},
] as const;
const Flash = ({b}: {b: number}) => {
  const i = FLASHES.findIndex((f) => b >= f && b < f + 0.1);
  if (i < 0) return null;
  const c = FLASH_CARDS[i] as {big?: string; small?: string; candles?: boolean; grid?: boolean; white?: boolean};
  if (c.white) return <AbsoluteFill style={{background: '#eafff3'}} />;
  const r = rng(i * 13 + 1);
  return (
    <AbsoluteFill style={{background: '#000', alignItems: 'center', justifyContent: 'center', fontFamily: FONT.ui, color: C.text}}>
      {c.big && (
        <div style={{textAlign: 'center', transform: `scale(${1.04 + i * 0.02})`}}>
          <div style={{fontSize: 230, fontWeight: 600, letterSpacing: '-0.05em', fontVariantNumeric: 'tabular-nums', color: i % 2 ? G : '#fff', lineHeight: 1}}>{c.big}</div>
          <div style={{fontSize: 44, marginTop: 24, color: i % 2 ? '#fff' : G, fontWeight: 500}}>{c.small}</div>
        </div>
      )}
      {c.candles && (
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
          {Array.from({length: 22}, (_, k) => {
            const up = r() > 0.38, h = 120 + r() * 380, y = 540 - h / 2 + (r() - 0.5) * 300 - k * 6, x = 80 + k * 82;
            return <g key={k}><line x1={x + 22} x2={x + 22} y1={y - 60} y2={y + h + 60} stroke={up ? G : '#fff'} strokeWidth={4} /><rect x={x} y={y} width={44} height={h} fill={up ? G : 'none'} stroke={up ? G : '#fff'} strokeWidth={4} /></g>;
          })}
        </svg>
      )}
      {c.grid && (
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '18px 60px', fontFamily: FONT.mono, fontSize: 40, fontVariantNumeric: 'tabular-nums'}}>
          {Array.from({length: 36}, (_, k) => { const v = (r() - 0.35) * 9; return <span key={k} style={{color: v > 0 ? G : '#fff'}}>{(v > 0 ? '+' : '') + v.toFixed(2).replace('.', ',')}</span>; })}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const Genesis = ({b}: {b: number}) => {
  const [word, setWord] = useState<HTMLCanvasElement | null>(WORD);
  const [handle] = useState(() => (WORD ? null : delayRender('logo QuantX')));
  useEffect(() => {
    if (WORD) return;
    const img = new Image();
    img.onload = () => { WORD = processWord(img); buildParts(WORD); setWord(WORD); if (handle !== null) continueRender(handle); };
    img.src = staticFile('brand/quantx-logo-hd.png');
  }, [handle]);
  const q = prog(b, -10, -9), out = prog(b, -6.6, -5.9);
  return (
    <AbsoluteFill style={{background: C.bg}}>
      <Canvas draw={draw(b, word)} bloom={0.85} bloomPx={16} />
      {b > -10 && out < 1 && (
        <AbsoluteFill style={{alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 150}}>
          <div style={{fontFamily: FONT.ui, fontWeight: 400, fontSize: 46, color: '#fff', letterSpacing: `${lerp(0.32, 0.04, outExpo(q))}em`, opacity: q * (1 - out), filter: `blur(${(1 - q) * 10 + out * 14}px)`}}>
            Et si le marché devenait lisible ?
          </div>
        </AbsoluteFill>
      )}
      <Flash b={b} />
    </AbsoluteFill>
  );
};
