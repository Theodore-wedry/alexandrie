const { chromium } = require('playwright');
const { spawn } = require('child_process');
const mode = process.argv[2] || 'stills';
(async () => {
  const b = await chromium.launch({args:['--allow-file-access-from-files']});
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('console', m => console.log('PAGE', m.text()));
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('file://' + __dirname + '/'+(process.env.PAGE||'promo.html'));
  await p.evaluate(() => window.ready);
  const fps = 30;
  if (mode === 'stills') {
    const ts = process.argv.slice(3).map(Number);
    for (const t of ts) {
      const d = await p.evaluate(t => { draw(t); return document.getElementById('c').toDataURL('image/jpeg', .85); }, t);
      require('fs').writeFileSync(`still_${t}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
    }
  } else {
    const dur = await p.evaluate(() => DUR);
    const n = Math.ceil(dur * fps);
    const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', (process.env.OUT||'alexandrie-promo.mp4')], { stdio: ['pipe', 'ignore', 'inherit'] });
    for (let i = 0; i < n; i++) {
      const d = await p.evaluate(t => { draw(t); return document.getElementById('c').toDataURL('image/jpeg', .95); }, i / fps);
      if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 150 === 0) console.log(i, '/', n);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
  }
  await b.close();
})();
