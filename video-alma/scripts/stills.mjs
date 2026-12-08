// Review stills: node scripts/stills.mjs <composition> <seconds...>  (wraps `npx remotion still`)
import {execFileSync} from 'node:child_process';
import {FPS} from '../src/timeline.ts';
const [id, ...times] = process.argv.slice(2);
for (const s of times.map(Number)) {
  const out = `out/stills/${id}-${s.toFixed(2)}.png`;
  execFileSync('npx', ['remotion', 'still', 'src/index.ts', id, out, `--frame=${Math.round(s * FPS)}`, '--scale=0.5', '--log=error'], {stdio: 'ignore'});
  console.log(out);
}
