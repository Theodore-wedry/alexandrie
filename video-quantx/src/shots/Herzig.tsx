import type {ReactNode} from 'react';
import {AbsoluteFill} from 'remotion';
import {Canvas} from '../Canvas';
import {clamp, hit, inCubic, lerp, outBack, outCubic, outExpo, prog} from '../math';
import {C, FONT, G, GR} from '../theme';
import {ACTS, DROP2, frameOf, HERZIG_NAME, SILENCE, toNew} from '../timeline';
import {Caption, glass, Logo, SymbolSpin} from '../ui';

// Plans 7 et 8 : Herzig (le symbole d'Alexandrie qui tourne) apparaît dans le silence, puis travaille sur le second drop.
/** Position et taille d'Herzig : centre de l'écran, puis à gauche sur le second drop. */
export const orbAt = (b: number) => {
  const k = outExpo(prog(b, DROP2, DROP2 + 0.35)), appear = outCubic(prog(b, SILENCE[1], SILENCE[1] + 2.5));
  const breathe = 1 + 0.035 * Math.sin((b - SILENCE[1]) * Math.PI * 0.5);
  return {x: lerp(960, 520, k), y: lerp(470, 470, k), r: 175 * lerp(0.15, 1, appear) * breathe * lerp(1, 0.78, k) * (1 + 0.08 * hit(b, DROP2, 5)), a: clamp(appear * 1.6)};
};
/** Les comptes qu'on relie à Herzig, avec leurs vrais logos (lecture seule, soldes de démo pour l'instant). */
const ICONS = ['revolut', 'n26', 'traderepublic', 'ibkr', 'coinbase', 'binance'];
/** Les applis en orbite autour de l'orbe, puis aspirées. */
const iconAt = (b: number, i: number) => {
  const o = orbAt(b), pull = inCubic(prog(b, ACTS[0] + 1.4 + i * 0.12, ACTS[0] + 2.4 + i * 0.12));
  const th = (i / ICONS.length) * Math.PI * 2 + (b - ACTS[0]) * 0.9, rr = lerp(330, 0, pull);
  const depth = Math.sin(th);
  return {x: o.x + Math.cos(th) * rr, y: o.y + depth * rr * 0.32 - 10, s: lerp(1, 0.2, pull) * (0.85 + 0.2 * depth), z: depth, gone: pull >= 1, pull};
};

const drawScene = (b: number) => (ctx: CanvasRenderingContext2D) => {
  const o = orbAt(b);
  // Vrilles lumineuses vers les applis.
  if (b >= ACTS[0] + 0.6 && b < ACTS[1]) {
    ctx.globalCompositeOperation = 'lighter';
    ICONS.forEach((_, i) => {
      const p = iconAt(b, i), grow = outCubic(prog(b, ACTS[0] + 0.6 + i * 0.1, ACTS[0] + 1.2 + i * 0.1));
      if (p.gone || grow <= 0) return;
      const ex = lerp(o.x, p.x, grow), ey = lerp(o.y, p.y, grow), mx = (o.x + ex) / 2 + Math.sin(b * 3 + i) * 40, my = (o.y + ey) / 2 - 60;
      for (const [w, al] of [[10, 0.08], [3, 0.4], [1.2, 0.9]] as const) {
        ctx.strokeStyle = `rgba(${GR},${al})`; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      }
    });
  }
  // L'onde de scan qui part de l'orbe et balaie le portefeuille.
  const sc = prog(b, ACTS[1] + 0.15, ACTS[1] + 1.1);
  if (sc > 0 && sc < 1) {
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(o.x, 1720, outCubic(sc));
    const g = ctx.createLinearGradient(x - 160, 0, x + 6, 0);
    g.addColorStop(0, `rgba(${GR},0)`); g.addColorStop(1, `rgba(${GR},0.35)`);
    ctx.fillStyle = g; ctx.fillRect(x - 160, 180, 166, 640);
    ctx.fillStyle = 'rgba(225,255,238,0.95)'; ctx.fillRect(x, 180, 3, 640);
  }
};


const Situation = ({b}: {b: number}) => {
  const a = outCubic(prog(b, ACTS[1], ACTS[1] + 0.3)), out = prog(b, ACTS[2] - 0.25, ACTS[2]);
  const split = outCubic(prog(b, ACTS[1] + 1.1, ACTS[1] + 2));
  const rows = [['Actions', 46], ['ETF', 28], ['Crypto', 14], ['Liquidités', 12]] as const;
  if (a <= 0 || out >= 1) return null;
  return (
    <div style={{...glass, position: 'absolute', left: 980, top: 230, width: 700, padding: 36, boxSizing: 'border-box', opacity: a * (1 - out), transform: `translateX(${(1 - a) * 60}px)`}}>
      <div style={{fontSize: 18, color: C.muted}}>Ta situation · 3 comptes</div>
      <div style={{fontSize: 64, fontWeight: 600, letterSpacing: '-0.04em', marginTop: 6}}>52 400 €</div>
      <div style={{marginTop: 26, display: 'flex', flexDirection: 'column', gap: lerp(0, 16, split)}}>
        {rows.map(([n, v], i) => (
          <div key={n} style={{display: 'flex', alignItems: 'center', gap: 16, height: lerp(i ? 0 : 30, 30, split), opacity: i ? split : 1, overflow: 'hidden'}}>
            <div style={{width: 130, fontSize: 18, color: '#e4e4e7'}}>{split > 0.1 ? n : 'Total'}</div>
            <div style={{flex: 1, height: 14, borderRadius: 99, background: 'rgba(255,255,255,0.06)'}}>
              <div style={{width: `${lerp(100, v * 2, split)}%`, height: '100%', borderRadius: 99, background: G, opacity: 1 - i * 0.2, boxShadow: `0 0 18px rgba(${GR},0.7)`}} />
            </div>
            <div style={{width: 60, textAlign: 'right', fontSize: 18, fontWeight: 600}}>{split > 0.1 ? `${v} %` : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const PLAN = [['3 nov.', '500 €', 'ETF Monde'], ['10 nov.', '250 €', 'Bitcoin'], ['17 nov.', '500 €', 'ETF Monde'], ['24 nov.', '300 €', 'Nvidia'], ['1er déc.', '500 €', 'ETF Monde']];
const Schedule = ({b}: {b: number}) => {
  const out = prog(b, ACTS[3] - 0.25, ACTS[3]);
  if (b < ACTS[2] || out >= 1) return null;
  const line = outCubic(prog(b, ACTS[2], ACTS[2] + 0.4));
  return (
    <AbsoluteFill style={{opacity: 1 - out, perspective: 1400}}>
      <div style={{position: 'absolute', left: 900, top: 330, width: 900, height: 420, transform: 'rotateY(-24deg) rotateX(8deg)', transformStyle: 'preserve-3d'}}>
        <div style={{position: 'absolute', left: 0, top: 300, height: 3, width: `${line * 100}%`, background: G, boxShadow: `0 0 20px rgba(${GR},0.9)`}} />
        {PLAN.map(([d, m, w], i) => {
          const t0 = ACTS[2] + 0.25 + i * 0.4, fall = prog(b, t0, t0 + 0.28), lit = hit(b, t0 + 0.28, 3), on = b >= t0 + 0.28;
          const y = fall < 1 ? -420 * (1 - fall ** 2) : 0, tilt = fall < 1 ? -70 * (1 - fall) : -6 * Math.exp(-(b - t0 - 0.28) * 8) * Math.cos((b - t0) * 30);
          return (
            <div key={i} style={{...glass, position: 'absolute', left: i * 176, top: 120 + y, width: 158, height: 180, padding: 18, boxSizing: 'border-box', transformOrigin: '50% 100%', transform: `rotateX(${tilt}deg)`, opacity: fall > 0 ? 1 : 0,
              borderColor: on ? `rgba(${GR},0.8)` : 'rgba(255,255,255,0.1)', background: on ? `rgba(${GR},${0.12 + 0.35 * lit})` : glass.background, boxShadow: on ? `0 0 ${20 + 50 * lit}px rgba(${GR},${0.5 + 0.4 * lit})` : glass.boxShadow}}>
              <div style={{fontSize: 16, color: C.muted}}>{d}</div>
              <div style={{fontSize: 34, fontWeight: 600, marginTop: 10}}>{m}</div>
              <div style={{fontSize: 16, marginTop: 6}}>{w}</div>
              <div style={{fontSize: 13, marginTop: 14, color: on ? G : C.muted}}>{on ? 'Programmé' : ''}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Report = ({b}: {b: number}) => {
  if (b < ACTS[3]) return null;
  const f = outBack(prog(b, ACTS[3], ACTS[3] + 0.55), 1.2), out = prog(b, 43.75, 44);
  return (
    <AbsoluteFill style={{perspective: 1600, opacity: 1 - out}}>
      <div style={{...glass, position: 'absolute', left: 1000, top: 220, width: 660, padding: 40, boxSizing: 'border-box', transform: `rotateY(${lerp(-100, 0, f)}deg) rotateX(${lerp(14, 0, f)}deg)`, transformOrigin: '30% 50%',
        background: 'linear-gradient(140deg, rgba(40,44,42,0.85), rgba(18,19,20,0.8))', boxShadow: `${glass.boxShadow}, 0 0 80px rgba(${GR},0.18)`}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <div style={{fontSize: 18, color: C.muted}}>Rapport du lundi · Herzig<span style={{color: G}}>.</span></div>
          <div style={{fontSize: 14, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '5px 12px'}}>Mode démo</div>
        </div>
        <div style={{fontSize: 92, fontWeight: 600, letterSpacing: '-0.05em', color: G, marginTop: 18, textShadow: `0 0 40px rgba(${GR},0.5)`}}>+3,2 %</div>
        <div style={{fontSize: 24, marginTop: -4}}>cette semaine, soit +1 548 €</div>
        <div style={{height: 1, background: 'rgba(255,255,255,0.08)', margin: '26px 0 20px'}} />
        <div style={{fontSize: 19, lineHeight: 1.7, color: '#e4e4e7'}}>
          <div>Ce qui a porté : ETF Monde, Nvidia</div>
          <div>Ce qui a pesé : Ethereum</div>
          <div style={{color: C.muted}}>Prochain versement : lundi, 1 000 €</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Herzig = ({b}: {b: number}) => {
  const name = prog(b, HERZIG_NAME, HERZIG_NAME + 1.2), nameOut = prog(b, DROP2 - 0.4, DROP2);
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <Canvas draw={drawScene(b)} bloom={0.55} bloomPx={16} />
      {/* Herzig : le symbole d'Alexandrie qui tourne, à la place de l'orbe verte. */}
      {(() => { const o = orbAt(b), w = o.r * 2.6; return <SymbolSpin width={w} from={frameOf(toNew(SILENCE[1]))} style={{position: 'absolute', left: o.x - w / 2, top: o.y - w * 0.28, opacity: o.a}} />; })()}
      {/* Les applis (génériques) en orbite. */}
      {b >= ACTS[0] && b < ACTS[1] && ICONS.map((s, i) => {
        const p = iconAt(b, i), a = outCubic(prog(b, ACTS[0], ACTS[0] + 0.35 + i * 0.05));
        if (p.gone) return null;
        return (
          <div key={i} style={{position: 'absolute', left: p.x - 46, top: p.y - 46, width: 92, height: 92, borderRadius: 24, ...glassIcon, transform: `scale(${p.s * a})`, zIndex: p.z > 0 ? 2 : 0, opacity: a * (1 - p.pull * 0.6),
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.2), 0 0 ${30 * outCubic(prog(b, ACTS[0] + 0.6 + i * 0.1, ACTS[0] + 1.2 + i * 0.1))}px rgba(${GR},0.6)`}}>
            <Logo s={s} size={64} />
          </div>
        );
      })}
      <Situation b={b} />
      <Schedule b={b} />
      <Report b={b} />
      {b >= HERZIG_NAME && nameOut < 1 && (
        <div style={{position: 'absolute', left: 0, right: 0, top: 760, textAlign: 'center', fontSize: 56, fontWeight: 400, letterSpacing: `${lerp(0.25, 0.02, outExpo(name))}em`, opacity: name * (1 - nameOut), filter: `blur(${(1 - name) * 8}px)`}}>
          Voici <span style={{fontWeight: 600}}>HERZIG</span><span style={{color: G}}>.</span>
        </div>
      )}
      <Caption b={b} at={ACTS[0]}>Relie tous tes comptes.</Caption>
      <Caption b={b} at={ACTS[1]}>Il comprend ta situation.</Caption>
      <Caption b={b} at={ACTS[2]}>Il programme. Tu valides.</Caption>
      <Caption b={b} at={ACTS[3]}>Il te fait le rapport.</Caption>
    </AbsoluteFill>
  );
};
const glassIcon = {background: 'rgba(36,38,40,0.7)', border: '1px solid rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center'} as const;
