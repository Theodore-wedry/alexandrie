import {Composition} from 'remotion';
import './theme';
import {DURATION, FPS} from './timeline';
import {Video} from './Video';

export const Root = () => (
  <>
    <Composition id="AlmaVertical" component={Video} width={1080} height={1920} fps={FPS} durationInFrames={DURATION} />
    <Composition id="AlmaWide" component={Video} width={1920} height={1080} fps={FPS} durationInFrames={DURATION} />
  </>
);
