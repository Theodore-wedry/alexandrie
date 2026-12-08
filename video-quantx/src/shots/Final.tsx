import {AbsoluteFill} from 'remotion';
import {lerp, outCubic, prog} from '../math';
import {C, FONT, G} from '../theme';
import {FINAL, frameOf, SHOT, toNew} from '../timeline';
import {HDWordmark, SymbolSpin} from '../ui';

// Plan final (6 s) : le symbole d'Alexandrie tourne, s'arrête, repart (la vidéo de Théodore, en boucle de 2,5 s) ;
// « QuantX. » et la date restent à l'écran jusqu'à la fin.
export const Final = ({b}: {b: number}) => {
  const k = outCubic(prog(b, FINAL, FINAL + 1)), drift = lerp(1, 1.03, prog(b, FINAL, SHOT.final[1]));
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT.ui, color: '#fff', alignItems: 'center'}}>
      <div style={{position: 'absolute', top: 120, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${drift})`}}>
        <div style={{opacity: k, transform: `translateY(${(1 - k) * 30}px)`}}><SymbolSpin width={560} from={frameOf(toNew(FINAL))} /></div>
        <div style={{marginTop: 115, opacity: k, position: 'relative', zIndex: 2}}><HDWordmark h={150} /></div>
        <div style={{marginTop: 50, position: 'relative', zIndex: 2, fontSize: 64, fontWeight: 600, letterSpacing: '-0.035em', opacity: outCubic(prog(b, FINAL + 0.4, FINAL + 1.2))}}>
          Disponible le 15 novembre<span style={{color: G}}>.</span>
        </div>
      </div>
      <div style={{position: 'absolute', bottom: 44, fontSize: 16, color: C.muted, opacity: 0.8 * k}}>Version test · pas un conseil en investissement</div>
    </AbsoluteFill>
  );
};
