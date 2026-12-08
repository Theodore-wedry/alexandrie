import {AbsoluteFill} from 'remotion';
import {hit, lerp, outCubic, outExpo, prog} from '../math';
import {IMPACT, LOCK} from '../timeline';
import {HDWordmark, hdRatio} from '../ui';

// Plan 10 : silence, puis sur l'impact « QuantX. » arrive en très grand, seul. La date a ensuite son propre plan.
const WH = 230, WW = WH * hdRatio;

export const Logo = ({b}: {b: number}) => {
  if (b < IMPACT) return <AbsoluteFill style={{background: '#000'}} />;
  const k = outExpo(prog(b, IMPACT, IMPACT + 0.5)), settle = lerp(1.04, 1, outCubic(prog(b, IMPACT + 0.5, 62)));
  const flash = hit(b, IMPACT, 7), flare = prog(b, LOCK - 0.5, LOCK + 0.7);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <div style={{position: 'absolute', left: 960 - WW / 2, top: 540 - WH / 2, transform: `scale(${lerp(1.8, 1, k) * settle})`, filter: `blur(${(1 - k) * 18}px)`, opacity: k}}>
        <HDWordmark h={WH} />
      </div>
      {/* Un reflet blanc qui balaie le mot. */}
      {flare > 0 && flare < 1 && <div style={{position: 'absolute', left: lerp(300, 1620, outCubic(flare)) - 80, top: 380, width: 160, height: 320, transform: 'skewX(-18deg)', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.5), transparent)', mixBlendMode: 'screen', opacity: Math.sin(flare * Math.PI)}} />}
      {flash > 0.02 && <AbsoluteFill style={{background: `rgba(255,255,255,${flash * 0.85})`}} />}
    </AbsoluteFill>
  );
};
