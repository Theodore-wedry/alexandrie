import {AbsoluteFill} from 'remotion';
import {hit, inCubic, inOutCubic, lerp, outCubic, outExpo, prog} from '../math';
import {C, FONT, G, GR} from '../theme';
import {frameOf, IMPLODE, TABS, toNew} from '../timeline';
import {CandleChart, Dot, glass, SymbolSpin, Tabs, Wordmark} from '../ui';
import {MarketMap} from './Terminal';

// Plan 9 : la ville, le graphique et Herzig se rejoignent dans une interface de verre, puis les gros chiffres.
const BIG = [['Une IA', 'qui investit ton argent, avec toi'], ['48 362 €', 'suivis en temps réel, au centime près'], ['24 h/24', 'Herzig veille sur tes positions'], ['+1 548 €', 'cette semaine, en démo']] as const;
export const Home = ({b}: {b: number}) => {
  const pull = inOutCubic(prog(b, 44, 52)), implode = inCubic(prog(b, IMPLODE, IMPLODE + 0.9));
  const scale = lerp(1.45, 0.86, pull) * (1 - implode), active = TABS.filter((t) => b >= t).length - 1;
  const glow = TABS.map((t) => hit(b, t, 1.6));
  const fly = (d: number) => outExpo(prog(b, 44 + d, 44.9 + d));
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 50% 45% at 50% 45%, rgba(${GR},${0.13 * (1 - implode)}) 0%, transparent 70%)`}} />
      <AbsoluteFill style={{perspective: 1800}}>
        <div style={{...glass, position: 'absolute', left: 960 - 720, top: 450 - 380, width: 1440, height: 760, transform: `scale(${scale}) rotateX(${lerp(14, 4, pull)}deg)`, filter: `brightness(${1 + implode * 3})`, opacity: 1 - prog(b, IMPLODE + 0.7, IMPLODE + 0.95),
          background: 'rgba(16,17,18,0.72)', boxShadow: `inset 0 1px 0 rgba(255,255,255,0.14), 0 40px 120px rgba(0,0,0,0.7), 0 0 120px rgba(${GR},0.12)`}}>
          <div style={{display: 'flex', alignItems: 'center', height: 76, padding: '0 28px', borderBottom: '1px solid rgba(255,255,255,0.06)', gap: 24}}>
            <Wordmark h={26} />
            <div style={{flex: 1, display: 'flex', justifyContent: 'center'}}>
              <Tabs items={['Portefeuille', 'Graphique', 'Stratégies', <>HERZIG<Dot /></>]} active={active} glow={glow} />
            </div>
            <div style={{fontSize: 12, color: C.muted, border: '1px solid rgba(255,255,255,0.14)', padding: '3px 9px', borderRadius: 999}}>Version test</div>
          </div>
          <div style={{display: 'flex', gap: 18, padding: 24, height: 760 - 76 - 48}}>
            <div style={{...glass, width: 430, opacity: fly(0), transform: `translateX(${(1 - fly(0)) * -260}px)`}}><MarketMap b={b} /></div>
            <div style={{...glass, flex: 1, padding: 24, opacity: fly(0.15), transform: `translateY(${(1 - fly(0.15)) * 220}px)`}}>
              <div style={{fontSize: 16, color: C.muted}}>Nvidia · NVDA</div>
              <div style={{fontSize: 40, fontWeight: 600, letterSpacing: '-0.03em'}}>142,38 € <span style={{fontSize: 18, color: G}}>+3,21 %</span></div>
              <div style={{marginTop: 30}}><CandleChart w={490} h={330} seed={6} n={34} /></div>
            </div>
            <div style={{...glass, width: 340, padding: 28, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: fly(0.3), transform: `translateX(${(1 - fly(0.3)) * 260}px)`}}>
              <div style={{marginTop: 40}}><SymbolSpin width={230} from={frameOf(toNew(44))} /></div>
              <div style={{fontSize: 30, fontWeight: 600, marginTop: 34}}>Herzig<Dot /></div>
              <div style={{fontSize: 17, color: '#d4d4d8', textAlign: 'center', lineHeight: 1.5, marginTop: 12}}>Ton plan tourne. Prochain point lundi.</div>
              <div style={{marginTop: 'auto', fontSize: 13, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '5px 12px'}}>Mode démo</div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
      {/* Les gros chiffres, un tous les deux temps, sur l'interface assombrie. */}
      <AbsoluteFill style={{background: `rgba(0,0,0,${0.72 * outCubic(prog(b, 44.6, 45)) * (1 - implode)})`}} />
      {BIG.map(([num, label], i) => {
        const at = 45 + i * 1.75, kk = prog(b, at, at + 0.14), out = i < BIG.length - 1 ? prog(b, at + 1.6, at + 1.75) : implode;
        if (kk <= 0 || out >= 1) return null;
        return (
          <AbsoluteFill key={num} style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', opacity: 1 - out}}>
            <div style={{fontSize: 250, fontWeight: 600, letterSpacing: '-0.05em', lineHeight: 1, transform: `scale(${lerp(2.2, 1, outExpo(kk))})`, filter: `blur(${(1 - kk) * 16}px)`, opacity: kk, color: i % 2 ? G : '#fff', textShadow: i % 2 ? `0 0 50px rgba(${GR},0.5)` : undefined}}>{num}</div>
            <div style={{fontSize: 40, color: C.muted, marginTop: 18, opacity: outCubic(prog(b, at + 0.15, at + 0.5))}}>{label}</div>
          </AbsoluteFill>
        );
      })}
      {/* Le point de lumière où tout s'effondre. */}
      {implode > 0 && (
        <div style={{position: 'absolute', left: 960, top: 450, width: 2, height: 2}}>
          <div style={{position: 'absolute', left: -60, top: -60, width: 120, height: 120, borderRadius: '50%', background: `radial-gradient(circle, #fff 0%, rgba(${GR},0.8) 18%, transparent 60%)`,
            transform: `scale(${lerp(0.2, 1.4, outCubic(implode)) * (1 - prog(b, IMPLODE + 0.85, IMPLODE + 1))})`}} />
        </div>
      )}
    </AbsoluteFill>
  );
};
