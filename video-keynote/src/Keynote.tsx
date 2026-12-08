import {AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import track from './track.json';

/** Keynote d’origine + correctifs : AIKIDA 1 → YCAP 1, diagramme de toutes les IA après la question du chat, titre « Propulsé par les meilleures IA » après la réponse. */
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const INK = '#0d0d0f', GREY = '#8e8e93', LINE = '#e8e8ea', GREEN = '#2bc46b';
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const SRC = staticFile('keynote-source.mp4');

/**
 * Montage, en images à 30 i/s (musique d’origine à 120 BPM : un temps = 15 images, une mesure = 60).
 * Chaque morceau dit où il commence dans la vidéo d’origine (`src`) et sa durée ; les plans ajoutés rejouent la musique
 * des `len` images qui les précèdent, pour que le rythme ne casse jamais.
 * Coupé : le zoom dans le symbole et l’ancien titre AIKIDA (src 278 → 398, 2 mesures pile).
 */
const DIAGRAM_LEN = 90, TITLE_LEN = 90;
type Part = {kind: 'src'; src: number; len: number} | {kind: 'diagram' | 'title'; src: number; len: number};
const PARTS: Part[] = [
  {kind: 'src', src: 0, len: 278},              // intro + anneau des IA, jusqu’au symbole
  {kind: 'src', src: 398, len: 72},             // le chat : la question est tapée puis envoyée
  {kind: 'diagram', src: 470, len: DIAGRAM_LEN},// « Quelle IA est la plus intelligente ? »
  {kind: 'src', src: 470, len: 130},            // la réponse
  {kind: 'title', src: 600, len: TITLE_LEN},    // YCAP 1 · Propulsé par les meilleures IA
  {kind: 'src', src: 600, len: 1020},           // OpenMind, Lux, la fin
];
export const DURATION = PARTS.reduce((t, p) => t + p.len, 0);

export const Keynote = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{background: '#fff'}}>
      {PARTS.map((p, i) => {
        const from = at; at += p.len;
        /** Le son des plans ajoutés : les `len` images d’origine juste avant le point d’insertion. */
        const audioFrom = p.kind === 'src' ? p.src : p.src - p.len;
        const fadeIn = i > 0 ? (f: number) => interpolate(f, [0, 2], [0, 1], clamp) : undefined;
        return (
          <Sequence key={i} from={from} durationInFrames={p.len}>
            <OffthreadVideo src={SRC} trimBefore={audioFrom} volume={fadeIn} style={p.kind === 'src' ? undefined : {opacity: 0}} />
            {p.kind === 'src' && <><BadgePatch offset={p.src} /><FooterPatch offset={p.src} /></>}
            {p.kind === 'src' && i === 0 && <WhiteOut at={p.len} />}
            {p.kind === 'src' && i > 0 && PARTS[i - 1].kind !== 'src' && <WhiteIn />}
            {p.kind === 'diagram' && <Diagram len={p.len} />}
            {p.kind === 'title' && <TitleScene len={p.len} />}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

/** Fondus au blanc, courts : le chat de la vidéo d’origine arrive déjà depuis le blanc. */
const WhiteOut = ({at}: {at: number}) => <AbsoluteFill style={{background: '#fff', opacity: interpolate(useCurrentFrame(), [at - 7, at - 1], [0, 1], clamp)}} />;
const WhiteIn = () => <AbsoluteFill style={{background: '#fff', opacity: interpolate(useCurrentFrame(), [0, 5], [1, 0], clamp)}} />;

const Symbol = ({w, style}: {w: number; style?: React.CSSProperties}) => (
  <Img src={staticFile('symbole.png')} style={{width: w, height: w * 373 / 666, display: 'block', ...style}} />
);

/** Mots qui montent derrière un cache, l’un après l’autre. */
const Words = ({words, at, f, ink}: {words: string[]; at: number; f: number; ink: (i: number) => string}) => (
  <>
    {words.map((w, i) => (
      <span key={i} style={{overflow: 'hidden', display: 'inline-block', paddingBottom: 8, marginRight: '0.24em'}}>
        <span style={{display: 'inline-block', color: ink(i), transform: `translateY(${interpolate(f, [at + i * 1.5, at + 9 + i * 1.5], [110, 0], {...clamp, easing: Easing.out(Easing.exp)})}%)`}}>{w}</span>
      </span>
    ))}
  </>
);

/** Kimi n’est pas dans la vidéo d’origine : pastille « K » dans son style, en attendant le fichier officiel. */
const KimiMark = () => (
  <div style={{position: 'relative', width: 44, height: 44, borderRadius: 12, background: '#0d0d0f', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontFamily: FONT, fontWeight: 800, fontSize: 28}}>
    K<span style={{position: 'absolute', right: 6, top: 6, width: 8, height: 8, borderRadius: 9, background: '#2f7bff'}} />
  </div>
);

/** Diagramme : toutes les IA montent, puis YCAP 1 les dépasse en portant le symbole et ça éclate. Aucun chiffre. */
const BARS: {label: string; logo?: string; h: number; us?: boolean}[] = [
  {label: 'ChatGPT', logo: 'chatgpt', h: 0.64}, {label: 'Claude', logo: 'claude', h: 0.66}, {label: 'Gemini', logo: 'gemini', h: 0.62},
  {label: 'DeepSeek', logo: 'deepseek', h: 0.57}, {label: 'Mistral', logo: 'mistral', h: 0.51}, {label: 'Grok', logo: 'grok', h: 0.55},
  {label: 'Kimi', h: 0.53}, {label: 'Llama', logo: 'llama', h: 0.46}, {label: 'Perplexity', logo: 'perplexity', h: 0.49},
  {label: 'YCAP 1', h: 1, us: true},
];
const BEST = Math.max(...BARS.filter((b) => !b.us).map((b) => b.h));
const GROW = {from: 30, to: 46};
const grow = (f: number) => interpolate(f, [GROW.from, GROW.to], [0, 1], {...clamp, easing: Easing.bezier(0.6, 0, 0.12, 1)});
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const Diagram = ({len}: {len: number}) => {
  const f = useCurrentFrame(), {fps} = useVideoConfig();
  let cross = len;
  for (let i = GROW.from; i < len; i++) if (grow(i) > BEST) { cross = i; break; }
  const since = f - cross, crossed = since >= 0;
  const punch = crossed ? interpolate(since, [0, 2, 16], [0, 1, 0], clamp) : 0;
  const shake = crossed ? interpolate(since, [0, 10], [12, 0], clamp) : 0;
  const cam = interpolate(f, [0, len], [1.05, 1], {...clamp, easing: Easing.out(Easing.quad)}) + punch * 0.03;
  const exit = interpolate(f, [len - 7, len - 1], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const base = 905, maxH = 455, bw = 112, gap = 36, total = BARS.length * bw + (BARS.length - 1) * gap, left = (1920 - total) / 2;
  const usX = left + (BARS.length - 1) * (bw + gap) + bw / 2;
  /** YCAP 1 dépasse un peu sa taille finale au moment du choc, puis se pose. */
  const over = crossed ? spring({frame: since, fps, config: {damping: 9, stiffness: 140}}) : 0;
  const hUs = maxH * (grow(f) + 0.06 * Math.sin(Math.min(1, over) * Math.PI));
  const symW = 132, symH = symW * 373 / 666;
  /** Le symbole est posé sur le bâton vert et monte avec lui. */
  const restY = base - hUs - 14 - symH / 2;
  const lineY = base - maxH * BEST, lineDraw = interpolate(f, [22, 30], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const sh = {x: (hash(f) - 0.5) * 2 * shake, y: (hash(f + 99) - 0.5) * 2 * shake};
  return (
    <AbsoluteFill style={{background: '#fff', fontFamily: FONT, overflow: 'hidden'}}>
      <AbsoluteFill style={{opacity: interpolate(f, [0, 10], [0, 1], clamp) * (1 - exit), backgroundImage: 'radial-gradient(#e2e2e7 1.6px, transparent 1.6px)', backgroundSize: '36px 36px'}} />
      <AbsoluteFill style={{transform: `translate(${sh.x}px, ${sh.y}px) scale(${cam})`, transformOrigin: '50% 58%', opacity: 1 - exit}}>
        <div style={{position: 'absolute', top: 110, width: '100%', textAlign: 'center', fontSize: 88, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1}}>
          <Words words={['Quelle', 'IA', 'est', 'la', 'plus', 'intelligente', '?']} at={1} f={f} ink={(i) => (i >= 4 ? INK : GREY)} />
        </div>
        <div style={{position: 'absolute', left: left - 50, width: total + 100, top: base, height: 2, background: LINE, transformOrigin: 'center', transform: `scaleX(${interpolate(f, [0, 10], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)})})`}} />
        <div style={{position: 'absolute', left: left - 50, width: (total + 100) * lineDraw, top: lineY - 1, height: 0, borderTop: `3px dashed ${crossed ? GREEN : '#c7c7cc'}`, opacity: crossed ? interpolate(since, [0, 8, 30], [1, 1, 0.35], clamp) : 1}} />
        {BARS.map((b, i) => {
          const start = b.us ? GROW.from : 5 + i * 2;
          const p = b.us ? 1 : spring({frame: f - start, fps, config: {damping: 13, stiffness: 220}});
          /** Au choc, les autres reculent d’un coup puis restent en retrait. */
          const recoil = !b.us && crossed ? 1 - 0.1 * interpolate(since, [0, 3, 18], [0, 1, 0.4], clamp) : 1;
          const h = b.us ? hUs : maxH * b.h * p * recoil, x = left + i * (bw + gap);
          const dim = !b.us && crossed ? interpolate(since, [0, 10], [1, 0.55], clamp) : 1;
          const badge = spring({frame: f - start - 2, fps, config: {damping: 11, stiffness: 240}});
          return (
            <div key={b.label}>
              <div style={{position: 'absolute', left: x, width: bw, top: base - h, height: h, borderRadius: '20px 20px 5px 5px', opacity: dim,
                background: b.us ? GREEN : '#e8e8eb', boxShadow: b.us && crossed ? `0 30px 90px rgba(43,196,107,${interpolate(since, [0, 8], [0, 0.45], clamp)})` : 'none'}} />
              {!b.us && (
                <div style={{position: 'absolute', left: x + bw / 2 - 40, top: base - h - 94, width: 80, height: 80, borderRadius: 999, background: '#fff', boxShadow: '0 12px 30px rgba(0,0,0,0.09), 0 0 0 1px rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: badge * Math.max(dim, 0.9), transform: `scale(${0.3 + 0.7 * badge})`}}>
                  {b.logo ? <Img src={staticFile(`logos/${b.logo}.png`)} style={{width: 50, height: 50, borderRadius: 999}} /> : <KimiMark />}
                </div>
              )}
              <div style={{position: 'absolute', left: x - 30, width: bw + 60, top: base + 22, textAlign: 'center', fontSize: b.us ? 30 : 21, fontWeight: b.us ? 800 : 500, color: b.us ? INK : GREY, whiteSpace: 'nowrap',
                opacity: interpolate(f, [start - 4, start + 6], [0, 1], clamp) * (b.us ? 1 : Math.max(dim, 0.75)), transform: b.us && crossed ? `scale(${1 + 0.25 * punch})` : undefined}}>
                {b.us && <span style={{color: GREEN}}>● </span>}{b.label}
              </div>
            </div>
          );
        })}
        {/* L’explosion : trois ondes et des éclats qui partent du symbole. */}
        {crossed && [0, 4, 9].map((d) => (
          <div key={d} style={{position: 'absolute', left: usX - 120, top: restY - 120, width: 240, height: 240, borderRadius: 999, border: `${d ? 2 : 4}px solid ${GREEN}`,
            opacity: interpolate(since - d, [0, 22], [0.9, 0], clamp), transform: `scale(${interpolate(since - d, [0, 22], [0.3, d ? 3.2 : 2.4], {...clamp, easing: Easing.out(Easing.cubic)})})`}} />
        ))}
        {crossed && Array.from({length: 30}, (_, i) => {
          const a = (i / 30) * Math.PI * 2 + hash(i) * 0.3, dist = interpolate(since, [0, 20], [0, 180 + hash(i + 7) * 260], {...clamp, easing: Easing.out(Easing.cubic)});
          return <div key={i} style={{position: 'absolute', left: usX + Math.cos(a) * dist - 3, top: restY + Math.sin(a) * dist - 11, width: 6, height: 22, borderRadius: 4,
            background: i % 3 ? GREEN : INK, opacity: interpolate(since, [0, 4, 20], [0, 1, 0], clamp), transform: `rotate(${(a * 180) / Math.PI + 90}deg)`}} />;
        })}
        <Symbol w={symW} style={{position: 'absolute', left: usX - symW / 2, top: restY - symH / 2, opacity: interpolate(f, [GROW.from, GROW.from + 4], [0, 1], clamp), transform: crossed ? `scale(${1 + 0.35 * punch})` : undefined}} />
      </AbsoluteFill>
      <AbsoluteFill style={{background: '#fff', opacity: crossed ? interpolate(since, [0, 1, 6], [0, 0.55, 0], clamp) : 0}} />
    </AbsoluteFill>
  );
};

/** Titre YCAP 1 après la réponse du chat : grossissement puis mise au point, avec le symbole. */
const TitleScene = ({len}: {len: number}) => {
  const f = useCurrentFrame();
  const out = interpolate(f, [len - 6, len - 1], [1, 0], clamp);
  const zoom = interpolate(f, [0, 10], [1.45, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const ink = interpolate(f, [0, 9], [0, 1], clamp);
  const show = (d: number) => ({opacity: interpolate(f, [d, d + 7], [0, 1], clamp), transform: `translateY(${interpolate(f, [d, d + 9], [16, 0], {...clamp, easing: Easing.out(Easing.cubic)})}px)`});
  return (
    <AbsoluteFill style={{background: '#fff', fontFamily: FONT}}>
      <div style={{opacity: out}}>
        <div style={{position: 'absolute', top: 255, width: '100%', display: 'flex', justifyContent: 'center', ...show(5)}}><Symbol w={150} /></div>
        <div style={{position: 'absolute', top: 363, width: '100%', textAlign: 'center', fontSize: 20, color: GREY, fontWeight: 500, ...show(7)}}>
          <span style={{color: GREEN}}>●</span>&nbsp; Notre modèle · conçu par Alexandrie
        </div>
        <div style={{position: 'absolute', top: 390, width: '100%', textAlign: 'center', fontSize: 250, lineHeight: '250px', fontWeight: 700, letterSpacing: '-0.045em',
          color: `rgb(${Math.round(140 - 127 * ink)},${Math.round(140 - 127 * ink)},${Math.round(145 - 130 * ink)})`, opacity: interpolate(f, [0, 3], [0.5, 1], clamp), transform: `scale(${zoom})`}}>YCAP 1</div>
        <div style={{position: 'absolute', top: 668, width: '100%', textAlign: 'center', fontSize: 44, lineHeight: '58px', letterSpacing: '-0.01em', ...show(13)}}>
          <div style={{color: GREY}}>Le modèle d’Alexandrie.</div>
          <div style={{color: INK, fontWeight: 600}}>Propulsé par les meilleures IA.</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Badge « AIKIDA 1 » en haut à droite de la carte du chat : on suit sa position image par image (track.json). */
const badge = track.badge as Record<string, number>;
const BadgePatch = ({offset}: {offset: number}) => {
  const f = useCurrentFrame() + offset;
  if (f < 394 || f > 598) return null;
  const y0 = badge[f] ?? (f < 398 ? badge[398] + 7 * (398 - f) : badge[597] - 5 * (f - 597));
  const a = f < 413 ? interpolate(f, [397, 398, 406, 413], [0, 0.55, 0.92, 1], clamp) : interpolate(f, [592, 598], [1, 0], clamp);
  return (
    <>
      <div style={{position: 'absolute', left: 1683, width: 78, top: y0 - 8, height: 26, background: '#fff'}} />
      <div style={{position: 'absolute', left: 1661, width: 120, top: y0 - 2, textAlign: 'center', fontFamily: FONT, fontSize: 15, lineHeight: '15px', fontWeight: 600, color: '#3a3a3c', opacity: a}}>YCAP 1</div>
    </>
  );
};

/** « PROPULSÉ PAR AIKIDA 1 » en bas des deux plans de fin → symbole + YCAP 1. */
type Box = [number, number, number, number, number];
const FOOT = (() => {
  const raw = track.foot as unknown as Record<string, Box>, keys = Object.keys(raw).map(Number).sort((a, b) => a - b);
  let s = 1;
  const out: Record<number, {cx: number; y1: number; s: number; a: number}> = {};
  for (const k of keys) {
    const [x0, , x1, y1, min] = raw[k];
    if (x0 < 900) s = (x1 - x0) / 247;
    out[k] = {cx: x1 - 247 * s / 2, y1, s, a: interpolate(min, [0, 170], [1, 0], clamp)};
  }
  return {out, keys};
})();
const FooterPatch = ({offset}: {offset: number}) => {
  const f = useCurrentFrame() + offset;
  /** Quelques images avant / après la détection, le texte d’origine est encore très pâle : on le couvre aussi. */
  const near = [0, -1, 1, -2, 2, -3, 3].map((d) => f + d).find((k) => FOOT.out[k]);
  const b = near === undefined ? undefined : FOOT.out[near];
  if (!b) return null;
  const a = FOOT.out[f] ? b.a : 0, fs = 17 * b.s;
  return (
    <>
      <div style={{position: 'absolute', left: b.cx - 150 * b.s, width: 300 * b.s, top: b.y1 - 24 * b.s, height: 34 * b.s, background: '#fff'}} />
      <div style={{position: 'absolute', left: b.cx - 150, width: 300, top: b.y1 + 1 - 0.87 * fs, height: fs, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 * b.s, opacity: a, fontFamily: FONT}}>
        <Symbol w={30 * b.s} style={{transform: `translateY(${-0.12 * fs}px)`}} />
        <span style={{fontSize: fs, lineHeight: `${fs}px`, fontWeight: 600, letterSpacing: '0.2em', color: INK}}>YCAP 1</span>
      </div>
    </>
  );
};
