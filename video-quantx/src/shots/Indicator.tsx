import {AbsoluteFill} from 'remotion';
import {clamp, lerp, outBack, outCubic, outExpo, prog, rng} from '../math';
import {C, FONT, G, GR} from '../theme';
import {frameOf, SLAM, toNew, TYPE, WEAVE} from '../timeline';
import {SymbolSpin} from '../ui';

// Plan 6 : une phrase tapée devient un indicateur tissé sur le graphique.
const N = 44, X0 = -40, X1 = 1960, TOP = 140, BOT = 590, HT = 618, HB = 712;
const smooth = (i: number) => 14 * Math.sin(i / 5.5 + 0.4) + 4 * Math.sin(i / 2.3);
const CANDLES = (() => {
  const r = rng(8); let prev = 100 + smooth(0);
  return Array.from({length: N}, (_, i) => { const c = 100 + smooth(i + 1) + (r() - 0.5) * 3, o = prev; prev = c; return {o, c, h: Math.max(o, c) + r() * 2.4, l: Math.min(o, c) - r() * 2.4}; });
})();
const LO = Math.min(...CANDLES.map((c) => c.l)), HI = Math.max(...CANDLES.map((c) => c.h));
const cx = (i: number) => X0 + ((i + 0.5) / N) * (X1 - X0);
const cy = (v: number) => BOT - ((v - LO) / (HI - LO)) * (BOT - TOP);
// L'indicateur : une moyenne lissée (le « ce que la phrase a créé »), et ses retournements.
const ind = (i: number) => 100 + 14 * Math.sin((i + 0.6) / 5.5 + 0.4);
const PATH = Array.from({length: 120}, (_, k) => { const i = (k / 119) * (N - 1); return [cx(i), cy(ind(i))]; });
const PATH_D = PATH.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
const TURNS = [5.84, 23.12, 40.4].map((i, k) => ({i, top: k !== 1}));
// Le canal autour de l'indicateur, et l'oscillateur (pente de l'indicateur) en histogramme.
const BAND = (side: number) => Array.from({length: 120}, (_, k) => { const i = (k / 119) * (N - 1); return [cx(i), cy(ind(i) + side * (7 + 2 * Math.sin(i / 3)))]; });
const BAND_D = 'M' + BAND(1).map((p) => p.join(',')).join('L') + 'L' + BAND(-1).reverse().map((p) => p.join(',')).join('L') + 'Z';
const OSC = Array.from({length: N}, (_, i) => Math.cos((i + 0.6) / 5.5 + 0.4) * (0.6 + 0.4 * Math.abs(Math.sin(i / 2.2))));

const PROMPT = 'Crée un indicateur qui repère les retournements sur la tech : RSI sous 30, prix qui repasse au-dessus du VWAP, volume 2× la moyenne.';
const CW = 14.4, PX = 420, PY = 935, LH = 36;
/** Position de chaque lettre de la demande, sur deux lignes coupées à un espace. */
const BREAK = PROMPT.lastIndexOf(' ', 62) + 1;
const posOf = (i: number) => (i < BREAK ? [PX + i * CW, PY] : [PX + (i - BREAK) * CW, PY + LH]);
const GLYPHS = '{}()=>ƒΔσμ01<>∑';

export const Indicator = ({b}: {b: number}) => {
  const zoom = lerp(1.18, 1.32, prog(b, 16, 24)), pan = lerp(0, -60, prog(b, 16, 24));
  const typed = Math.floor(PROMPT.length * prog(b, TYPE[0], TYPE[1]));
  const weave = outCubic(prog(b, WEAVE[0] + 0.25, WEAVE[1])), dim = 0.6 * prog(b, SLAM[0] - 0.15, SLAM[0]);
  const L = 3000; // longueur approximative du tracé
  // Repère de l'écran : le graphique est zoomé autour du centre ; on y projette les cibles des lettres.
  const toScreen = ([x, y]: number[]) => [960 + (x - 960) * zoom + pan, 540 + (y - 540) * zoom];
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT.ui}}>
      <AbsoluteFill style={{transform: `translateX(${pan}px) scale(${zoom})`}}>
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
          {[0.2, 0.4, 0.6, 0.8].map((k) => <line key={k} x1={0} x2={1920} y1={TOP + (BOT - TOP) * k} y2={TOP + (BOT - TOP) * k} stroke="rgba(255,255,255,0.05)" />)}
          <defs><clipPath id="weave"><rect x={X0} y={0} width={(X1 - X0) * weave} height={1080} /></clipPath></defs>
          <g clipPath="url(#weave)">
            {TURNS.map((t) => <rect key={t.i} x={cx(t.i - 3)} y={TOP - 20} width={cx(6) - cx(0)} height={HB - TOP + 20} fill={t.top ? 'rgba(255,255,255,0.04)' : `rgba(${GR},0.09)`} />)}
            <path d={BAND_D} fill={`rgba(${GR},0.12)`} stroke={`rgba(${GR},0.45)`} strokeWidth={1.5} />
            <line x1={0} x2={1920} y1={(HT + HB) / 2} y2={(HT + HB) / 2} stroke="rgba(255,255,255,0.12)" />
            {OSC.map((v, i) => { const h = v * (HB - HT) * 0.45, w = ((X1 - X0) / N) * 0.5; return <rect key={'o' + i} x={cx(i) - w / 2} y={h > 0 ? (HT + HB) / 2 - h : (HT + HB) / 2} width={w} height={Math.abs(h)} fill={h > 0 ? `rgba(${GR},0.75)` : 'rgba(255,255,255,0.3)'} />; })}
            <text x={30} y={HT + 14} fontSize={15} fill={C.muted}>Oscillateur de retournement</text>
          </g>
          {CANDLES.map((c, i) => {
            const up = c.c >= c.o, x = cx(i), w = ((X1 - X0) / N) * 0.56;
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={cy(c.h)} y2={cy(c.l)} stroke={up ? G : 'rgba(255,255,255,0.55)'} strokeWidth={2} />
                <rect x={x - w / 2} y={cy(Math.max(c.o, c.c))} width={w} height={Math.max(2, Math.abs(cy(c.o) - cy(c.c)))} rx={3} fill={up ? `rgba(${GR},0.85)` : 'rgba(255,255,255,0.08)'} stroke={up ? G : 'rgba(255,255,255,0.6)'} strokeWidth={1.5} />
              </g>
            );
          })}
          {weave > 0 && (
            <>
              <path d={PATH_D} fill="none" stroke={`rgba(${GR},0.5)`} strokeWidth={22} strokeDasharray={L} strokeDashoffset={L * (1 - weave)} style={{filter: 'blur(14px)'}} strokeLinecap="round" />
              <path d={PATH_D} fill="none" stroke={G} strokeWidth={5} strokeDasharray={L} strokeDashoffset={L * (1 - weave)} strokeLinecap="round" />
              <path d={PATH_D} fill="none" stroke="#eafff3" strokeWidth={1.6} strokeDasharray={L} strokeDashoffset={L * (1 - weave)} strokeLinecap="round" />
            </>
          )}
          {TURNS.map((t, k) => {
            const at = WEAVE[0] + 0.6 + k * 0.45, s = outBack(prog(b, at, at + 0.2)), x = cx(t.i), y = cy(ind(t.i));
            if (s <= 0) return null;
            const ring = prog(b, at, at + 0.8);
            return (
              <g key={k} transform={`translate(${x},${y})`}>
                <circle r={18 + 60 * ring} fill="none" stroke={G} strokeWidth={2} opacity={1 - ring} />
                <circle r={12 * s} fill="#000" stroke={G} strokeWidth={4} />
                <circle r={4 * s} fill={G} />
                <g transform={`translate(0,${t.top ? -62 : 46}) scale(${s})`}>
                  <rect x={-118} y={-22} width={236} height={44} rx={22} fill="#000" stroke={t.top ? 'rgba(255,255,255,0.6)' : G} strokeWidth={2} />
                  <text y={7} textAnchor="middle" fill={t.top ? '#fff' : G} fontSize={18} fontWeight={700}>{t.top ? 'Prudence · score 31' : 'Achat · score 87'}</text>
                </g>
              </g>
            );
          })}
        </svg>
      </AbsoluteFill>
      {/* La lecture de l'indicateur, en clair. */}
      {b >= WEAVE[0] + 0.8 && (
        <div style={{position: 'absolute', left: 1430, top: 110, width: 400, padding: '22px 26px', boxSizing: 'border-box', borderRadius: 24, background: 'rgba(14,15,16,0.88)', border: `1px solid rgba(${GR},0.35)`, boxShadow: '0 30px 80px rgba(0,0,0,0.6)', fontVariantNumeric: 'tabular-nums', color: '#fff',
          opacity: outCubic(prog(b, WEAVE[0] + 0.8, WEAVE[0] + 1.2)), transform: `translateX(${(1 - outCubic(prog(b, WEAVE[0] + 0.8, WEAVE[0] + 1.2))) * 60}px)`}}>
          <div style={{fontSize: 15, color: C.muted}}>Retournement Tech · lecture</div>
          {[['Tendance', 'Haussière ↑', G], ['Force du signal', '87 / 100', '#fff'], ['Volatilité', 'Moyenne', '#fff'], ['Support', '138,40 €', '#fff'], ['Objectif', '151,20 €', G]].map(([k, v, col], i) => (
            <div key={k} style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '11px 0', borderTop: i ? '1px solid rgba(255,255,255,0.07)' : undefined, opacity: outCubic(prog(b, WEAVE[0] + 1 + i * 0.12, WEAVE[0] + 1.3 + i * 0.12))}}>
              <span style={{fontSize: 17, color: '#d4d4d8'}}>{k}</span><span style={{fontSize: 22, fontWeight: 600, color: col}}>{v}</span>
            </div>
          ))}
          <div style={{height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.08)', marginTop: 4}}><div style={{width: `${87 * outCubic(prog(b, WEAVE[0] + 1.2, WEAVE[0] + 1.9))}%`, height: '100%', borderRadius: 99, background: G, boxShadow: `0 0 12px rgba(${GR},0.8)`}} /></div>
        </div>
      )}
      {/* Le champ de saisie. */}
      <div style={{position: 'absolute', left: 960 - 630, top: PY - 50, width: 1260, height: 136, borderRadius: 34, background: 'rgba(22,22,24,0.86)', border: '1px solid rgba(255,255,255,0.12)', boxShadow: `0 20px 60px rgba(0,0,0,0.6), 0 0 ${40 * prog(b, TYPE[1], TYPE[1] + 0.2) * (1 - prog(b, WEAVE[0], WEAVE[0] + 0.6))}px rgba(${GR},0.6)`,
        display: 'flex', alignItems: 'center', padding: '0 22px', gap: 16, opacity: 1 - prog(b, 21.4, 21.9)}}>
        <SymbolSpin width={58} from={frameOf(toNew(16))} />
        <div style={{flex: 1}} />
        <div style={{background: G, color: '#00170b', fontWeight: 600, fontSize: 18, borderRadius: 999, padding: '12px 22px', transform: `scale(${1 - 0.08 * Math.exp(-Math.max(0, b - TYPE[1] - 0.1) * 10) * (b > TYPE[1] + 0.1 ? 1 : 0)})`}}>Créer</div>
      </div>
      {PROMPT.split('').map((ch, i) => {
        if (i >= typed) return null;
        const t0 = WEAVE[0] + i * 0.009, t = prog(b, t0, t0 + 0.7), e = outExpo(t);
        const target = toScreen(PATH[Math.round((i / (PROMPT.length - 1)) * 119)]);
        const [sx, sy] = posOf(i), mx = lerp(sx, target[0], 0.5), my = Math.min(sy, target[1]) - 220;
        const x = (1 - e) ** 2 * sx + 2 * (1 - e) * e * mx + e * e * target[0], y = (1 - e) ** 2 * sy + 2 * (1 - e) * e * my + e * e * target[1];
        const code = t > 0.18, glyph = code ? GLYPHS[(i * 7 + Math.floor(b * 12)) % GLYPHS.length] : ch;
        return (
          <span key={i} style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${lerp(1, 0.7, t)})`, fontFamily: FONT.mono, fontSize: 24, color: code ? G : '#fff',
            textShadow: code ? `0 0 14px rgba(${GR},0.9)` : undefined, opacity: t >= 1 ? 0 : 1 - Math.max(0, t - 0.85) * 6, whiteSpace: 'pre'}}>{glyph}</span>
        );
      })}
      {b < WEAVE[0] + 0.1 && typed < PROMPT.length + 1 && (
        <span style={{position: 'absolute', left: posOf(Math.min(typed, PROMPT.length - 1))[0] + (typed >= PROMPT.length ? CW : 0) - 6, top: posOf(Math.min(typed, PROMPT.length - 1))[1] - 16, width: 2.5, height: 32, background: G, opacity: Math.floor(b * 4) % 2 || b < TYPE[1] ? 1 : 0}} />
      )}
      {/* UNE PHRASE. UN INDICATEUR. */}
      <AbsoluteFill style={{background: `rgba(0,0,0,${dim})`}} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 6}}>
        {[['UNE PHRASE.', SLAM[0], '#fff'], ['UN INDICATEUR.', SLAM[1], G]].map(([line, at, col]) => (
          <div key={line as string} style={{display: 'flex', fontSize: 150, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1}}>
            {(line as string).split('').map((ch, i) => {
              const t0 = (at as number) + i * 0.045, k = prog(b, t0, t0 + 0.12);
              return <span key={i} style={{whiteSpace: 'pre', color: col as string, opacity: k, transform: `scale(${lerp(2.6, 1, outExpo(k))})`, filter: `blur(${(1 - k) * 14}px)`, display: 'inline-block',
                textShadow: col === G ? `0 0 ${30 * clamp(1 - (b - t0) / 1.5)}px rgba(${GR},0.8)` : undefined}}>{ch}</span>;
            })}
          </div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
