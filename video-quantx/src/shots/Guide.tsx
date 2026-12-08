import type {ReactNode} from 'react';
import {AbsoluteFill} from 'remotion';
import {Check} from 'lucide-react';
import {clamp, hit, lerp, outBack, outCubic, prog} from '../math';
import {C, FONT, G, GR} from '../theme';
import {frameOf, NEW} from '../timeline';
import {Caption, glass, Logo, SymbolSpin} from '../ui';

// Nouveaux plans : Herzig t'explique pourquoi ça bouge, puis tu choisis avec lui comment gérer ton argent.
const rise = (b: number, at: number, d = 0.3) => { const k = outCubic(prog(b, at, at + d)); return {opacity: k, transform: `translateY(${(1 - k) * 24}px)`}; };

/* ───── Il t'explique ───── */
const E = (k: number) => NEW.explain[0] + k;
const POINTS = [
  ['Résultats au-dessus des attentes : chiffre d’affaires +12 %.', 'Ce qui s’est passé'],
  ['Les grands fonds rachètent après la baisse de lundi.', 'Pourquoi ça monte'],
  ['Ta position démo gagne +4,1 % aujourd’hui.', 'Ce que ça change pour toi'],
];
export const Explain = ({b}: {b: number}) => (
  <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text}}>
    <AbsoluteFill style={{background: `radial-gradient(ellipse 40% 45% at 22% 42%, rgba(${GR},0.08) 0%, transparent 70%)`}} />
    <div style={{position: 'absolute', left: 170, top: 270, ...rise(b, E(0), 0.5)}}><SymbolSpin width={380} from={frameOf(E(0))} /></div>
    <div style={{position: 'absolute', left: 820, top: 120, width: 990, display: 'flex', flexDirection: 'column', gap: 18}}>
      <div style={{alignSelf: 'flex-end', background: '#F4F4F5', color: '#0B0B0C', borderRadius: '24px 24px 6px 24px', padding: '16px 22px', fontSize: 26, display: 'flex', alignItems: 'center', gap: 12, ...rise(b, E(0.4))}}>
        <Logo s="nvda" size={32} />Pourquoi Nvidia monte aujourd’hui ?
      </div>
      <div style={{...glass, padding: '26px 30px', borderColor: `rgba(${GR},0.35)`, ...rise(b, E(1.1))}}>
        <div style={{fontSize: 17, color: C.muted, marginBottom: 6}}>Herzig · en clair</div>
        {POINTS.map(([txt, lab], i) => (
          <div key={lab} style={{display: 'flex', gap: 18, alignItems: 'flex-start', padding: '16px 0', borderTop: i ? '1px solid rgba(255,255,255,0.06)' : undefined, ...rise(b, E(1.5 + i * 0.6))}}>
            <span style={{width: 40, height: 40, flex: 'none', borderRadius: '50%', border: `1.5px solid ${G}`, color: G, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18}}>{i + 1}</span>
            <div><div style={{fontSize: 15, color: C.muted}}>{lab}</div><div style={{fontSize: 25, marginTop: 3, lineHeight: 1.35}}>{txt}</div></div>
          </div>
        ))}
        <div style={{fontSize: 14, color: C.muted, marginTop: 6, ...rise(b, E(3.6))}}>Sources : résultats trimestriels, flux des fonds · pas un conseil en investissement</div>
      </div>
    </div>
    <Caption b={b} at={E(0.25)} dur={7.5}>Il t’explique tout, simplement.</Caption>
  </AbsoluteFill>
);

/* ───── Tu choisis avec lui ───── */
const H = (k: number) => NEW.choose[0] + k;
const PLANS = [
  {n: 'Prudent', alloc: [['Actions', 25], ['ETF', 45], ['Liquidités', 30]], vol: '± 5 % par an'},
  {n: 'Équilibré', alloc: [['Actions', 50], ['ETF', 30], ['Crypto', 10], ['Liquidités', 10]], vol: '± 12 % par an'},
  {n: 'Dynamique', alloc: [['Actions', 65], ['Crypto', 20], ['ETF', 15]], vol: '± 25 % par an'},
] as const;
const Row = ({b, at, label, children}: {b: number; at: number; label: string; children: ReactNode}) => (
  <div style={{display: 'flex', alignItems: 'center', height: 62, borderTop: '1px solid rgba(255,255,255,0.06)', ...rise(b, at)}}>
    <div style={{flex: 1, fontSize: 21, color: '#d4d4d8'}}>{label}</div>{children}
  </div>
);
export const Choose = ({b}: {b: number}) => {
  const pick = b >= H(2.3), tap = hit(b, H(2.3), 8), month = Math.round(lerp(0, 1000, outCubic(prog(b, H(3), H(4)))));
  const done = outBack(prog(b, H(6.3), H(6.7)));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <div style={{position: 'absolute', left: 110, top: 70, display: 'flex', alignItems: 'center', gap: 20, ...rise(b, H(0))}}>
        <SymbolSpin width={110} from={frameOf(H(0))} />
        <div style={{fontSize: 40, fontWeight: 600, letterSpacing: '-0.03em'}}>Comment veux-tu gérer ton argent ?</div>
      </div>
      <div style={{position: 'absolute', left: 110, top: 200, display: 'flex', gap: 24}}>
        {PLANS.map((p, i) => {
          const sel = pick && i === 1;
          return (
            <div key={p.n} style={{...glass, width: 548, padding: '24px 28px', boxSizing: 'border-box', ...rise(b, H(0.4 + i * 0.2)), borderColor: sel ? G : 'rgba(255,255,255,0.1)',
              boxShadow: sel ? `0 0 ${30 + 40 * tap}px rgba(${GR},0.45)` : glass.boxShadow, scale: sel ? `${1 + 0.04 * tap}` : '1', opacity: pick && !sel ? 0.45 : 1}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                <div style={{fontSize: 30, fontWeight: 600}}>{p.n}</div>
                {sel && <span style={{width: 32, height: 32, borderRadius: '50%', background: G, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Check size={20} color="#00170b" strokeWidth={3} /></span>}
              </div>
              <div style={{display: 'flex', height: 12, borderRadius: 99, overflow: 'hidden', margin: '18px 0 14px', gap: 3}}>
                {p.alloc.map(([n, v], j) => <div key={n} style={{width: `${v}%`, background: ['#F4F4F5', G, '#8A8A93', '#3A3A40'][j]}} />)}
              </div>
              <div style={{fontSize: 16, color: C.muted, lineHeight: 1.6}}>{p.alloc.map(([n, v]) => `${n} ${v} %`).join(' · ')}</div>
              <div style={{fontSize: 16, color: '#d4d4d8', marginTop: 8}}>Variations attendues : {p.vol}</div>
            </div>
          );
        })}
      </div>
      {b >= H(2.8) && (
        <div style={{...glass, position: 'absolute', left: 110, top: 470, width: 1100, padding: '10px 30px 14px', boxSizing: 'border-box', ...rise(b, H(2.8))}}>
          <Row b={b} at={H(2.9)} label="Chaque mois"><b style={{fontSize: 28}}>{month} €</b></Row>
          <Row b={b} at={H(3.3)} label="Horizon"><b style={{fontSize: 24}}>5 ans</b></Row>
          <Row b={b} at={H(3.7)} label="Perte maximale acceptée"><b style={{fontSize: 24}}>−10 %</b></Row>
          <Row b={b} at={H(4.1)} label="Il te demande avant chaque achat">
            <span style={{width: 58, height: 32, borderRadius: 99, background: b >= H(4.6) ? G : '#3A3A40', position: 'relative'}}><span style={{position: 'absolute', top: 3, left: lerp(3, 29, clamp(prog(b, H(4.6), H(4.8)))), width: 26, height: 26, borderRadius: '50%', background: '#fff'}} /></span>
          </Row>
        </div>
      )}
      {done > 0 && (
        <div style={{...glass, position: 'absolute', left: 1250, top: 520, width: 560, padding: '26px 30px', boxSizing: 'border-box', transform: `scale(${done})`, borderColor: `rgba(${GR},0.6)`, boxShadow: `0 0 50px rgba(${GR},0.25)`}}>
          <div style={{fontSize: 17, color: G, fontWeight: 600}}>Plan validé</div>
          <div style={{fontSize: 30, fontWeight: 600, marginTop: 6, lineHeight: 1.25}}>Herzig investit ton argent, à tes conditions.</div>
          <div style={{marginTop: 14, display: 'inline-block', fontSize: 14, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '5px 12px'}}>Mode démo</div>
        </div>
      )}
      <Caption b={b} at={H(0.25)} dur={9.5}>Tu choisis avec lui comment gérer ton argent.</Caption>
    </AbsoluteFill>
  );
};
