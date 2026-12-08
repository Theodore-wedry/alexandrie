import {AbsoluteFill} from 'remotion';
import {clamp, lerp, outBack, outCubic, outExpo, prog} from '../math';
import {C, FONT, G, GR} from '../theme';
import {DATE_DAY, DATE_DOT, DATE_LINE, DATE_MONTH, FINAL} from '../timeline';
import {HDWordmark} from '../ui';

// Plan 11 : la date, en très grand. « 15 » frappe, « novembre » lettre à lettre, le point vert tombe.
const Slam = ({text, at, step, b, size}: {text: string; at: number; step: number; b: number; size: number}) => (
  <div style={{display: 'flex', fontSize: size, fontWeight: 600, letterSpacing: '-0.05em', lineHeight: 0.9}}>
    {text.split('').map((ch, i) => {
      const t0 = at + i * step, k = prog(b, t0, t0 + 0.14);
      return <span key={i} style={{display: 'inline-block', whiteSpace: 'pre', opacity: k, transform: `scale(${lerp(2.4, 1, outExpo(k))})`, filter: `blur(${(1 - k) * 16}px)`}}>{ch}</span>;
    })}
  </div>
);

export const DateBig = ({b}: {b: number}) => {
  const line = outCubic(prog(b, DATE_LINE, DATE_LINE + 0.5)), dot = prog(b, DATE_DOT, DATE_DOT + 0.35);
  const fall = dot < 0.6 ? (dot / 0.6) ** 2 : 1, bounce = dot >= 0.6 ? Math.abs(Math.sin(((dot - 0.6) / 0.4) * Math.PI)) * 0.25 * (1 - dot) : 0;
  const ring = prog(b, DATE_DOT + 0.2, DATE_DOT + 1.6), push = lerp(1, 1.05, prog(b, DATE_LINE, FINAL));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: '#fff', alignItems: 'center', justifyContent: 'center'}}>
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${push})`}}>
        <div style={{fontSize: 64, fontWeight: 400, color: C.muted, letterSpacing: `${lerp(0.3, 0.02, line)}em`, opacity: line, marginBottom: 18}}>Disponible le</div>
        <div style={{display: 'flex', alignItems: 'baseline', gap: 64}}>
          <Slam text="15" at={DATE_DAY} step={0.08} b={b} size={236} />
          <div style={{display: 'flex', alignItems: 'baseline'}}>
            <Slam text="novembre" at={DATE_MONTH} step={0.08} b={b} size={236} />
            <span style={{position: 'relative', display: 'inline-block', width: 52, height: 52, marginLeft: 8}}>
              {dot > 0 && <span style={{position: 'absolute', inset: 0, borderRadius: '50%', background: G, boxShadow: `0 0 40px rgba(${GR},0.8)`, transform: `translateY(${(fall < 1 ? -(1 - fall) * 420 : -bounce * 420)}px)`}} />}
              {ring > 0 && ring < 1 && <span style={{position: 'absolute', left: 26 - 300, top: 26 - 300, width: 600, height: 600, borderRadius: '50%', border: `${lerp(6, 1, ring)}px solid rgba(${GR},${0.8 * (1 - ring)})`, transform: `scale(${outCubic(ring)})`}} />}
            </span>
          </div>
        </div>
      </div>
      <div style={{position: 'absolute', bottom: 110, opacity: outCubic(prog(b, DATE_DOT + 0.5, DATE_DOT + 1.2)), transform: `scale(${outBack(clamp(prog(b, DATE_DOT + 0.5, DATE_DOT + 1.2)))})`}}><HDWordmark h={56} /></div>
      <div style={{position: 'absolute', bottom: 48, fontSize: 16, color: C.muted, opacity: 0.8 * prog(b, DATE_DOT + 0.8, DATE_DOT + 1.5)}}>Version test · pas un conseil en investissement</div>
    </AbsoluteFill>
  );
};
