import {AbsoluteFill, Audio, staticFile, useCurrentFrame} from 'remotion';
import {Grain, Vignette} from './fx';
import {hit, noise} from './math';
import {Genesis} from './shots/Genesis';
import {Terminal} from './shots/Terminal';
import {City} from './shots/City';
import {Indicator} from './shots/Indicator';
import {Herzig} from './shots/Herzig';
import {Home} from './shots/Home';
import {Logo} from './shots/Logo';
import {DateBig} from './shots/DateBig';
import {Final} from './shots/Final';
import {Chart, Folio} from './shots/Tour';
import {Markets} from './shots/Markets';
import {Strategies} from './shots/Strategies';
import {Night, Phone} from './shots/Always';
import {Build} from './shots/Build';
import {Choose, Explain} from './shots/Guide';
import {beatOf, BLACK, DROP2, IMPACT, NEW, SHOT, toOrig} from './timeline';

const on = (b: number, [a, z]: readonly [number, number], pre = 0, post = 0) => b >= a - pre && b < z + post;

export const Film = () => {
  const n = beatOf(useCurrentFrame());
  // Les plans d'origine reçoivent leur propre temps (o) ; les nouveaux plans, le temps du film (n).
  const o = toOrig(n), b = o ?? -1000;
  // Secousse de caméra sur les trois impacts.
  const k = o === null ? 0 : hit(b, 0, 3) + hit(b, DROP2, 3) + hit(b, IMPACT, 2.5);
  const shake = k > 0.01 ? `translate(${noise(b * 40) * 14 * k}px, ${noise(b * 40 + 9) * 10 * k}px) scale(${1 + 0.02 * k})` : undefined;
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: shake}}>
        {o !== null && b < SHOT.riser[1] && <Genesis b={b} />}
        {o !== null && on(b, SHOT.city, 0.5) && <City b={b} />}
        {o !== null && on(b, SHOT.terminal) && <Terminal b={b} />}
        {on(n, NEW.home) && <Markets b={n} />}
        {on(n, NEW.folio) && <Folio b={n} />}
        {on(n, NEW.chart) && <Chart b={n} />}
        {o !== null && on(b, SHOT.indicator) && <Indicator b={b} />}
        {on(n, NEW.build) && <Build b={n} />}
        {on(n, NEW.strat) && <Strategies b={n} />}
        {o !== null && b >= SHOT.arrival[0] && b < SHOT.herzig[1] && <Herzig b={b} />}
        {on(n, NEW.explain) && <Explain b={n} />}
        {on(n, NEW.choose) && <Choose b={n} />}
        {on(n, NEW.night) && <Night b={n} />}
        {on(n, NEW.phone) && <Phone b={n} />}
        {o !== null && b >= SHOT.home[0] && b < BLACK && <Home b={b} />}
        {o !== null && b >= BLACK && b < SHOT.logo[1] && <Logo b={b} />}
        {o !== null && on(b, SHOT.date) && <DateBig b={b} />}
        {o !== null && b >= SHOT.final[0] && <Final b={b} />}
      </AbsoluteFill>
      <Vignette />
      <Grain />
      <Audio src={staticFile('music.mp3')} />
    </AbsoluteFill>
  );
};
