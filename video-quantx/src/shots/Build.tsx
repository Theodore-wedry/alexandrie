import {AbsoluteFill} from 'remotion';
import {Check} from 'lucide-react';
import {clamp, lerp, outBack, outCubic, prog, rng} from '../math';
import {C, FONT, G, GR} from '../theme';
import {NEW} from '../timeline';
import {Caption, glass, Logo} from '../ui';

// Nouveau plan : l'indicateur demandé se construit. Le code s'écrit, les couches s'empilent sur le graphique,
// le test sur l'historique donne ses chiffres, puis le scanner le branche sur toutes les actions tech.
const T = (k: number) => NEW.build[0] + k;
// k = mot-clé, s = texte, d = nombre, n = retour à la ligne.
const CODE: [string, string][] = [
  ['k', 'indicateur'], ['s', ' « Retournement Tech » {'], ['n', ''],
  ['', '  rsi    = '], ['k', 'RSI'], ['', '(cours, '], ['d', '14'], ['', ')'], ['n', ''],
  ['', '  vwap   = '], ['k', 'VWAP'], ['', '(séance)'], ['n', ''],
  ['', '  volMoy = '], ['k', 'moyenne'], ['', '(volume, '], ['d', '20'], ['', ')'], ['n', ''], ['n', ''],
  ['', '  signal = rsi < '], ['d', '30'], ['n', ''],
  ['', '        '], ['k', 'et'], ['', ' cours croise vwap ↑'], ['n', ''],
  ['', '        '], ['k', 'et'], ['', ' volume > '], ['d', '2'], ['', ' × volMoy'], ['n', ''], ['n', ''],
  ['', '  '], ['k', 'alerte'], ['', '(signal, '], ['s', '« Retournement »'], ['', ')'], ['n', ''],
  ['', '}'],
];
/** Les lignes du code, chacune une suite de morceaux colorés. */
const LINES = (() => { const out: [string, string][][] = [[]]; for (const [k, t] of CODE) { if (k === 'n') { out.push([]); continue; } out[out.length - 1].push([k, t]); } return out; })();
const N = 40, X0 = 840, X1 = 1770, PT = 210, PB = 440;
const DATA = (() => { const r = rng(21); let p = 100; return Array.from({length: N}, (_, i) => { const o = p; p = 100 + 14 * Math.sin(i / 2.6) + i * 0.6 + (r() - 0.5) * 3; return {o, c: p, h: Math.max(o, p) + 1 + r() * 2, l: Math.min(o, p) - 1 - r() * 2, v: 30 + r() * 30}; }); })();
const TURNS = [12, 28];
DATA.forEach((d, i) => { if (TURNS.includes(i)) d.v = 95; });
const SCAN = ['nvda', 'aapl', 'msft', 'meta', 'tsla', 'googl'];

export const Build = ({b}: {b: number}) => {
  const lo = Math.min(...DATA.map((d) => d.l)) - 2, hi = Math.max(...DATA.map((d) => d.h)) + 2;
  const Y = (v: number) => PB - ((v - lo) / (hi - lo)) * (PB - PT), cw = (X1 - X0) / N, X = (i: number) => X0 + (i + 0.5) * cw;
  const vw = DATA.map((_, i) => DATA.slice(0, i + 1).reduce((s, d) => s + d.c, 0) / (i + 1) + 3);
  const lines = 1 + Math.floor((LINES.length - 1) * prog(b, T(0.2), T(2.6)));
  const vwap = outCubic(prog(b, T(1), T(1.6))), rsi = outCubic(prog(b, T(1.6), T(2.1))), spikes = b >= T(2.4), arrows = (k: number) => outBack(prog(b, T(2.9) + k * 0.25, T(3.2) + k * 0.25));
  const stat = (at: number) => outCubic(prog(b, at, at + 0.8));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 60% 50% at 65% 40%, rgba(${GR},0.09) 0%, transparent 70%)`}} />
      {/* Le code, généré à partir de la phrase. */}
      <div style={{...glass, position: 'absolute', left: 110, top: 150, width: 680, height: 690, padding: '26px 30px', boxSizing: 'border-box', fontFamily: FONT.mono, fontSize: 21, lineHeight: 1.55}}>
        <div style={{fontFamily: FONT.ui, fontSize: 16, color: C.muted, marginBottom: 14}}>retournement_tech · écrit par Herzig à partir de ta phrase</div>
        {LINES.slice(0, lines).map((ln, i) => (
          <div key={i} style={{whiteSpace: 'pre', minHeight: '1.55em', opacity: i === lines - 1 ? 0.6 + 0.4 * Math.sin(b * 12) ** 2 : 1}}>
            {ln.map(([k, t], j) => <span key={j} style={{color: k === 'k' ? G : k === 's' ? '#d4d4d8' : k === 'd' ? '#9fe8c0' : '#F4F4F5', fontWeight: k === 'k' ? 600 : 400}}>{t}</span>)}
          </div>
        ))}
      </div>
      {/* Le graphique, couche après couche. */}
      <div style={{...glass, position: 'absolute', left: 820, top: 150, width: 990, height: 420}} />
      <div style={{position: 'absolute', left: 846, top: 166, display: 'flex', gap: 10, alignItems: 'center', fontSize: 18, fontWeight: 600}}><Logo s="nvda" size={30} />Nvidia · 1A</div>
      <div style={{position: 'absolute', left: 1460, top: 170, display: 'flex', gap: 8}}>
        {[['VWAP', vwap], ['RSI 14', rsi], ['Volume ×2', spikes ? 1 : 0]].map(([n, k]) => <span key={n as string} style={{fontSize: 14, padding: '5px 11px', borderRadius: 999, border: `1px solid rgba(${GR},${0.2 + 0.6 * (k as number)})`, color: (k as number) > 0.5 ? G : C.muted}}>{n}</span>)}
      </div>
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
        {DATA.map((d, i) => { const h = (d.v / 95) * 70, sp = d.v > 90 && spikes; return <rect key={'v' + i} x={X(i) - cw * 0.3} y={PB + 10 + 60 - h * 0.85} width={cw * 0.6} height={h * 0.85} fill={sp ? G : 'rgba(255,255,255,0.12)'} style={sp ? {filter: `drop-shadow(0 0 8px rgba(${GR},0.9))`} : undefined} />; })}
        {DATA.map((d, i) => { const up = d.c >= d.o, x = X(i); return <g key={i}><line x1={x} x2={x} y1={Y(d.h)} y2={Y(d.l)} stroke={up ? G : 'rgba(255,255,255,0.6)'} strokeWidth={1.5} /><rect x={x - cw * 0.3} y={Y(Math.max(d.o, d.c))} width={cw * 0.6} height={Math.max(2, Math.abs(Y(d.o) - Y(d.c)))} rx={2} fill={up ? `rgba(${GR},0.85)` : 'rgba(255,255,255,0.08)'} stroke={up ? G : 'rgba(255,255,255,0.6)'} /></g>; })}
        {vwap > 0 && <path d={vw.map((v, i) => `${i ? 'L' : 'M'}${X(i)},${Y(v)}`).join('')} fill="none" stroke="#fff" strokeWidth={2.4} strokeDasharray={2000} strokeDashoffset={2000 * (1 - vwap)} style={{filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.6))'}} />}
        {rsi > 0 && (
          <g opacity={rsi}>
            <rect x={X0} y={PB + 90} width={X1 - X0} height={0} />
            <text x={X0} y={PB + 105} fontSize={13} fill={C.muted}>RSI 14 · zone sous 30</text>
          </g>
        )}
        {TURNS.map((k, j) => { const p = arrows(j); return p > 0 && <g key={k} transform={`translate(${X(k)},${Y(DATA[k].l) + 34}) scale(${p})`}><circle r={22} fill={`rgba(${GR},0.18)`} /><path d="M0,-14 L11,4 L3,4 L3,14 L-3,14 L-3,4 L-11,4 Z" fill={G} style={{filter: `drop-shadow(0 0 8px rgba(${GR},0.9))`}} /></g>; })}
      </svg>
      {/* Le test sur l'historique : trois gros chiffres. */}
      {[['38', 'signaux sur 12 mois', T(3.6)], ['71 %', 'de retournements confirmés', T(4)], ['+4,8 %', 'en moyenne après un signal', T(4.4)]].map(([n, l, at], i) => {
        const k = stat(at as number);
        return k > 0 && (
          <div key={l as string} style={{...glass, position: 'absolute', left: 820 + i * 337, top: 590, width: 316, height: 150, padding: '20px 24px', boxSizing: 'border-box', opacity: k, transform: `translateY(${(1 - k) * 30}px)`}}>
            <div style={{fontSize: 62, fontWeight: 600, letterSpacing: '-0.04em', color: i === 1 ? G : '#fff', lineHeight: 1}}>{n}</div>
            <div style={{fontSize: 17, color: C.muted, marginTop: 10}}>{l}</div>
          </div>
        );
      })}
      <div style={{position: 'absolute', left: 820, top: 748, fontSize: 14, color: C.muted, opacity: stat(T(4.4))}}>Test sur données passées · ce n’est pas une promesse de résultat</div>
      {/* Le scanner : l'indicateur tourne sur toute la tech. */}
      {b >= T(6) && (
        <div style={{...glass, position: 'absolute', left: 820, top: 778, width: 990, height: 96, padding: '0 26px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 18, opacity: stat(T(6)), borderColor: `rgba(${GR},0.4)`}}>
          <div style={{fontSize: 18, width: 210, lineHeight: 1.3}}><b>Scanner</b><div style={{color: C.muted, fontSize: 15}}>{Math.round(lerp(0, 42, clamp(prog(b, T(6), T(8)))))} actions tech</div></div>
          {SCAN.map((s, i) => { const on = b >= T(6.6) + i * 0.3, hitS = (s === 'nvda' || s === 'meta') && on; return (
            <div key={s} style={{position: 'relative', opacity: on ? 1 : 0.25, transform: `scale(${on ? outBack(prog(b, T(6.6) + i * 0.3, T(6.9) + i * 0.3)) : 1})`}}>
              <Logo s={s} size={52} />
              {hitS && <span style={{position: 'absolute', right: -6, top: -6, width: 22, height: 22, borderRadius: '50%', background: G, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 14px rgba(${GR},0.9)`}}><Check size={14} color="#00170b" strokeWidth={3} /></span>}
            </div>); })}
          <div style={{marginLeft: 'auto', fontSize: 17, color: G, opacity: stat(T(8.4))}}>2 signaux aujourd’hui</div>
        </div>
      )}
      <Caption b={b} at={T(0.25)} dur={5}>Tes idées deviennent des outils.</Caption>
      <Caption b={b} at={T(5.6)} dur={4.3}>Testé. Branché. Surveillé.</Caption>
    </AbsoluteFill>
  );
};
