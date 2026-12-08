import {AbsoluteFill} from 'remotion';
import {Mic} from 'lucide-react';
import {hit, lerp, outBack, outCubic, prog} from '../math';
import {C, FONT, G, GR} from '../theme';
import {frameOf, NEW} from '../timeline';
import {Caption, glass, Logo, SymbolSpin} from '../ui';

// Nouveaux plans, un exemple : à 3 h 12, Nvidia chute et Herzig veille ; le matin, on lui parle depuis son téléphone.
const N0 = NEW.night[0], P0 = NEW.phone[0];

export const Night = ({b}: {b: number}) => {
  const k = outCubic(prog(b, N0, N0 + 0.6)), sec = 40 + Math.floor((b - N0) * 1.6);
  const drop = outCubic(prog(b, N0 + 1, N0 + 1.6)), card = outBack(prog(b, N0 + 2, N0 + 2.4));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 50% 40% at 50% 38%, rgba(${GR},0.07) 0%, transparent 70%)`}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 90, textAlign: 'center', opacity: k, transform: `scale(${lerp(1.06, 1, k)})`}}>
        <div style={{fontSize: 22, color: C.muted, letterSpacing: '0.3em'}}>EXEMPLE · MARDI, EN PLEINE NUIT</div>
        <div style={{fontSize: 190, fontWeight: 400, letterSpacing: '-0.04em', lineHeight: 1.05}}>03:12<span style={{fontSize: 90, color: C.muted}}>:{String(sec % 60).padStart(2, '0')}</span></div>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 16, marginTop: 10, fontSize: 40, fontWeight: 600, opacity: drop, transform: `translateY(${(1 - drop) * 20}px)`}}>
          <Logo s="nvda" size={50} />Nvidia <span style={{color: '#fff', opacity: 0.85}}>−4,1 %</span>
        </div>
      </div>
      {b >= N0 + 2 && (
        <div style={{...glass, position: 'absolute', left: 960 - 430, top: 470, width: 860, padding: '22px 28px', boxSizing: 'border-box', display: 'flex', gap: 22, alignItems: 'center', transform: `scale(${card})`, borderColor: `rgba(${GR},0.5)`, boxShadow: `${glass.boxShadow}, 0 0 50px rgba(${GR},0.15)`}}>
          <SymbolSpin width={110} from={frameOf(N0 + 2)} />
          <div style={{flex: 1}}>
            <div style={{fontSize: 17, color: C.muted}}>Herzig · 03:12</div>
            <div style={{fontSize: 23, lineHeight: 1.4, marginTop: 4}}>Nvidia chute de 4,1 %. Ton stop loss est atteint : position vendue.</div>
          </div>
          <span style={{fontSize: 14, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '5px 12px', whiteSpace: 'nowrap'}}>Mode démo</span>
        </div>
      )}
      {[[N0 + 3.1, '03:14', 'Bitcoin +2,1 %. Rien à faire, tes règles sont respectées.'], [N0 + 3.9, '06:00', 'Ton rapport de nuit est prêt : 2 alertes, 1 vente (démo).']].map(([at, h, txt], i) => {
        const kk = outBack(prog(b, at as number, (at as number) + 0.3));
        return kk > 0 && <div key={h as string} style={{...glass, position: 'absolute', left: 960 - 400, top: 640 + i * 108, width: 800, padding: '16px 24px', boxSizing: 'border-box', borderRadius: 20, transform: `scale(${kk})`, background: 'rgba(28,29,32,0.92)'}}><span style={{fontSize: 15, color: C.muted}}>Herzig · {h}</span><div style={{fontSize: 20, marginTop: 4}}>{txt}</div></div>;
      })}
      <Caption b={b} at={N0 + 0.3} dur={5.6}>Il veille 24 h/24.</Caption>
    </AbsoluteFill>
  );
};

const Bubble = ({b, at, me, children, w = 300}: {b: number; at: number; me?: boolean; children: React.ReactNode; w?: number}) => {
  const k = outBack(prog(b, at, at + 0.3));
  if (k <= 0) return null;
  return <div style={{alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: w, padding: '12px 15px', borderRadius: me ? '20px 20px 6px 20px' : '20px 20px 20px 6px', background: me ? '#F4F4F5' : '#1A1B1D', color: me ? '#0B0B0C' : '#F4F4F5', fontSize: 16, lineHeight: 1.4, transform: `scale(${k})`, transformOrigin: me ? '100% 100%' : '0 100%'}}>{children}</div>;
};
const REPLY = 'Nvidia a perdu 4 % après une annonce. Ton stop loss a limité la baisse à −1,2 %. Je te propose de racheter si le cours repasse 140 €.';

export const Phone = ({b}: {b: number}) => {
  const enter = outCubic(prog(b, P0, P0 + 1.4)), typed = Math.floor(REPLY.length * prog(b, P0 + 4.2, P0 + 6.6));
  const voice = b >= P0 + 1.6 && b < P0 + 3.4, tap = hit(b, P0 + 8, 10), done = outBack(prog(b, P0 + 8.3, P0 + 8.7));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 45% 55% at 66% 50%, rgba(${GR},0.10) 0%, transparent 70%)`}} />
      <div style={{position: 'absolute', left: 150, top: 300, opacity: outCubic(prog(b, P0 + 0.3, P0 + 0.9))}}>
        <div style={{fontSize: 22, color: C.muted, letterSpacing: '0.3em'}}>LE MATIN, 07:30</div>
        <div style={{fontSize: 30, color: '#d4d4d8', marginTop: 18, maxWidth: 640, lineHeight: 1.45}}>Une question ? Tu lui parles, à la voix ou par écrit. Il répond avec tes chiffres, et c’est toi qui valides.</div>
      </div>
      <AbsoluteFill style={{perspective: 1800}}>
        <div style={{position: 'absolute', left: 1080, top: 90, width: 440, height: 900, borderRadius: 64, background: '#0C0C0E', border: '10px solid #1C1D20', boxShadow: `0 60px 120px rgba(0,0,0,0.8), 0 0 80px rgba(${GR},0.12)`, transform: `translateY(${(1 - enter) * 160}px) rotateY(${lerp(-38, -12, enter)}deg) rotateX(${lerp(10, 4, enter)}deg)`, opacity: Math.min(1, enter * 1.5), overflow: 'hidden', boxSizing: 'border-box'}}>
          <div style={{position: 'absolute', left: '50%', top: 12, width: 120, height: 32, marginLeft: -60, borderRadius: 999, background: '#000'}} />
          <div style={{position: 'absolute', left: 28, top: 18, fontSize: 15, fontWeight: 600}}>07:30</div>
          <div style={{position: 'absolute', left: 0, right: 0, top: 64, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px 14px', borderBottom: '1px solid rgba(255,255,255,0.07)'}}>
            <SymbolSpin width={64} from={frameOf(P0)} />
            <div><div style={{fontSize: 19, fontWeight: 600}}>Herzig</div><div style={{fontSize: 13, color: G}}>En ligne · 24 h/24</div></div>
          </div>
          <div style={{position: 'absolute', left: 18, right: 18, top: 150, bottom: 110, display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'flex-end'}}>
            <Bubble b={b} at={P0 + 0.6}><span style={{color: C.muted, fontSize: 13}}>03:12 · </span>Nvidia −4,1 %. Stop loss atteint, position vendue (démo).</Bubble>
            <Bubble b={b} at={P0 + 3.4} me>
              <div style={{display: 'flex', alignItems: 'center', gap: 3, height: 26}}>
                {Array.from({length: 22}, (_, i) => <span key={i} style={{width: 3, borderRadius: 2, background: '#0B0B0C', height: 6 + 18 * Math.abs(Math.sin(i * 1.7))}} />)}
                <span style={{marginLeft: 8, fontSize: 13}}>0:03</span>
              </div>
              <div style={{fontSize: 15, marginTop: 6}}>Qu’est-ce qui s’est passé cette nuit ?</div>
            </Bubble>
            {b >= P0 + 4.1 && <Bubble b={b} at={P0 + 4.1} w={330}>{REPLY.slice(0, Math.max(1, typed))}</Bubble>}
            {b >= P0 + 6.8 && (
              <div style={{display: 'flex', gap: 8, transform: `scale(${outBack(prog(b, P0 + 6.8, P0 + 7.1))})`, transformOrigin: '0 50%'}}>
                <span style={{background: G, color: '#00170b', fontWeight: 700, fontSize: 15, padding: '10px 18px', borderRadius: 999, transform: `scale(${1 - 0.12 * tap})`, boxShadow: `0 0 ${20 + 30 * tap}px rgba(${GR},0.6)`}}>Valider</span>
                <span style={{border: '1px solid rgba(255,255,255,0.25)', fontSize: 15, padding: '10px 18px', borderRadius: 999}}>Plus tard</span>
              </div>
            )}
            {done > 0 && <div style={{alignSelf: 'center', fontSize: 13, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '6px 12px', transform: `scale(${done})`}}>Ordre programmé · Mode démo</div>}
          </div>
          <div style={{position: 'absolute', left: 18, right: 18, bottom: 26, height: 60, borderRadius: 999, background: '#16171A', display: 'flex', alignItems: 'center', padding: '0 8px 0 20px', color: C.muted, fontSize: 15}}>
            <span style={{flex: 1}}>{voice ? 'J’écoute…' : 'Écris ou parle à Herzig'}</span>
            <span style={{width: 46, height: 46, borderRadius: '50%', background: voice ? G : '#F4F4F5', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: voice ? `0 0 0 ${8 + 6 * Math.sin(b * 8)}px rgba(${GR},0.25)` : undefined}}><Mic size={22} color="#0B0B0C" /></span>
          </div>
        </div>
      </AbsoluteFill>
      <Caption b={b} at={P0 + 0.3} dur={6}>Parle-lui depuis ton téléphone.</Caption>
      <Caption b={b} at={P0 + 6.6} dur={5.2}>Tu valides d’un geste.</Caption>
    </AbsoluteFill>
  );
};
