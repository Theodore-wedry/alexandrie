// Images de contrôle : node scripts/stills.mjs <secondes...>  (enveloppe `npx remotion still`)
import {execFileSync} from 'node:child_process';
import {FPS} from '../src/timeline.ts';
const args = process.argv.slice(2), vert = args[0] === '--vertical', id = vert ? 'QuantXVertical' : 'QuantX';
for (const s of args.filter((a) => a !== '--vertical').map(Number)) {
  const out = `out/stills/${vert ? 'v-' : ''}${s.toFixed(2)}.png`;
  execFileSync('npx', ['remotion', 'still', 'src/index.ts', id, out, `--frame=${Math.round(s * FPS)}`, '--scale=0.5', '--log=error'], {stdio: 'inherit'});
  console.log(out);
}
