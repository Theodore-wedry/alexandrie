import type {CSSProperties, ReactNode} from 'react';
import {Img, OffthreadVideo, Sequence, staticFile} from 'remotion';
import {fmt, noise, outExpo, prog, rng} from './math';
import {VERT} from './vertical';
import {C, FONT, G, GR} from './theme';

// Morceaux d'interface QuantX (d'après les maquettes de QuantX-pack), réutilisés par plusieurs plans.
export const Logo = ({s, size = 36}: {s: string; size?: number}) => (
  <Img src={staticFile(`logos/${s}.svg`)} style={{width: size, height: size, borderRadius: '50%', flex: 'none', display: 'block'}} />
);
export const Wordmark = ({h = 26, style}: {h?: number; style?: CSSProperties}) => (
  <Img src={staticFile('logos/quantx-logo-white.png')} style={{height: h, width: (h * 581) / 112, display: 'block', ...style}} />
);
export const glass: CSSProperties = {
  background: 'rgba(20, 21, 23, 0.74)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 24,
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 30px 80px rgba(0,0,0,0.55)', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums', overflow: 'hidden',
};
export const Pct = ({v, size = 15}: {v: number; size?: number}) => (
  <span style={{color: v >= 0 ? G : C.muted, fontWeight: 500, fontSize: size}}>{(v >= 0 ? '+' : '−') + fmt(Math.abs(v))} %</span>
);
/** Prix qui frémit en direct (déterministe). */
export const live = (p: number, b: number, seed: number, amp = 0.0012) => p * (1 + noise(b * 2.2 + seed * 7.3) * amp);

export const ASSETS = [
  {s: 'btc', n: 'Bitcoin', t: 'BTC', p: 98412.5, c: 2.84},
  {s: 'nvda', n: 'Nvidia', t: 'NVDA', p: 142.38, c: 3.21},
  {s: 'tsla', n: 'Tesla', t: 'TSLA', p: 251.12, c: 5.74},
  {s: 'aapl', n: 'Apple', t: 'AAPL', p: 226.4, c: 0.92},
  {s: 'eth', n: 'Ethereum', t: 'ETH', p: 3412.08, c: -1.08},
  {s: 'msft', n: 'Microsoft', t: 'MSFT', p: 418.3, c: 0.41},
];

export const Spark = ({seed, up, w = 90, h = 30}: {seed: number; up: boolean; w?: number; h?: number}) => {
  const r = rng(seed); let y = 0; const ys = Array.from({length: 24}, () => (y += (r() - (up ? 0.4 : 0.6)) * 1));
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const d = ys.map((v, i) => `${i ? 'L' : 'M'}${(i / 23) * w},${h - ((v - lo) / (hi - lo || 1)) * h}`).join('');
  return <svg width={w} height={h} style={{display: 'block', overflow: 'visible'}}><path d={d} fill="none" stroke={up ? G : C.muted} strokeWidth={2} strokeLinejoin="round" /></svg>;
};

/** Bougies + courbe : r = graine, n bougies, couleur de hausse verte, baisse blanche. */
export const candles = (seed: number, n: number, drift = 0.1) => {
  const r = rng(seed); let p = 100;
  return Array.from({length: n}, (_, i) => {
    const o = p, c = (p += (r() - 0.5 + drift) * 4 + Math.sin(i / 5) * 1.2);
    return {o, c, h: Math.max(o, c) + r() * 2.2, l: Math.min(o, c) - r() * 2.2};
  });
};
export const CandleChart = ({w, h, seed, n, upTo = n, glow = true}: {w: number; h: number; seed: number; n: number; upTo?: number; glow?: boolean}) => {
  const cs = candles(seed, n);
  const lo = Math.min(...cs.map((c) => c.l)), hi = Math.max(...cs.map((c) => c.h));
  const Y = (v: number) => h - ((v - lo) / (hi - lo)) * h, cw = w / n;
  return (
    <svg width={w} height={h} style={{display: 'block', overflow: 'visible'}}>
      {[0.25, 0.5, 0.75].map((k) => <line key={k} x1={0} x2={w} y1={h * k} y2={h * k} stroke="rgba(255,255,255,0.05)" />)}
      {cs.slice(0, Math.ceil(upTo)).map((c, i) => {
        const up = c.c >= c.o, x = i * cw + cw / 2;
        return (
          <g key={i} opacity={Math.min(1, upTo - i)}>
            <line x1={x} x2={x} y1={Y(c.h)} y2={Y(c.l)} stroke={up ? G : 'rgba(255,255,255,0.55)'} strokeWidth={1.4} />
            <rect x={x - cw * 0.32} y={Y(Math.max(c.o, c.c))} width={cw * 0.64} height={Math.max(1.5, Math.abs(Y(c.o) - Y(c.c)))} rx={1.5} fill={up ? G : 'rgba(255,255,255,0.2)'} stroke={up ? G : 'rgba(255,255,255,0.6)'} strokeWidth={1} />
          </g>
        );
      })}
      {glow && <path d={cs.slice(0, Math.ceil(upTo)).map((c, i) => `${i ? 'L' : 'M'}${i * cw + cw / 2},${Y(c.c)}`).join('')} fill="none" stroke={`rgba(${GR},0.35)`} strokeWidth={6} style={{filter: 'blur(6px)'}} />}
    </svg>
  );
};

export const Tabs = ({items, active, glow = []}: {items: ReactNode[]; active: number; glow?: number[]}) => (
  <div style={{display: 'flex', gap: 4, background: '#161618', padding: 4, borderRadius: 999}}>
    {items.map((t, i) => (
      <div key={i} style={{padding: '9px 17px', borderRadius: 999, fontSize: 14, fontWeight: i === active ? 600 : 500, background: i === active ? '#F4F4F5' : 'transparent', color: i === active ? '#0B0B0C' : C.muted,
        boxShadow: glow[i] ? `0 0 ${30 * glow[i]}px rgba(${GR}, ${0.8 * glow[i]})` : undefined}}>{t}</div>
    ))}
  </div>
);
export const Dot = () => <span style={{color: G}}>.</span>;

/** Pastille d'Herzig : un orbe vert (version interface). */
export const MiniOrb = ({size = 44, b = 0}: {size?: number; b?: number}) => (
  <div style={{width: size, height: size, borderRadius: '50%', flex: 'none', transform: `scale(${1 + 0.04 * Math.sin(b * 1.6)})`,
    background: `radial-gradient(circle at 35% 30%, #eafff3 0%, ${G} 28%, #00733b 70%, #002a15 100%)`, boxShadow: `0 0 ${size * 0.6}px rgba(${GR},0.55)`}} />
);

/**
 * Le symbole d'Alexandrie qui tourne : la vidéo fournie par Théodore, jouée telle quelle, passée en blanc sur noir.
 * width = largeur du symbole au repos ; il déborde en hauteur pendant la rotation. from = image du film où la vidéo démarre.
 */
export const SymbolSpin = ({width, from, startAt = 0.3, style}: {width: number; from: number; startAt?: number; style?: CSSProperties}) => {
  const vw = (width * 1920) / 780, vh = (vw * 1080) / 1920;
  return (
    <div style={{position: 'relative', width, height: width * 0.56, flex: 'none', ...style}}>
      {/* Les fils deviennent blancs et le fond blanc de la vidéo transparent (alpha = encre) : aucun cadre, sur n'importe quel fond. */}
      <svg width={0} height={0} style={{position: 'absolute'}}><filter id="sym-alpha" colorInterpolationFilters="sRGB"><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -0.5 -0.5 -0.5 0 1.5" /></filter></svg>
      {/* Cadre juste assez grand pour la rotation : la vidéo ne recouvre jamais ce qui est autour. */}
      <div style={{position: 'absolute', left: -width * 0.1, top: width * 0.28 - width * 0.5, width: width * 1.2, height: width, overflow: 'hidden'}}>
        <Sequence from={from} layout="none">
          <OffthreadVideo src={staticFile('brand/symbole-rotation.mp4')} startFrom={Math.round(startAt * 60)} muted
            style={{position: 'absolute', left: width * 0.6 - vw / 2, top: width * 0.5 - vh / 2, width: vw, height: vh, maxWidth: 'none', filter: 'url(#sym-alpha)'}} />
        </Sequence>
      </div>
    </div>
  );
};
/** Légende en bas à gauche, qui monte d'un masque puis repart. */
export const Caption = ({b, at, dur = 3, children}: {b: number; at: number; dur?: number; children: ReactNode}) => {
  const k = outExpo(prog(b, at, at + 0.25)), out = prog(b, at + dur - 0.25, at + dur);
  if (k <= 0 || out >= 1) return null;
  // Version verticale : la légende est rendue en gros sous l'image (voir Vertical.tsx), pas dans le cadre 16:9.
  if (VERT.on) { VERT.captions.push({node: children, k, out}); return null; }
  return (
    <div style={{position: 'absolute', left: 150, bottom: 120, overflow: 'hidden', paddingBottom: 8, zIndex: 5}}>
      <div style={{fontFamily: FONT.ui, fontSize: 68, fontWeight: 600, letterSpacing: '-0.035em', color: '#fff', transform: `translateY(${(1 - k) * 100 + out * -100}%)`, opacity: 1 - out}}>{children}</div>
    </div>
  );
};

/** Notification façon téléphone qui glisse depuis la droite (pile : index 0 en haut). */
export const Toast = ({b, at, i = 0, title, children, until = 4, x = 1380, y = 70}: {b: number; at: number; i?: number; title: string; children: ReactNode; until?: number; x?: number; y?: number}) => {
  const k = outExpo(prog(b, at, at + 0.35)), out = prog(b, at + until, at + until + 0.3);
  if (k <= 0 || out >= 1) return null;
  return (
    <div style={{...glass, position: 'absolute', left: x, top: y + i * 112, width: 470, padding: '16px 20px', boxSizing: 'border-box', borderRadius: 22, transform: `translateX(${(1 - k) * 520 + out * 520}px)`, zIndex: 6, background: 'rgba(28,29,32,0.92)'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', fontSize: 14, color: C.muted}}><span style={{fontWeight: 600, color: '#d4d4d8'}}>{title}</span><span>maintenant</span></div>
      <div style={{fontSize: 18, marginTop: 5, lineHeight: 1.35}}>{children}</div>
    </div>
  );
};

/**
 * « QuantX. » en haute définition (fichier officiel 2000 px, noir sur blanc) : les lettres passent en blanc,
 * le point garde son vert. Deux calques filtrés, pour que le fond blanc disparaisse sans redessiner le logo.
 */
const HD = {w: 2000, h: 772, x0: 338, x1: 1678, y0: 238, y1: 494};
export const hdRatio = (HD.x1 - HD.x0) / (HD.y1 - HD.y0);
export const HDWordmark = ({h, style}: {h: number; style?: CSSProperties}) => {
  const k = h / (HD.y1 - HD.y0), img: CSSProperties = {position: 'absolute', left: -HD.x0 * k, top: -HD.y0 * k, width: HD.w * k, height: HD.h * k, maxWidth: 'none'};
  return (
    <div style={{position: 'relative', width: (HD.x1 - HD.x0) * k, height: h, overflow: 'hidden', ...style}}>
      <svg width={0} height={0} style={{position: 'absolute'}}>
        <filter id="qx-ink" colorInterpolationFilters="sRGB"><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.85 -1.5 -0.65 1.3 0" /></filter>
        <filter id="qx-dot" colorInterpolationFilters="sRGB"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -2 2 0 0 0" /></filter>
      </svg>
      <Img src={staticFile('brand/quantx-logo-hd.png')} style={{...img, filter: 'url(#qx-ink)'}} />
      <Img src={staticFile('brand/quantx-logo-hd.png')} style={{...img, filter: 'url(#qx-dot)'}} />
    </div>
  );
};
