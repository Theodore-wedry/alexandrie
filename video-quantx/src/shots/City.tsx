import {AbsoluteFill} from 'remotion';
import {Canvas} from '../Canvas';
import type {Cam, V3} from '../math';
import {clamp, inOutCubic, lerp, noise, outCubic, prog, project, rng} from '../math';
import {C, GR} from '../theme';

// Plan 5 : la carte du marché devient une ville. Vue du dessus (comme la carte), puis vol entre les tours.
type Tower = {x: number; z: number; w: number; d: number; h0: number; seed: number; tag?: string};
const DISTRICTS = [
  {name: 'TECH', x0: -1500, x1: -170, z0: 0, z1: 1500, tags: {'2,1': 'NVDA', '0,3': 'AAPL', '3,4': 'MSFT'}},
  {name: 'CRYPTO', x0: 170, x1: 1500, z0: 0, z1: 1500, tags: {'0,2': 'BTC', '2,4': 'ETH', '4,1': 'SOL'}},
  {name: 'ETF', x0: -1500, x1: 1500, z0: 1900, z1: 3300, tags: {'3,2': 'MSCI World', '7,1': 'S&P 500'}},
] as const;
const TOWERS: Tower[] = [];
{
  const r = rng(33);
  for (const d of DISTRICTS) {
    const nx = Math.round((d.x1 - d.x0) / 230), nz = Math.round((d.z1 - d.z0) / 230);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = d.x0 + (i + 0.5) * ((d.x1 - d.x0) / nx), z = d.z0 + (j + 0.5) * ((d.z1 - d.z0) / nz);
      if (d.name === 'ETF' && Math.abs(x) < 190) continue; // l'avenue
      const tag = (d.tags as Record<string, string>)[`${i},${j}`];
      TOWERS.push({x, z, w: 70 + r() * 60, d: 70 + r() * 60, h0: (tag ? 520 : 120) + r() * 380, seed: r() * 100, tag});
    }
  }
}
const height = (t: Tower, b: number) => t.h0 * (1 + 0.28 * noise(b * 0.55 + t.seed) + 0.12 * Math.sin(b * Math.PI + t.seed));
const rising = (t: Tower, b: number) => height(t, b + 0.15) > height(t, b);
const NEWS = [
  {text: 'Nvidia dépasse les attentes', tag: 'NVDA', at: [-330, 470, 760]},
  {text: 'Le bitcoin bat son record', tag: 'BTC', at: [360, 500, 1550]},
  {text: 'Les ETF Monde attirent les flux', tag: 'MSCI World', at: [-320, 490, 2750]},
] as const;

/** Trajectoire : survol à la verticale, piqué, puis vol rasant le long de l'avenue. */
const camAt = (b: number): Cam => {
  const t = b - 8, dive = inOutCubic(prog(t, 0, 2.4)), fly = prog(t, 1.4, 8);
  return {
    x: lerp(0, Math.sin(t * 0.9) * 90, dive), y: lerp(4200, 260 + 60 * Math.sin(t * 1.3), dive), z: lerp(700, -500, dive) + 3400 * fly ** 1.25,
    yaw: Math.sin(t * 0.7) * 0.12 * dive, pitch: lerp(-Math.PI / 2 + 0.001, -0.16, dive), roll: Math.sin(t * 0.9 + 0.6) * 0.07 * dive, f: 950,
  };
};

const draw = (b: number) => (ctx: CanvasRenderingContext2D, W: number, H: number) => {
  const cam = camAt(b), P = (p: V3) => project(cam, W, H, p);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  // Sol : grille fine.
  ctx.lineWidth = 1;
  for (let x = -1800; x <= 1800; x += 230) {
    const a = P([x, 0, Math.max(cam.z + 20, -600)]), z = P([x, 0, 3700]);
    if (a && z) { ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke(); }
  }
  for (let z = -600; z <= 3700; z += 230) {
    if (z < cam.z + 20) continue;
    const a = P([-1800, 0, z]), e = P([1800, 0, z]);
    if (a && e) { ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke(); }
  }
  const sorted = [...TOWERS].sort((p, q) => Math.hypot(q.x - cam.x, q.z - cam.z) - Math.hypot(p.x - cam.x, p.z - cam.z));
  const roofs: Record<string, {x: number; y: number}> = {};
  for (const t of sorted) {
    const h = height(t, b), up = rising(t, b) || !!t.tag, w = t.w / 2, d = t.d / 2;
    const c: V3[] = [[t.x - w, 0, t.z - d], [t.x + w, 0, t.z - d], [t.x + w, 0, t.z + d], [t.x - w, 0, t.z + d], [t.x - w, h, t.z - d], [t.x + w, h, t.z - d], [t.x + w, h, t.z + d], [t.x - w, h, t.z + d]];
    const p = c.map(P);
    if (p.some((q) => !q)) continue;
    const q = p as {x: number; y: number; z: number}[];
    const dist = Math.hypot(t.x - cam.x, t.z - cam.z, h / 2 - cam.y), fog = clamp(1.4 - dist / 3600, 0.15, 1);
    const rgb = up ? GR : '255,255,255', edge = (up ? 0.75 : 0.28) * fog * (t.tag ? 1.4 : 1);
    // Faces de verre (additives) puis arêtes lumineuses.
    for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) {
      ctx.fillStyle = `rgba(${rgb}, ${(up ? 0.05 : 0.025) * fog})`;
      ctx.beginPath(); f.forEach((i, k) => (k ? ctx.lineTo(q[i].x, q[i].y) : ctx.moveTo(q[i].x, q[i].y))); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = `rgba(${rgb}, ${(up ? 0.32 : 0.1) * fog})`;
    ctx.beginPath(); [4, 5, 6, 7].forEach((i, k) => (k ? ctx.lineTo(q[i].x, q[i].y) : ctx.moveTo(q[i].x, q[i].y))); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${rgb}, ${edge})`; ctx.lineWidth = up ? 1.6 : 1;
    ctx.beginPath();
    for (const [i, j] of [[4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) { ctx.moveTo(q[i].x, q[i].y); ctx.lineTo(q[j].x, q[j].y); }
    ctx.stroke();
    // Bandes horizontales (étages) sur les tours qui montent.
    if (up && fog > 0.4) {
      ctx.strokeStyle = `rgba(${GR}, ${0.18 * fog})`; ctx.lineWidth = 1; ctx.beginPath();
      for (let y = 60; y < h; y += 60) for (const [i, j] of [[0, 1], [1, 2]]) { const a = P([c[i][0], y, c[i][2]]), z = P([c[j][0], y, c[j][2]]); if (a && z) { ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); } }
      ctx.stroke();
    }
    if (t.tag) {
      const r = P([t.x, h + 30, t.z]);
      if (r) roofs[t.tag] = r;
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  // Étiquettes des tours, noms de quartiers.
  for (const t of TOWERS) if (t.tag && roofs[t.tag]) {
    const r = roofs[t.tag], s = clamp(project(cam, W, H, [t.x, height(t, b), t.z])!.s * 1.6, 0.35, 1.6);
    ctx.font = `600 ${Math.round(22 * s)}px Geist`; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fillText(t.tag, r.x, r.y - 26 * s);
    ctx.font = `500 ${Math.round(18 * s)}px Geist`; ctx.fillStyle = `rgb(${GR})`;
    ctx.fillText('+' + (1 + (t.seed % 4)).toFixed(1).replace('.', ',') + ' %', r.x, r.y - 4 * s);
  }
  for (const d of DISTRICTS) {
    const p = P([(d.x0 + d.x1) / 2, 900, d.z0 + 150]);
    if (!p || p.s < 0.08) continue;
    ctx.font = `500 ${Math.round(clamp(46 * p.s * 2.2, 14, 120))}px Geist`; ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255,255,255,${clamp(p.s * 2, 0.2, 0.7)})`;
    ctx.save(); ctx.translate(p.x, p.y); ctx.fillText(d.name.split('').join(String.fromCharCode(8202)), 0, 0); ctx.restore();
  }
  // Panneaux d'actualité reliés par un laser à la tour qu'ils font bouger.
  NEWS.forEach((n, k) => {
    const appear = outCubic(prog(b, 9.5 + k * 1.5, 10 + k * 1.5));
    const p = P(n.at as unknown as V3), r = roofs[n.tag];
    if (!p || appear <= 0) return;
    const s = clamp(p.s * 2.4, 0.4, 2.2);
    ctx.font = `500 ${Math.round(26 * s)}px Geist`;
    const w = ctx.measureText(n.text).width + 44 * s, h = 58 * s;
    if (r) {
      ctx.globalCompositeOperation = 'lighter';
      const tx = lerp(p.x, r.x, appear), ty = lerp(p.y + h / 2, r.y, appear);
      for (const [lw, a] of [[8, 0.12], [2.5, 0.6], [1, 1]] as const) { ctx.strokeStyle = `rgba(${GR}, ${a * appear})`; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(p.x, p.y + h / 2); ctx.lineTo(tx, ty); ctx.stroke(); }
      const u = (b * 1.5) % 1, px = lerp(p.x, tx, u), py = lerp(p.y + h / 2, ty, u);
      ctx.fillStyle = 'rgba(230,255,240,0.95)'; ctx.beginPath(); ctx.arc(px, py, 4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = appear;
    ctx.fillStyle = 'rgba(18,20,19,0.82)'; ctx.strokeStyle = `rgba(${GR},0.55)`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - h / 2, w, h, 14 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n.text, p.x, p.y + 1);
    ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  });
};

export const City = ({b}: {b: number}) => {
  const enter = prog(b, 7.55, 8.1);
  return (
    <AbsoluteFill style={{background: C.bg, opacity: enter}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 80% 50% at 50% 70%, rgba(${GR},0.10) 0%, transparent 70%)`}} />
      <Canvas draw={draw(b)} bloom={0.9} bloomPx={14} />
    </AbsoluteFill>
  );
};
