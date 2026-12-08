import type {ReactNode} from 'react';
import {AbsoluteFill} from 'remotion';
import {ArrowUp, Brain, FolderClosed, Library, Plug, Plus, Search} from 'lucide-react';
import {hit, lerp, outBack, outCubic, prog, rng} from '../math';
import {FONT} from '../theme';
import {frameOf, NEW} from '../timeline';
import {HDWordmark, Logo, SymbolSpin} from '../ui';

// Nouveau plan : la page Stratégies de QuantX, comme la vraie (barre Alexandrie à gauche, création à droite).
// On clique une idée, Herzig la traduit en règles, la teste sur 6 mois, on l'enregistre : elle apparaît, active, à gauche.
const T = (k: number) => NEW.strat[0] + k;
const Q = {bg: '#0B0B0C', side: '#0F0F10', card: '#161618', soft: '#1E1E21', line: 'rgba(255,255,255,0.07)', text: '#F4F4F5', muted: '#A1A1AA', up: '#3DD68C'};
const SIM = (() => { const r = rng(12); let v = 0; return Array.from({length: 52}, (_, i) => (v += (r() - 0.42) * 1.3 + (i > 30 ? 0.25 : 0.1))); })();
const IDEA = 'Acheter la tech quand elle chute trop';
const REPLY = 'Je te propose ceci : acheter un panier tech quand il perd 8 % en une semaine, et sortir à +12 % ou au bout de 30 jours.';
const rise = (b: number, at: number, d = 0.3) => { const k = outCubic(prog(b, at, at + d)); return {opacity: k, transform: `translateY(${(1 - k) * 18}px)`}; };

const Rule = ({b, at, tag, children}: {b: number; at: number; tag: string; children: ReactNode}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 14, background: Q.soft, borderRadius: 16, padding: '13px 16px', ...rise(b, at)}}>
    <span style={{fontSize: 14, fontWeight: 700, color: Q.bg, background: Q.up, borderRadius: 8, padding: '4px 10px', width: 70, textAlign: 'center'}}>{tag}</span>
    <span style={{fontSize: 19}}>{children}</span>
  </div>
);

export const Strategies = ({b}: {b: number}) => {
  const enter = outCubic(prog(b, T(0), T(0.5))), chip = hit(b, T(0.7), 8), sent = b >= T(1.1);
  const typed = Math.floor(REPLY.length * prog(b, T(1.5), T(2.6))), sim = outCubic(prog(b, T(3.6), T(4.8)));
  const saved = b >= T(6.2), save = hit(b, T(6.2), 8), lo = Math.min(...SIM), hi = Math.max(...SIM);
  return (
    <AbsoluteFill style={{background: Q.bg, fontFamily: FONT.ui, color: Q.text, fontVariantNumeric: 'tabular-nums', opacity: enter}}>
      {/* La barre d'Alexandrie. */}
      <div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: 330, background: Q.side, borderRight: `1px solid ${Q.line}`, padding: '34px 28px', boxSizing: 'border-box'}}>
        <div style={{fontFamily: FONT.ui, fontSize: 30, fontWeight: 700, letterSpacing: '-0.04em'}}>Alexandrie<span style={{color: '#22C55E'}}>.</span></div>
        <div style={{marginTop: 60, display: 'flex', flexDirection: 'column', gap: 30, fontSize: 19}}>
          {[[Plus, 'Nouveau chat'], [Search, 'Rechercher'], [FolderClosed, 'Projets'], [Library, 'Mémoire'], [Brain, 'Skills'], [Plug, 'Plugins']].map(([I, t]) => { const Icon = I as typeof Plus; return <div key={t as string} style={{display: 'flex', alignItems: 'center', gap: 16}}><Icon size={22} strokeWidth={1.7} />{t as string}</div>; })}
        </div>
        <div style={{position: 'absolute', left: 0, right: 0, top: 560, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, color: '#d4d4d8'}}>
          <SymbolSpin width={90} from={frameOf(T(0))} />
          <div style={{fontSize: 17, color: Q.text}}>Tes conversations apparaîtront ici.</div>
        </div>
        <div style={{position: 'absolute', left: 28, right: 28, bottom: 30, borderTop: `1px solid ${Q.line}`, paddingTop: 22, display: 'flex', alignItems: 'center', gap: 14}}>
          <div style={{width: 46, height: 46, borderRadius: '50%', background: Q.soft, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600}}>T</div>
          <div><div style={{fontSize: 18}}>theodore</div><div style={{fontSize: 15, color: Q.muted}}>Offre MAX</div></div>
        </div>
      </div>
      {/* En-tête QuantX. */}
      <div style={{position: 'absolute', left: 330, right: 0, top: 0, height: 96, borderBottom: `1px solid ${Q.line}`, display: 'flex', alignItems: 'center', padding: '0 40px', gap: 16}}>
        <HDWordmark h={28} /><span style={{fontSize: 16, color: Q.muted, border: '1px solid rgba(255,255,255,0.14)', padding: '5px 12px', borderRadius: 999}}>Version test</span>
        <div style={{flex: 1, display: 'flex', justifyContent: 'flex-end', marginRight: 16}}>
          <div style={{display: 'flex', gap: 4, background: Q.card, padding: 5, borderRadius: 999}}>
            {['Accueil', 'Portefeuille', 'Graphiques', 'Stratégies', 'Herzig'].map((t, i) => <div key={t} style={{fontSize: 18, fontWeight: i === 3 ? 600 : 500, padding: '11px 20px', borderRadius: 999, background: i === 3 ? Q.text : 'transparent', color: i === 3 ? Q.bg : '#d4d4d8'}}>{t}{i === 4 && <span style={{color: Q.up}}>.</span>}</div>)}
          </div>
        </div>
        <div style={{height: 52, borderRadius: 999, background: Q.card, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', fontSize: 18, fontWeight: 600}}>48 362,57 € <span style={{color: Q.up, fontWeight: 500}}>+4,82 %</span></div>
      </div>
      <div style={{position: 'absolute', left: 400, top: 130, fontSize: 52, fontWeight: 600, letterSpacing: '-0.035em'}}>Stratégies</div>
      {/* Mes stratégies. */}
      <div style={{position: 'absolute', left: 400, top: 230, width: 480}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline'}}><span style={{fontSize: 29, fontWeight: 600}}>Mes stratégies</span><span style={{fontSize: 18, color: Q.muted}}>{saved ? '1 stratégie' : '0 stratégie'}</span></div>
        {!saved ? (
          <div style={{marginTop: 22, background: Q.card, borderRadius: 22, padding: '24px 26px', fontSize: 19, lineHeight: 1.5, color: '#d4d4d8'}}>Aucune stratégie pour l’instant. Décris une idée à droite : Herzig la traduit en règles et la teste sur 6 mois.</div>
        ) : (
          <div style={{marginTop: 22, background: Q.card, borderRadius: 22, padding: '22px 24px', border: `1px solid rgba(61,214,140,${0.25 + 0.5 * save})`, boxShadow: `0 0 ${40 * save}px rgba(61,214,140,0.4)`, transform: `scale(${outBack(prog(b, T(6.3), T(6.7)))})`}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}><span style={{fontSize: 23, fontWeight: 600}}>Tech en solde</span><span style={{fontSize: 15, color: Q.up, background: 'rgba(61,214,140,0.16)', padding: '5px 12px', borderRadius: 999}}>{b >= T(7.4) ? 'Active' : 'Prête'}</span></div>
            <div style={{display: 'flex', gap: 8, marginTop: 14}}>{['nvda', 'aapl', 'msft', 'meta'].map((s) => <Logo key={s} s={s} size={36} />)}</div>
            <div style={{display: 'flex', gap: 30, marginTop: 16}}>
              <div><div style={{fontSize: 30, fontWeight: 600, color: Q.up}}>+11,4 %</div><div style={{fontSize: 15, color: Q.muted}}>test sur 6 mois</div></div>
              <div><div style={{fontSize: 30, fontWeight: 600}}>15 000 €</div><div style={{fontSize: 15, color: Q.muted}}>capital alloué (démo)</div></div>
            </div>
          </div>
        )}
        <div style={{fontSize: 17, color: Q.muted, lineHeight: 1.55, marginTop: 22}}>Lancer une stratégie : l’agent l’applique sur le portefeuille démo, à chaque bougie d’une heure close, même QuantX fermé.</div>
      </div>
      {/* Créer une stratégie. */}
      <div style={{position: 'absolute', left: 920, top: 220, width: 960, height: 800, background: Q.card, borderRadius: 30, padding: '30px 34px', boxSizing: 'border-box', overflow: 'hidden'}}>
        <div style={{fontSize: 30, fontWeight: 600}}>Créer une stratégie</div>
        <div style={{fontSize: 18, color: Q.muted, marginTop: 8}}>Explique ton idée, même floue. On la précise ensemble, puis on la teste.</div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 14, marginTop: 22}}>
          {!sent && <div style={{fontSize: 21, lineHeight: 1.45}}>Quelle idée veux-tu tester ? Dis-le simplement : quels actifs, quand acheter, quand sortir.</div>}
          {sent && <div style={{alignSelf: 'flex-end', background: Q.text, color: Q.bg, borderRadius: '22px 22px 6px 22px', padding: '13px 20px', fontSize: 20, ...rise(b, T(1.1))}}>{IDEA}</div>}
          {b >= T(1.4) && <div style={{fontSize: 20, lineHeight: 1.45, maxWidth: 820}}>{REPLY.slice(0, Math.max(1, typed))}</div>}
          {b >= T(2.5) && (
            <div style={{display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 820}}>
              <Rule b={b} at={T(2.5)} tag="SI">Le panier NVDA, AAPL, MSFT, META perd 8 % en 5 jours</Rule>
              <Rule b={b} at={T(2.8)} tag="ALORS">Acheter pour 15 000 € (démo), réparti à parts égales</Rule>
              <Rule b={b} at={T(3.1)} tag="SORTIE">À +12 %, ou au bout de 30 jours, stop à −6 %</Rule>
            </div>
          )}
          {b >= T(3.5) && (
            <div style={{background: Q.soft, borderRadius: 18, padding: '16px 20px', display: 'flex', gap: 26, alignItems: 'center', maxWidth: 840, ...rise(b, T(3.5))}}>
              <svg width={360} height={90} style={{overflow: 'visible'}}><path d={SIM.map((v, i) => `${i ? 'L' : 'M'}${(i / 51) * 360},${90 - ((v - lo) / (hi - lo)) * 90}`).join('')} fill="none" stroke={Q.up} strokeWidth={3} strokeDasharray={1200} strokeDashoffset={1200 * (1 - sim)} /></svg>
              {[['+11,4 %', 'sur 6 mois'], ['14', 'trades'], ['−4,2 %', 'pire baisse']].map(([n, l], i) => <div key={l} style={{opacity: outCubic(prog(b, T(4.2) + i * 0.2, T(4.5) + i * 0.2))}}><div style={{fontSize: 30, fontWeight: 600, color: i === 0 ? Q.up : Q.text}}>{n}</div><div style={{fontSize: 15, color: Q.muted}}>{l}</div></div>)}
            </div>
          )}
          {b >= T(5.4) && (
            <div style={{display: 'flex', gap: 10, ...rise(b, T(5.4))}}>
              <span style={{background: Q.up, color: '#06180e', fontWeight: 700, fontSize: 19, padding: '12px 24px', borderRadius: 999, transform: `scale(${1 - 0.1 * save})`}}>Enregistrer</span>
              <span style={{background: Q.soft, fontSize: 19, padding: '12px 24px', borderRadius: 999}}>Modifier</span>
              <span style={{fontSize: 15, color: Q.muted, alignSelf: 'center', marginLeft: 8}}>Test sur données passées · pas une promesse</span>
            </div>
          )}
        </div>
        {!sent && (
          <div style={{position: 'absolute', left: 34, right: 34, bottom: 112, display: 'flex', gap: 10}}>
            {[IDEA, 'Suivre la tendance sur la crypto', 'Les industrielles du CAC 40'].map((t, i) => <span key={t} style={{fontSize: 17, padding: '11px 16px', borderRadius: 999, border: `1px solid ${i === 0 && chip > 0 ? Q.up : 'rgba(255,255,255,0.14)'}`, background: i === 0 && b >= T(0.7) ? 'rgba(61,214,140,0.12)' : 'transparent', transform: `scale(${i === 0 ? 1 - 0.06 * chip : 1})`, whiteSpace: 'nowrap'}}>{t}</span>)}
          </div>
        )}
        <div style={{position: 'absolute', left: 34, right: 34, bottom: 30, display: 'flex', gap: 12}}>
          <div style={{flex: 1, height: 62, borderRadius: 999, background: Q.soft, display: 'flex', alignItems: 'center', padding: '0 24px', fontSize: 19, color: Q.muted}}>Décris ton idée…</div>
          <div style={{width: 62, height: 62, borderRadius: '50%', background: Q.soft, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><ArrowUp size={24} color="#d4d4d8" /></div>
        </div>
      </div>
      <div style={{position: 'absolute', left: 330, right: 0, bottom: 22, textAlign: 'center', fontSize: 16, color: Q.muted}}>Les performances passées ne préjugent pas des performances futures · version test</div>
    </AbsoluteFill>
  );
};
