import {useId} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

/** Flou directionnel (x/y en px) : rien quand l'élément est immobile. */
export const DirBlur = ({x = 0, y = 0, children, style}: {x?: number; y?: number; children: ReactNode; style?: CSSProperties}) => {
  const id = 'mb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const on = Math.abs(x) > 0.25 || Math.abs(y) > 0.25;
  return (
    <div style={{...style, filter: on ? `url(#${id})` : style?.filter}}>
      {on && <svg width={0} height={0} style={{position: 'absolute'}}><filter id={id} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={`${Math.abs(x)} ${Math.abs(y)}`} /></filter></svg>}
      {children}
    </div>
  );
};

/** Grain argentique, change toutes les deux images. */
export const Grain = ({opacity = 0.07}: {opacity?: number}) => {
  const seed = Math.floor(useCurrentFrame() / 2) % 97;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity, mixBlendMode: 'screen'}}>
      <svg width="100%" height="100%">
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={seed} stitchTiles="stitch" /><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.55" /></filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

export const Vignette = () => <AbsoluteFill style={{pointerEvents: 'none', background: 'radial-gradient(ellipse 75% 70% at 50% 50%, transparent 60%, rgba(0,0,0,0.55) 100%)'}} />;
