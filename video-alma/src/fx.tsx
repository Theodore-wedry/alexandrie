import {useId} from 'react';
import type {CSSProperties, FC, ReactNode} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import type {TransitionPresentation, TransitionPresentationComponentProps} from '@remotion/transitions';
import {dropDot} from './drop';
import {C} from './theme';

/** Directional (motion) blur: x/y in px. Falls back to nothing when the element is still. */
export const DirBlur = ({x = 0, y = 0, children, style}: {x?: number; y?: number; children: ReactNode; style?: CSSProperties}) => {
  const id = 'mb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const on = Math.abs(x) > 0.25 || Math.abs(y) > 0.25;
  return (
    <div style={{...style, filter: on ? `url(#${id})` : undefined}}>
      {on && (
        <svg width={0} height={0} style={{position: 'absolute'}}>
          <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={`${Math.abs(x)} ${Math.abs(y)}`} />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
};

/* ───── transitions ───── */

type Dir = {axis: 'x' | 'y'};
// Whip: both scenes travel fast along one axis, smeared by a directional blur at peak speed.
const Whip: FC<TransitionPresentationComponentProps<Dir>> = ({children, presentationDirection, presentationProgress: p, passedProps}) => {
  const {width, height} = useVideoConfig();
  const span = passedProps.axis === 'x' ? width : height;
  const offset = presentationDirection === 'entering' ? (1 - p) * span * 0.55 : -p * span * 0.55;
  const blur = Math.sin(Math.PI * p) * 34;
  const t = passedProps.axis === 'x' ? `translateX(${offset}px)` : `translateY(${offset}px)`;
  return (
    <AbsoluteFill style={{transform: t, opacity: presentationDirection === 'entering' ? Math.min(1, p * 2.2) : 1 - Math.max(0, p - 0.55) * 2.2}}>
      <DirBlur x={passedProps.axis === 'x' ? blur : 0} y={passedProps.axis === 'y' ? blur : 0} style={{position: 'absolute', inset: 0}}>
        {children}
      </DirBlur>
    </AbsoluteFill>
  );
};
export const whip = (axis: 'x' | 'y' = 'x'): TransitionPresentation<Dir> => ({component: Whip, props: {axis}});

// Zoom-through: the old scene rushes towards the camera and fades, the new one settles from slightly small.
const Zoom: FC<TransitionPresentationComponentProps<Record<string, never>>> = ({children, presentationDirection, presentationProgress: p}) => {
  const entering = presentationDirection === 'entering';
  const scale = entering ? 0.86 + 0.14 * p : 1 + 0.6 * p;
  const opacity = entering ? Math.min(1, p * 1.6) : 1 - p;
  return (
    <AbsoluteFill style={{transform: `scale(${scale})`, opacity, filter: `blur(${(entering ? 1 - p : p) * 10}px)`}}>
      {children}
    </AbsoluteFill>
  );
};
export const zoom = (): TransitionPresentation<Record<string, never>> => ({component: Zoom, props: {}});

/* ───── type pieces ───── */

/** A line that rises out of an invisible baseline (k: 0 → hidden, 1 → in place, may overshoot). */
export const Mask = ({k, out = 0, children, style}: {k: number; out?: number; children: ReactNode; style?: CSSProperties}) => (
  <div style={{overflow: 'hidden', paddingBottom: '0.18em', marginBottom: '-0.18em', paddingTop: '0.05em', ...style}}>
    <div style={{transform: `translateY(${(1 - k) * 110 - out * 110}%)`}}>{children}</div>
  </div>
);

/** The green dot of the wordmarks: falls, squashes on impact, two small rebounds; optional soft wave. */
export const FallingDot = ({b, land, height = 1.6, ring = 0, pulse = 0}: {b: number; land: number; height?: number; ring?: number; pulse?: number}) => {
  const d = dropDot(b, land, {height});
  const centred: CSSProperties = {position: 'absolute', left: '50%', top: '50%', borderRadius: '50%', transform: 'translate(-50%, -50%)'};
  const waves = ring > 0 && d.since >= 0 ? [0, 0.16] : [];
  return (
    <span style={{position: 'relative', display: 'inline-block', width: '0.095em', height: '0.095em', marginLeft: '0.045em', verticalAlign: 'baseline', opacity: d.visible ? 1 : 0}}>
      {d.since >= 0 && ring > 0 && (
        <span style={{...centred, width: '1em', height: '1em', background: `radial-gradient(circle, ${C.dot} 0%, transparent 62%)`, opacity: ring * 0.14 * Math.exp(-d.since / 0.8)}} />
      )}
      {waves.map((delay) => {
        const u = Math.min(1, Math.max(0, d.since - delay) / 1);
        if (u <= 0 || u >= 1) return null;
        const r = 0.06 + 0.9 * (1 - (1 - u) ** 3);
        return <span key={delay} style={{...centred, width: `${2 * r}em`, height: `${2 * r}em`, border: `${Math.max(1, 3 * (1 - u))}px solid ${C.dot}`, opacity: ring * 0.3 * (1 - u)}} />;
      })}
      <span style={{position: 'absolute', inset: 0, borderRadius: '50%', background: C.dot, transform: `translateY(${d.y}em) scale(${d.sx * (1 + 0.45 * pulse)}, ${d.sy * (1 + 0.45 * pulse)})`, transformOrigin: '50% 100%'}} />
    </span>
  );
};
