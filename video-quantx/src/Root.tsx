import {Composition} from 'remotion';
import './theme';
import {Film} from './Film';
import {Vertical} from './Iphone';
import {DURATION, FPS} from './timeline';

// 1920×1080 à 60 i/s ; la 4K se rend avec --scale=2 (les canvas suivent la densité de pixels).
// QuantXVertical : la version iPhone (1080×1920), même film recadré plan par plan.
export const Root = () => (
  <>
    <Composition id="QuantX" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={DURATION} />
    <Composition id="QuantXVertical" component={Vertical} width={1080} height={1920} fps={FPS} durationInFrames={DURATION} />
  </>
);
