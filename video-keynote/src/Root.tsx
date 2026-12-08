import {Composition} from 'remotion';
import {DURATION, Keynote} from './Keynote';

/** Même format que la keynote d’origine : 1920×1080, 30 i/s, 58 s (54 s d’origine + 4 s de titre YCAP 1). */
export const Root = () => (
  <Composition id="Keynote" component={Keynote} width={1920} height={1080} fps={30} durationInFrames={DURATION} />
);
