import type {ReactNode} from 'react';
import {AbsoluteFill} from 'remotion';
import {clamp, fmt, hit, lerp, outBack, outCubic, prog, rng} from '../math';
import {C, FONT, G, GR} from '../theme';
import {NEW} from '../timeline';
import {Caption, glass, live, Logo, Pct, Toast} from '../ui';

// Nouveaux plans de la visite : Portefeuille, puis Graphique avec chaque outil, un par temps.
/** Étiquette néon qui pointe un outil. */
export const Tag = ({b, at, x, y, children, until = 2.2}: {b: number; at: number; x: number; y: number; children: ReactNode; until?: number}) => {
  const k = outBack(prog(b, at, at + 0.3)), out = prog(b, at + until, at + until + 0.3);
  if (k <= 0 || out >= 1) return null;
  return <div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${k})`, opacity: 1 - out, fontFamily: FONT.ui, fontSize: 18, fontWeight: 600, color: '#fff', padding: '8px 16px', borderRadius: 999, background: 'rgba(0,0,0,0.75)', border: `1px solid rgba(${GR},0.7)`, boxShadow: `0 0 24px rgba(${GR},0.35)`, whiteSpace: 'nowrap', zIndex: 4}}>{children}</div>;
};
export const Kicker = ({b, at, n, text}: {b: number; at: number; n: string; text: string}) => {
  const k = outCubic(prog(b, at, at + 0.4));
  return <div style={{position: 'absolute', left: 110, top: 54, fontFamily: FONT.ui, display: 'flex', gap: 14, alignItems: 'baseline', opacity: k, transform: `translateY(${(1 - k) * 14}px)`}}><span style={{fontSize: 22, color: G, fontWeight: 600}}>{n}</span><span style={{fontSize: 34, fontWeight: 600, color: '#fff', letterSpacing: '-0.02em'}}>{text}</span></div>;
};

/* ───── Portefeuille ───── */
const CURVE = (() => { const r = rng(4); let v = 100; return Array.from({length: 60}, (_, i) => (v += (r() - 0.42) * 2.2 + Math.sin(i / 7) * 0.4)); })();
const ALLOC = [['Actions', 46, '#F4F4F5'], ['ETF', 28, G], ['Crypto', 14, '#8A8A93'], ['Liquidités', 12, '#3A3A40']] as const;
const POS = [['aapl', 'Apple', 9840, 6.2], ['nvda', 'Nvidia', 12380, 14.8], ['btc', 'Bitcoin', 7920, 9.4], ['eth', 'Ethereum', 3150, -2.3]] as const;

export const Folio = ({b}: {b: number}) => {
  const a = NEW.folio[0], tilt = lerp(12, 3, outCubic(prog(b, a, a + 2))), sc = lerp(1.08, 1, outCubic(prog(b, a, a + 3)));
  const v = lerp(40000, 48362.57, outCubic(prog(b, a + 0.4, a + 2.4))), draw = outCubic(prog(b, a + 0.8, a + 3));
  const cw = 820, ch = 200, lo = Math.min(...CURVE), hi = Math.max(...CURVE);
  const path = CURVE.map((y, i) => `${i ? 'L' : 'M'}${((i / 59) * cw).toFixed(1)},${(ch - ((y - lo) / (hi - lo)) * ch).toFixed(1)}`).join('');
  const ring = outCubic(prog(b, a + 1, a + 2.6)), R = 100, CC = 2 * Math.PI * R;
  let acc = 0;
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 60% 50% at 50% 50%, rgba(${GR},0.10) 0%, transparent 70%)`}} />
      <Kicker b={b} at={a} n="02" text="Portefeuille" />
      <AbsoluteFill style={{perspective: 1600}}>
        <div style={{position: 'absolute', left: 110, top: 120, width: 1700, height: 700, transform: `rotateX(${tilt}deg) scale(${sc})`, transformOrigin: '50% 60%'}}>
          <div style={{...glass, position: 'absolute', left: 0, top: 0, width: 960, height: 400, padding: 32, boxSizing: 'border-box'}}>
            <div style={{fontSize: 18, color: C.muted}}>Portefeuille démo</div>
            <div style={{fontSize: 80, fontWeight: 600, letterSpacing: '-0.05em', marginTop: 4}}>{fmt(v)} €</div>
            <Pct v={4.82 * prog(b, a + 0.4, a + 2.4)} size={22} />
            <svg width={cw} height={ch + 20} style={{position: 'absolute', left: 40, bottom: 24, overflow: 'visible'}}>
              <defs><linearGradient id="fa" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={G} stopOpacity={0.35} /><stop offset="1" stopColor={G} stopOpacity={0} /></linearGradient><clipPath id="fc"><rect x={0} y={-20} width={cw * draw} height={ch + 40} /></clipPath></defs>
              <g clipPath="url(#fc)"><path d={`${path}L${cw},${ch}L0,${ch}Z`} fill="url(#fa)" /><path d={path} fill="none" stroke={G} strokeWidth={3} style={{filter: `drop-shadow(0 0 8px rgba(${GR},0.8))`}} /></g>
            </svg>
          </div>
          <div style={{...glass, position: 'absolute', left: 990, top: 0, width: 710, height: 400, padding: 32, boxSizing: 'border-box'}}>
            <div style={{fontSize: 18, color: C.muted}}>Répartition</div>
            <svg width={240} height={240} style={{position: 'absolute', left: 40, top: 100}}>
              <g transform="rotate(-90 120 120)">
                {ALLOC.map(([n, p, c]) => { const len = (p / 100) * CC * ring, off = -acc * CC * ring; acc += p / 100; return <circle key={n} cx={120} cy={120} r={R} fill="none" stroke={c} strokeWidth={34} strokeDasharray={`${Math.max(0, len - 4)} ${CC}`} strokeDashoffset={off} />; })}
              </g>
            </svg>
            <div style={{position: 'absolute', left: 330, top: 135, display: 'flex', flexDirection: 'column', gap: 18}}>
              {ALLOC.map(([n, p, c], i) => { const k = outCubic(prog(b, a + 1.5 + i * 0.25, a + 2 + i * 0.25)); return <div key={n} style={{display: 'flex', alignItems: 'center', gap: 12, fontSize: 22, opacity: k, transform: `translateX(${(1 - k) * 20}px)`}}><span style={{width: 14, height: 14, borderRadius: 4, background: c}} />{n}<b style={{marginLeft: 8}}>{p} %</b></div>; })}
            </div>
          </div>
          <div style={{...glass, position: 'absolute', left: 0, top: 425, width: 1700, height: 275, padding: '18px 36px', boxSizing: 'border-box'}}>
            <div style={{fontSize: 18, color: C.muted, marginBottom: 8}}>Positions</div>
            {POS.map(([s, n, amt, p], i) => { const k = outCubic(prog(b, a + 2 + i * 0.3, a + 2.5 + i * 0.3)); return (
              <div key={n} style={{display: 'flex', alignItems: 'center', gap: 18, height: 56, borderTop: i ? '1px solid rgba(255,255,255,0.06)' : undefined, opacity: k, transform: `translateY(${(1 - k) * 18}px)`}}>
                <Logo s={s} size={36} /><div style={{fontSize: 21, fontWeight: 600, flex: 1}}>{n}</div><div style={{fontSize: 21, fontWeight: 600, width: 180, textAlign: 'right'}}>{fmt(amt, 0)} €</div><div style={{width: 120, textAlign: 'right'}}><Pct v={p} size={18} /></div>
              </div>); })}
          </div>
        </div>
      </AbsoluteFill>
      <Toast b={b} at={a + 2.5} i={0} title="QuantX · Versement" until={4}>Versement programmé : <b>1 000 €</b> sur l’ETF Monde</Toast>
      <Toast b={b} at={a + 4} i={1} title="QuantX · Dividende" until={2.6}>Dividende Apple reçu : <b style={{color: G}}>+48,20 €</b></Toast>
      <Caption b={b} at={a + 0.25} dur={6.5}>Tout ton argent. Un seul écran.</Caption>
    </AbsoluteFill>
  );
};

/* ───── Graphique ───── */
const N = 46, X0 = 160, X1 = 1760, PT = 290, PB = 660, VB = 800;
const series = (seed: number, amp: number, per: number, trend: number) => {
  const r = rng(seed); let p = 100;
  return Array.from({length: N}, (_, i) => { const o = p; p = 100 + i * trend + amp * Math.sin(i / per) + (r() - 0.5) * 3; return {o, c: p, h: Math.max(o, p) + 1 + r() * 2.5, l: Math.min(o, p) - 1 - r() * 2.5, v: 30 + r() * 40}; });
};
const SETS = [series(3, 4, 1.7, 0.05), series(5, 9, 4, 0.4), series(9, 14, 2.6, 1.6)];
const AMD_LINE = (() => { const r = rng(17); let p = 0; return Array.from({length: N}, (_, i) => (p += (r() - 0.45) * 2.6 + Math.sin(i / 3) * 0.6)); })();
const T = (k: number) => NEW.chart[0] + k; // repères du plan, en beats depuis son début

export const Chart = ({b}: {b: number}) => {
  const m1 = outCubic(prog(b, T(0.75), T(1.1))), m2 = outCubic(prog(b, T(1.5), T(1.85))), tf = b < T(1.5) ? m1 : 1 + m2;
  const sa = SETS[Math.min(2, Math.floor(tf))], sb = SETS[Math.min(2, Math.floor(tf) + 1)], f = tf % 1;
  const cs = sa.map((c, i) => ({o: lerp(c.o, sb[i].o, f), c: lerp(c.c, sb[i].c, f), h: lerp(c.h, sb[i].h, f), l: lerp(c.l, sb[i].l, f), v: lerp(c.v, sb[i].v, f)}));
  const lo = Math.min(...cs.map((c) => c.l)) - 2, hi = Math.max(...cs.map((c) => c.h)) + 2;
  const Y = (v: number) => PB - ((v - lo) / (hi - lo)) * (PB - PT), cw = (X1 - X0) / N, X = (i: number) => X0 + (i + 0.5) * cw;
  const tr = outCubic(prog(b, T(2.5), T(3))), ty = (i: number) => lerp(Y(cs[12].l), Y(cs[28].l), (i - 12) / 16);
  const fib = prog(b, T(3.5), T(4.1)), fl = Math.min(...cs.map((c) => c.l)), fh = Math.max(...cs.map((c) => c.h));
  const vol = outCubic(prog(b, T(4.5), T(5))), prof = outCubic(prog(b, T(4.8), T(5.3)));
  const amd = outCubic(prog(b, T(7), T(7.6))), alert = outCubic(prog(b, T(8.25), T(8.7))), pos = outCubic(prog(b, T(9.5), T(10)));
  const last = cs[N - 1].c, buyY = Y(last), slY = Y(last - 9), tpY = Y(last + 12), alY = Y(last + 6);
  const zoom = lerp(1.04, 1, outCubic(prog(b, T(0), T(1.5)))), price = live(142.38, b, 3);
  const line = (y: number, color: string, dash: string, k: number, label: string, x = X1 - 10) => k > 0 && (
    <g opacity={k}><line x1={X0} x2={X0 + (X1 - X0) * k} y1={y} y2={y} stroke={color} strokeWidth={2} strokeDasharray={dash} /><g transform={`translate(${x},${y})`}><rect x={-150} y={-15} width={150} height={30} rx={15} fill="#000" stroke={color} /><text x={-75} y={6} textAnchor="middle" fontSize={15} fontWeight={600} fill={color}>{label}</text></g></g>
  );
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: C.text, fontVariantNumeric: 'tabular-nums'}}>
      <Kicker b={b} at={T(0)} n="03" text="Graphique" />
      <AbsoluteFill style={{transform: `scale(${zoom})`}}>
        <div style={{...glass, position: 'absolute', left: 110, top: 130, width: 1700, height: 700}} />
        <div style={{position: 'absolute', left: X0, top: 168, display: 'flex', alignItems: 'center', gap: 16}}>
          <Logo s="nvda" size={50} />
          <div><div style={{fontSize: 17, color: C.muted}}>Nvidia · NVDA</div><div style={{fontSize: 38, fontWeight: 600, letterSpacing: '-0.03em'}}>{fmt(price)} € <Pct v={3.21} size={19} /></div></div>
        </div>
        <div style={{position: 'absolute', left: 1440, top: 180, display: 'flex', gap: 4, background: '#161618', padding: 4, borderRadius: 999}}>
          {['1J', '1S', '1M', '1A'].map((n, i) => { const act = (i === 0 && b < T(0.75)) || (i === 1 && b >= T(0.75) && b < T(1.5)) || (i === 3 && b >= T(1.5)); return <div key={n} style={{fontSize: 16, fontWeight: 600, padding: '9px 18px', borderRadius: 999, background: act ? '#F4F4F5' : 'transparent', color: act ? '#0B0B0C' : C.muted}}>{n}</div>; })}
        </div>
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
          <defs><clipPath id="amdc"><rect x={X0} y={0} width={(X1 - X0) * amd} height={1080} /></clipPath></defs>
          {[0.25, 0.5, 0.75].map((k) => <line key={k} x1={X0} x2={X1} y1={lerp(PT, PB, k)} y2={lerp(PT, PB, k)} stroke="rgba(255,255,255,0.05)" />)}
          {cs.map((c, i) => { const h = (c.v / 70) * 90 * vol; return <rect key={'v' + i} x={X(i) - cw * 0.32} y={VB - h * 0.8} width={cw * 0.64} height={h * 0.8} fill="rgba(255,255,255,0.14)" />; })}
          {Array.from({length: 12}, (_, k) => { const w = (24 + 90 * Math.exp(-((k - 6) ** 2) / 8)) * prof; return <rect key={'p' + k} x={X1 - w} y={lerp(PT, PB, k / 12) + 2} width={w} height={(PB - PT) / 12 - 4} fill={`rgba(${GR},0.12)`} />; })}
          {[0, 0.236, 0.382, 0.5, 0.618, 1].map((k, j) => { const p = outCubic(prog(fib, j * 0.08, j * 0.08 + 0.5)), y = Y(fh - (fh - fl) * k); return p > 0 && <g key={k}><line x1={X0} x2={X0 + (X1 - X0) * p} y1={y} y2={y} stroke="rgba(255,255,255,0.35)" strokeDasharray="5 6" /><text x={X0 + 8} y={y - 6} fontSize={14} fill={C.muted}>{(k * 100).toFixed(1).replace('.0', '').replace('.', ',')} %</text></g>; })}
          {cs.map((c, i) => { const up = c.c >= c.o, x = X(i); return <g key={i}><line x1={x} x2={x} y1={Y(c.h)} y2={Y(c.l)} stroke={up ? G : 'rgba(255,255,255,0.6)'} strokeWidth={1.6} /><rect x={x - cw * 0.3} y={Y(Math.max(c.o, c.c))} width={cw * 0.6} height={Math.max(2, Math.abs(Y(c.o) - Y(c.c)))} rx={2} fill={up ? `rgba(${GR},0.85)` : 'rgba(255,255,255,0.08)'} stroke={up ? G : 'rgba(255,255,255,0.6)'} strokeWidth={1.3} /></g>; })}
          {tr > 0 && <line x1={X(8)} y1={ty(8)} x2={lerp(X(8), X(N - 1), tr)} y2={lerp(ty(8), ty(N - 1), tr)} stroke="#fff" strokeWidth={2.5} style={{filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.6))'}} />}
          <path clipPath="url(#amdc)" d={AMD_LINE.map((v, i) => `${i ? 'L' : 'M'}${X(i)},${Y(lerp(lo, hi, 0.25 + v / 60))}`).join('')} fill="none" stroke="#8A8A93" strokeWidth={2.6} />
          {[9, 22, 37].map((k, j) => { const p = outBack(prog(b, T(5.75) + j * 0.12, T(6.05) + j * 0.12)); return p > 0 && <g key={k} transform={`translate(${X(k)},${Y(cs[k].h) - 26}) scale(${p})`}><circle r={13} fill="#000" stroke={G} strokeWidth={2} /><text y={5} textAnchor="middle" fontSize={13} fontWeight={700} fill={G}>A</text></g>; })}
          {line(alY, '#fff', '3 6', alert, 'Alerte · 150 €')}
          {line(tpY, G, '8 6', pos, 'Take profit')}
          {line(buyY, '#fff', '2 4', pos, 'Achat démo')}
          {line(slY, '#8A8A93', '8 6', pos, 'Stop loss')}
        </svg>
        {b >= T(6.3) && b < T(7.5) && <div style={{...glass, position: 'absolute', left: X(37) - 170, top: Y(cs[37].h) - 140, borderRadius: 18, padding: '14px 20px', fontSize: 19, fontWeight: 600, transform: `scale(${outBack(prog(b, T(6.3), T(6.6)))})`, opacity: 1 - prog(b, T(7.2), T(7.5))}}>Résultats trimestriels — <span style={{color: G}}>+8 %</span></div>}
        {pos > 0 && (
          <div style={{position: 'absolute', left: 760, top: 176, display: 'flex', gap: 12, alignItems: 'center'}}>
            <div style={{background: G, color: '#00170b', fontWeight: 700, fontSize: 19, padding: '12px 26px', borderRadius: 999, transform: `scale(${1 - 0.1 * hit(b, T(9.5), 10)})`, boxShadow: `0 0 30px rgba(${GR},0.5)`}}>Acheter</div>
            <div style={{border: '1px solid rgba(255,255,255,0.3)', fontWeight: 600, fontSize: 19, padding: '12px 26px', borderRadius: 999}}>Vendre</div>
            <div style={{marginLeft: 10, fontSize: 15, color: G, border: `1px solid rgba(${GR},0.5)`, borderRadius: 999, padding: '6px 12px', opacity: outCubic(prog(b, T(10.5), T(11)))}}>Mode démo</div>
          </div>
        )}
      </AbsoluteFill>
      <Tag b={b} at={T(0.75)} x={1540} y={250}>Unité de temps</Tag>
      <Tag b={b} at={T(2.6)} x={X(30)} y={ty(30) + 60}>Ligne de tendance</Tag>
      <Tag b={b} at={T(3.6)} x={X0 + 420} y={Y(fh - (fh - fl) * 0.618) - 34}>Fibonacci</Tag>
      <Tag b={b} at={T(4.6)} x={X(6)} y={VB - 100}>Volume</Tag>
      <Tag b={b} at={T(5)} x={X1 - 130} y={PT + 60}>Profil de volume</Tag>
      <Tag b={b} at={T(5.8)} x={X(9)} y={Y(cs[9].h) - 80}>Actualités</Tag>
      <Tag b={b} at={T(7.1)} x={X(40)} y={Y(lerp(lo, hi, 0.25 + AMD_LINE[40] / 60)) + 46}>Comparer · AMD</Tag>
      <Tag b={b} at={T(8.4)} x={X(20)} y={alY - 40}>Alertes</Tag>
      <Tag b={b} at={T(9.9)} x={X(20)} y={slY + 42} until={2.5}>Stop loss et take profit</Tag>
      <Toast b={b} at={T(8.6)} title="Alerte · Nvidia" until={3}>Nvidia vient de toucher <b>150 €</b></Toast>
      <Caption b={b} at={T(0.25)} dur={6}>Tous les outils d’un pro.</Caption>
      <Caption b={b} at={T(6.5)} dur={6}>Alertes, positions, garde-fous.</Caption>
    </AbsoluteFill>
  );
};
