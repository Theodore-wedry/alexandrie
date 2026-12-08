import type {CSSProperties, ReactNode} from 'react';
import {AbsoluteFill} from 'remotion';
import {Canvas} from '../Canvas';
import {DirBlur} from '../fx';
import {clamp, fmt, hit, inCubic, inOutCubic, inOutQuint, lerp, noise, outBack, outCubic, outExpo, prog, rng} from '../math';
import {C, G, GR} from '../theme';
import {LOCKS, ORBIT} from '../timeline';
import {ASSETS, CandleChart, Dot, glass, live, Logo, Pct, Spark, SymbolSpin, Tabs, Wordmark} from '../ui';

// Plan 4 : le vortex explose, les particules s'emboîtent en panneaux, orbite, plongée dans la carte du marché.
const PERSP = 1700;
type Panel = {x: number; y: number; w: number; h: number; z: number};
const PANELS: Panel[] = [
  {x: -720, y: -410, w: 1440, h: 64, z: 0}, // en-tête
  {x: -720, y: -326, w: 880, h: 456, z: 30}, // graphique
  {x: 180, y: -326, w: 540, h: 400, z: 90}, // actifs
  {x: -720, y: 150, w: 600, h: 260, z: 0}, // carte du marché
  {x: -100, y: 150, w: 420, h: 260, z: 50}, // portefeuille
  {x: 340, y: 94, w: 380, h: 316, z: 130}, // Herzig
];
const MAP = PANELS[3], MX = MAP.x + MAP.w / 2, MY = MAP.y + MAP.h / 2;

/** Pose de la caméra (en degrés / px) : approche, orbite à 360° avec rampe de vitesse, plongée. */
const pose = (b: number) => {
  const orb = inOutQuint(prog(b, ORBIT[0], ORBIT[1])), dive = inCubic(prog(b, 6.5, 8));
  const yaw = lerp(-24, -14, outCubic(prog(b, 0, 3.5))) + 360 * orb + 14 * inOutCubic(prog(b, 6.5, 7.6));
  return {yaw, pitch: lerp(9, 5, prog(b, 0, 6.5)) * (1 - inOutCubic(prog(b, 6.5, 7.6))), tz: lerp(-260, 0, outCubic(prog(b, 0, 3.5))) + 1560 * dive, k: inOutCubic(prog(b, 6.5, 7.4))};
};
const toScreen = (b: number, x: number, y: number, z: number) => {
  const {yaw, pitch, tz, k} = pose(b), a = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  x -= MX * k; y -= MY * k;
  const x1 = x * Math.cos(a) + z * Math.sin(a), z1 = -x * Math.sin(a) + z * Math.cos(a);
  const y1 = y * Math.cos(p) - z1 * Math.sin(p), z2 = y * Math.sin(p) + z1 * Math.cos(p) + tz;
  const s = PERSP / (PERSP - z2);
  return {x: 960 + x1 * s, y: 540 + y1 * s, s};
};

// Particules : chacune appartient à un panneau et vise un point de son contour (ou de sa surface).
type Q = {i: number; tx: number; ty: number; bx: number; by: number; w: boolean};
const QS: Q[] = [];
{
  const r = rng(21);
  PANELS.forEach((p, i) => {
    for (let j = 0; j < 380; j++) {
      let tx: number, ty: number;
      if (j % 5 < 3) { const u = r() * 2 * (p.w + p.h); tx = u < p.w ? p.x + u : u < p.w + p.h ? p.x + p.w : u < 2 * p.w + p.h ? p.x + (u - p.w - p.h) : p.x; ty = u < p.w ? p.y : u < p.w + p.h ? p.y + (u - p.w) : u < 2 * p.w + p.h ? p.y + p.h : p.y + (u - 2 * p.w - p.h); }
      else { tx = p.x + r() * p.w; ty = p.y + r() * p.h; }
      const a = r() * Math.PI * 2, d = 250 + 750 * Math.sqrt(r());
      QS.push({i, tx, ty, bx: 960 + Math.cos(a) * d * 1.5, by: 540 + Math.sin(a) * d, w: r() < 0.15});
    }
  });
}
const drawParticles = (b: number) => (ctx: CanvasRenderingContext2D) => {
  ctx.globalCompositeOperation = 'lighter';
  const burst = outExpo(prog(b, 0, 0.45));
  for (const q of QS) {
    const L = LOCKS[q.i], go = inCubic(prog(b, L - 0.5, L));
    if (b > L + 0.05) continue;
    const drift = Math.max(0, b - 0.45) * 14;
    const sx = lerp(960, q.bx + noise(q.tx * 0.01 + b) * drift, burst), sy = lerp(540, q.by + noise(q.ty * 0.01 + b) * drift, burst);
    const t = toScreen(b, q.tx, q.ty, PANELS[q.i].z);
    const x = lerp(sx, t.x, go), y = lerp(sy, t.y, go);
    const rgb = q.w ? '255,255,255' : GR, al = 0.85;
    if (go > 0 && go < 1 || burst < 1) {
      const pg = inCubic(prog(b - 0.05, L - 0.5, L)), pb = outExpo(prog(b - 0.05, 0, 0.45));
      const px = go > 0 ? lerp(lerp(960, q.bx, pb), t.x, pg) : lerp(960, q.bx, pb), py = go > 0 ? lerp(lerp(540, q.by, pb), t.y, pg) : lerp(540, q.by, pb);
      ctx.strokeStyle = `rgba(${rgb}, ${al * 0.5})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.fillStyle = `rgba(${rgb}, ${al})`; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  // Le flash central du drop.
  const f = hit(b, 0, 5);
  if (f > 0.01) {
    const R = 200 + 1200 * (1 - f);
    const g = ctx.createRadialGradient(960, 540, 0, 960, 540, R);
    g.addColorStop(0, `rgba(235,255,244,${f})`); g.addColorStop(0.4, `rgba(${GR},${0.5 * f})`); g.addColorStop(1, `rgba(${GR},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);
  }
};

const Card = ({p, i, b, children, style}: {p: Panel; i: number; b: number; children: ReactNode; style?: CSSProperties}) => {
  const L = LOCKS[i], k = prog(b, L, L + 0.14), flash = hit(b, L, 6);
  if (b < L) return null;
  const face: CSSProperties = {position: 'absolute', inset: 0, backfaceVisibility: 'hidden'};
  return (
    <div style={{position: 'absolute', left: 960 + p.x, top: 540 + p.y, width: p.w, height: p.h, transformStyle: 'preserve-3d', transform: `translateZ(${p.z}px) scale(${lerp(1.07, 1, outBack(k))})`, opacity: k}}>
      <div style={{...face, ...glass, boxShadow: `${glass.boxShadow}, 0 0 ${60 * flash}px rgba(${GR}, ${0.9 * flash})`, borderColor: flash > 0.05 ? `rgba(${GR}, ${0.3 + 0.7 * flash})` : 'rgba(255,255,255,0.10)', ...style}}>{children}</div>
      <div style={{...face, transform: 'rotateY(180deg)', borderRadius: 24, background: 'rgba(14, 26, 19, 0.55)', border: `1px solid rgba(${GR}, 0.35)`, boxShadow: `inset 0 0 60px rgba(${GR},0.18)`}} />
    </div>
  );
};

const Header = () => (
  <div style={{display: 'flex', alignItems: 'center', height: '100%', padding: '0 18px', gap: 16}}>
    <Wordmark h={24} />
    <span style={{fontSize: 12, color: C.muted, border: '1px solid rgba(255,255,255,0.14)', padding: '3px 9px', borderRadius: 999}}>Version test</span>
    <div style={{flex: 1, display: 'flex', justifyContent: 'center'}}><Tabs items={['Accueil', 'Portefeuille', 'Graphiques', 'Stratégies', <>Herzig<Dot /></>]} active={0} /></div>
    <div style={{background: '#161618', borderRadius: 999, padding: '9px 16px', fontSize: 14, fontWeight: 600, display: 'flex', gap: 10}}>48 362,57 € <Pct v={4.82} size={13} /></div>
  </div>
);
const ChartPanel = ({b}: {b: number}) => {
  const n = 46, upTo = lerp(30, n, outCubic(prog(b, LOCKS[1], LOCKS[1] + 3)));
  return (
    <div style={{padding: 26, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column'}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
        <Logo s="btc" size={40} />
        <div><div style={{fontSize: 15, color: C.muted}}>Bitcoin · BTC</div><div style={{fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em'}}>{fmt(live(98412.5, b, 1) + 60 * prog(b, 1.25, 6))} €</div></div>
        <div style={{marginLeft: 12, marginTop: 22}}><Pct v={2.84 + noise(b * 3) * 0.04} size={17} /></div>
        <div style={{marginLeft: 'auto'}}><Tabs items={['1J', '1S', '1M', '1A']} active={1} /></div>
      </div>
      <div style={{flex: 1, marginTop: 18}}><CandleChart w={828} h={300} seed={4} n={n} upTo={upTo} /></div>
    </div>
  );
};
const AssetsPanel = ({b}: {b: number}) => (
  <div style={{padding: '22px 24px'}}>
    <div style={{fontSize: 20, fontWeight: 600, marginBottom: 10}}>Populaires</div>
    {ASSETS.map((a, i) => (
      <div key={a.s} style={{display: 'flex', alignItems: 'center', gap: 12, height: 56, borderTop: i ? '1px solid rgba(255,255,255,0.05)' : undefined}}>
        <Logo s={a.s} size={34} />
        <div style={{width: 120}}><div style={{fontSize: 15, fontWeight: 600}}>{a.n}</div><div style={{fontSize: 12, color: C.muted}}>{a.t}</div></div>
        <Spark seed={i + 3} up={a.c >= 0} />
        <div style={{marginLeft: 'auto', textAlign: 'right'}}><div style={{fontSize: 15, fontWeight: 600}}>{fmt(live(a.p, b, i))} €</div><Pct v={a.c + noise(b * 2 + i) * 0.05} size={12} /></div>
      </div>
    ))}
  </div>
);
export const MAP_TILES = [
  {g: 'Tech', items: [['NVDA', 3.2, 2], ['AAPL', 0.9, 1], ['MSFT', 0.4, 1], ['META', 1.6, 1]]},
  {g: 'Crypto', items: [['BTC', 2.8, 2], ['ETH', -1.1, 1], ['SOL', 4.3, 1]]},
  {g: 'ETF', items: [['MSCI World', 0.7, 2], ['S&P 500', 0.5, 1], ['Nasdaq', 1.2, 1]]},
] as const;
export const MarketMap = ({b, pad = 22, title = true}: {b: number; pad?: number; title?: boolean}) => (
  <div style={{padding: pad, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column'}}>
    {title && <div style={{fontSize: 18, fontWeight: 600, marginBottom: 12}}>Carte du marché</div>}
    <div style={{flex: 1, display: 'flex', gap: 6}}>
      {MAP_TILES.map((d) => (
        <div key={d.g} style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 6}}>
          <div style={{fontSize: 11, color: C.muted, letterSpacing: '0.04em'}}>{d.g}</div>
          <div style={{flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gridAutoRows: '1fr', gap: 4}}>
            {d.items.map(([t, v, span], j) => {
              const vv = v + noise(b * 1.5 + j * 3 + t.length) * 0.3;
              return (
                <div key={t} style={{gridColumn: span === 2 ? 'span 2' : undefined, borderRadius: 8, background: vv > 0 ? `rgba(${GR}, ${clamp(0.18 + vv * 0.12, 0.18, 0.7)})` : 'rgba(255,255,255,0.07)', padding: 8, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end'}}>
                  <div style={{fontSize: 12, fontWeight: 600}}>{t}</div>
                  <div style={{fontSize: 11, opacity: 0.85}}>{(vv >= 0 ? '+' : '−') + fmt(Math.abs(vv), 1)} %</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  </div>
);
const Folio = ({b}: {b: number}) => {
  const v = lerp(40000, 48362.57, outCubic(prog(b, LOCKS[4], LOCKS[4] + 2)));
  return (
    <div style={{padding: 24}}>
      <div style={{fontSize: 14, color: C.muted}}>Portefeuille démo</div>
      <div style={{fontSize: 46, fontWeight: 600, letterSpacing: '-0.04em', marginTop: 6}}>{fmt(v)} €</div>
      <Pct v={4.82 * prog(b, LOCKS[4], LOCKS[4] + 2)} size={16} />
      <div style={{marginTop: 18}}><Spark seed={12} up w={370} h={70} /></div>
    </div>
  );
};
const HerzigCard = ({b}: {b: number}) => (
  <div style={{padding: 24}}>
    <div style={{display: 'flex', alignItems: 'center', gap: 12}}><SymbolSpin width={62} from={0} /><div style={{fontSize: 20, fontWeight: 600}}>Herzig<Dot /></div></div>
    <div style={{fontSize: 17, lineHeight: 1.45, marginTop: 18, color: '#e4e4e7'}}>Le bitcoin passe 98 000 €. La hausse vient surtout des flux vers les ETF.</div>
    <div style={{marginTop: 18, display: 'flex', gap: 8}}>
      {['Pourquoi ?', 'Mes actifs'].map((t) => <span key={t} style={{fontSize: 13, padding: '7px 13px', borderRadius: 999, background: '#1E1E21', color: C.muted}}>{t}</span>)}
    </div>
    <div style={{position: 'absolute', right: 20, top: 26, fontSize: 11, color: G, border: `1px solid rgba(${GR},0.4)`, borderRadius: 999, padding: '3px 9px'}}>Mode démo</div>
  </div>
);

export const Terminal = ({b}: {b: number}) => {
  const {yaw, pitch, tz, k} = pose(b), speed = Math.abs(pose(b + 0.02).yaw - yaw) / 0.02;
  const fadeOut = prog(b, 7.55, 8);
  return (
    <AbsoluteFill style={{background: C.bg, opacity: 1 - fadeOut}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 55% 45% at 50% 55%, rgba(${GR}, ${0.16 * prog(b, 0, 1)}) 0%, transparent 70%)`}} />
      <DirBlur x={Math.min(26, speed * 0.09)} style={{position: 'absolute', inset: 0}}>
        <AbsoluteFill style={{perspective: PERSP, perspectiveOrigin: '50% 50%'}}>
          <AbsoluteFill style={{transformStyle: 'preserve-3d', transform: `translateZ(${tz}px) rotateX(${pitch}deg) rotateY(${yaw}deg) translate3d(${-MX * k}px, ${-MY * k}px, 0)`}}>
            <Card p={PANELS[0]} i={0} b={b}><Header /></Card>
            <Card p={PANELS[1]} i={1} b={b}><ChartPanel b={b} /></Card>
            <Card p={PANELS[2]} i={2} b={b}><AssetsPanel b={b} /></Card>
            <Card p={PANELS[3]} i={3} b={b}><MarketMap b={b} /></Card>
            <Card p={PANELS[4]} i={4} b={b}><Folio b={b} /></Card>
            <Card p={PANELS[5]} i={5} b={b}><HerzigCard b={b} /></Card>
          </AbsoluteFill>
        </AbsoluteFill>
      </DirBlur>
      <Canvas draw={drawParticles(b)} bloom={0.7} bloomPx={12} />
    </AbsoluteFill>
  );
};
