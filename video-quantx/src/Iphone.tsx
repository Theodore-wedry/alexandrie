import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {Film} from './Film';
import {lerp} from './math';
import {FONT} from './theme';
import {beatOf} from './timeline';
import {HDWordmark} from './ui';
import {framing, VERT} from './vertical';

// La version iPhone : même film, recadré sur l'essentiel de chaque plan, logo au-dessus, légendes en gros dessous.
export const Vertical = () => {
  const n = beatOf(useCurrentFrame());
  VERT.on = true; VERT.captions = [];
  const {x, s} = framing(n), clampX = Math.min(1920 - 540 / s, Math.max(540 / s, x));
  const top = 960 - 540 * s, chrome = n < 142.6 ? 1 : 0;
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: 540 - clampX * s, top, width: 1920, height: 1080, transform: `scale(${s})`, transformOrigin: '0 0'}}>
        <Film />
      </div>
      {/* Fondus en haut et en bas de l'image, pour qu'elle se fonde dans le noir. */}
      <div style={{position: 'absolute', left: 0, right: 0, top: top - 2, height: 60, background: 'linear-gradient(#000, transparent)'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: top + 1080 * s - 58, height: 60, background: 'linear-gradient(transparent, #000)'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', opacity: chrome}}><HDWordmark h={64} /></div>
      <Captions />
    </AbsoluteFill>
  );
};
/** Rendu après le film : il lit les légendes que les plans ont déposées pendant ce rendu. */
const Captions = () => (
  <>
    {VERT.captions.map((c, i) => (
      <div key={i} style={{position: 'absolute', left: 60, right: 60, top: 1440, textAlign: 'center', overflow: 'hidden', paddingBottom: 10}}>
        <div style={{fontFamily: FONT.ui, fontSize: 72, fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.035em', color: '#fff', transform: `translateY(${lerp(100, 0, c.k) - c.out * 100}%)`, opacity: 1 - c.out}}>{c.node}</div>
      </div>
    ))}
  </>
);
