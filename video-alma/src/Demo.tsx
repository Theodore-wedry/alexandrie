import type {CSSProperties, ReactNode} from 'react';
import {ArrowUp, Eye, FileCode2, ImageIcon, Plus} from 'lucide-react';
import {AbsoluteFill} from 'remotion';
import {ModeSwitch, WorkspaceTabs} from './components';
import {DirBlur} from './fx';
import {C, FONT, HL} from './theme';
import {FRAMES_PER_BEAT, SCENES} from './timeline';
import {POP, SNAP, SOFT, useScene} from './use-scene';

/* ───────── the page ALMA writes (valid HTML) ───────── */

const URL_TEXT = 'https://monsite.fr';
const PROMPT = `Crée-moi une page qui redirige vers ce lien : ${URL_TEXT}`;
const CODE = [
  '<!DOCTYPE html>',
  '<html lang="fr">',
  '<head>',
  '  <meta charset="UTF-8">',
  `  <meta http-equiv="refresh" content="0; url=${URL_TEXT}">`,
  '  <title>Redirection</title>',
  '</head>',
  '<body>',
  `  <p>Redirection… <a href="${URL_TEXT}">clique ici</a></p>`,
  '</body>',
  '</html>',
];
const LINK_LINES = [4, 8];

/** Light highlight.js colours of the site (--hl-*) for HTML. */
const highlight = (line: string): [string, string][] => {
  if (line.startsWith('<!')) return [[line, HL.meta]];
  const out: [string, string][] = [];
  const re = /(<\/?)([a-z]+)|(\s[a-z-]+)(?==)|(="[^"]*")|(\/?>)|([^<"=]+|[="])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1]) out.push([m[1], C.text], [m[2], HL.attr]);
    else if (m[3]) out.push([m[3], HL.attr]);
    else if (m[4]) out.push(['=', C.text], [m[4].slice(1), HL.string]);
    else out.push([m[5] ?? m[6], C.text]);
  }
  return out;
};
const TOKENS = CODE.map(highlight);

/* ───────── layout in the site's own pixels, scaled to the video ───────── */

const LAYOUT = {
  vertical: {W: 600, H: 1067, chat: {x: 0, y: 54, w: 600, h: 656}, result: {x: 8, y: 722, w: 584, h: 333}},
  wide: {W: 1280, H: 720, chat: {x: 18, y: 54, w: 613, h: 652}, result: {x: 645, y: 54, w: 617, h: 652}},
};
const HEAD = 46, INPUT = 56, LINE = 12.5 * 1.75;
const Y = {bubble: 8, thinking: 72, intro: 72, steps: [108, 144], code: 184, step3: 506};
const CODE_TOP = Y.code + 31 + 15; // header + pre padding

/* ───────── timing (beats from the start of the scene) ───────── */

const T = {
  prompt: [0.3, 2.4], send: 2.65, think: [2.9, 3.6], intro: 3.6, steps: [4.0, 4.4], block: 4.8, type: [5.0, 10.0], step3: 10.2,
  glow: 10.5, fly: [10.8, 11.15], flyDur: 0.75, redirect: 13.2,
};

const typed = (b: number, text: number, [a, z]: number[]) => Math.round(text * Math.min(1, Math.max(0, (b - a) / (z - a))));
const TOTAL = CODE.reduce((n, l) => n + l.length + 1, 0);

/** The site's infinity loader (InfinityMark, 8 loops), turning while ALMA thinks. */
const FIT = [0.896, 1.0136, 0.8822, 0.0607, -0.0199, 0.0477, -0.0933, 0.1161, 0.2637, 0.0063, -0.0199, 0.003, 0.3257, 0.2985, 0.3431, 0.0731, 0.0053, -0.0341];
const lerp3 = (i: number, s: number) => FIT[i] * (1 - s) * (1 - 2 * s) + 4 * FIT[i + 1] * s * (1 - s) + FIT[i + 2] * s * (2 * s - 1);
const LOOPS = [0, 2, 4, 7].flatMap((k) =>
  ([1, -1] as const).map((sign) => {
    const s = k / 7;
    const [a, a3, b, b4, c, c3] = [0, 3, 6, 9, 12, 15].map((i) => lerp3(i, s));
    let d = '';
    for (let i = 0; i <= 72; i++) {
      const t = (i / 72) * Math.PI * 2;
      d += `${i ? 'L' : 'M'}${(50 * (a * Math.cos(t) + a3 * Math.cos(3 * t))).toFixed(2)} ${(-50 * (b * Math.sin(2 * t) + b4 * Math.sin(4 * t) + sign * (c * Math.sin(t) + c3 * Math.sin(3 * t)))).toFixed(2)}`;
    }
    return d;
  }),
);
const Infinity3 = ({width, rotate}: {width: number; rotate: number}) => (
  <svg viewBox="-53 -30 106 60" width={width} height={(width * 60) / 106} style={{transform: `rotate(${rotate}deg)`}}>
    {LOOPS.map((d, i) => <path key={i} d={d} fill="none" stroke={C.text} strokeWidth={106 / width} strokeLinecap="round" />)}
  </svg>
);

const Inline = ({children}: {children: ReactNode}) => (
  <code style={{fontFamily: FONT.mono, fontSize: '0.86em', background: C.raised, borderRadius: 6, padding: '0.15em 0.42em'}}>{children}</code>
);
const up = (k: number): CSSProperties => ({opacity: Math.min(1, k), transform: `translateY(${(1 - k) * 8}px)`});

/** Where the URL lands in the code, in message-list coordinates (x in px + ch of the code font). */
const linkSpot = (line: number) => ({px: 1 + 16, ch: CODE[line].indexOf(URL_TEXT), y: CODE_TOP + line * LINE});

/* ───────── the destination page, after the redirect ───────── */

const Destination = ({k}: {k: number}) => (
  <div style={{position: 'absolute', inset: 0, background: '#fbfaf7', fontFamily: "'Avenir Next', 'Helvetica Neue', sans-serif", transform: `translateX(${(1 - k) * 100}%)`, overflow: 'hidden'}}>
    <div style={{display: 'flex', alignItems: 'center', padding: '14px 22px', fontSize: 12, color: '#6b6258', gap: 18}}>
      <b style={{color: '#1d1a17', fontSize: 15, letterSpacing: 0.5}}>Léa Martin</b>
      <span style={{marginLeft: 'auto'}}>Projets</span><span>À propos</span><span>Contact</span>
    </div>
    <div style={{padding: '18px 22px 0', display: 'flex', gap: 22}}>
      <div style={{flex: 1}}>
        <div style={{fontSize: 12, color: '#c0663f', letterSpacing: 2, fontWeight: 600}}>DESIGNER À LYON</div>
        <div style={{fontFamily: 'Didot, Georgia, serif', fontSize: 40, lineHeight: 1.02, color: '#1d1a17', marginTop: 8}}>Des marques<br />qui ont du caractère.</div>
        <div style={{display: 'inline-block', marginTop: 16, padding: '9px 16px', borderRadius: 999, background: '#1d1a17', color: '#fff', fontSize: 12}}>Voir mes projets</div>
      </div>
      <div style={{width: '38%', height: 180, borderRadius: 14, background: 'linear-gradient(150deg, #f3c9a9, #c0663f 70%, #7c3b25)'}} />
    </div>
  </div>
);

export const Demo = () => {
  const {at, b, frame, vertical, width} = useScene();
  const L = vertical ? LAYOUT.vertical : LAYOUT.wide;
  const scale = width / L.W;
  const sent = b >= T.send;
  const listTop = L.chat.y + HEAD + 4;
  const listX = L.chat.x + 8;
  const listW = L.chat.w - 16;
  const inputY = L.chat.y + L.chat.h - INPUT;

  /* code typing */
  const chars = typed(b, TOTAL, T.type);
  let rest = chars, caretLine = 0;
  const shown = CODE.map((l, i) => {
    const n = Math.max(0, Math.min(l.length, rest));
    if (rest >= 0) caretLine = i;
    rest -= l.length + 1;
    return n;
  });
  const codeDone = b >= T.type[1];

  /* camera: input → answer → code → bubble + code (the link) → preview */
  const codeY = listTop + CODE_TOP + 5 * LINE;
  const shots = vertical
    ? [
        {at: -1, x: 300, y: inputY - 120, z: 1.15},
        {at: T.send, x: 300, y: L.H / 2 - 120, z: 1},
        {at: T.block - 0.2, x: 290, y: codeY - 60, z: 1.1},
        {at: T.glow - 0.3, x: 290, y: listTop + 250, z: 1.1},
        {at: 12.4, x: 220, y: L.result.y + 120, z: 1.45},
        {at: T.redirect + 0.3, x: 300, y: L.result.y + 150, z: 1.2},
      ]
    : [
        {at: -1, x: 325, y: inputY - 150, z: 1.6},
        {at: T.send, x: 325, y: 330, z: 1.35},
        {at: T.block - 0.2, x: 325, y: codeY - 20, z: 1.35},
        {at: T.glow - 0.3, x: 325, y: listTop + 260, z: 1.3},
        {at: 12.4, x: L.result.x + L.result.w / 2, y: 300, z: 1.35},
      ];
  const camAt = (f: number) => {
    const cam = {...shots[0]};
    for (const s of shots.slice(1)) {
      const k = at(s.at - (frame - f) / FRAMES_PER_BEAT, {damping: 22, stiffness: 70, mass: 0.9});
      cam.x += (s.x - cam.x) * k;
      cam.y += (s.y - cam.y) * k;
      cam.z += (s.z - cam.z) * k;
    }
    return cam;
  };
  const cam = camAt(frame), prev = camAt(frame - 1);
  const blur = {x: Math.min(20, Math.abs(cam.x - prev.x) * cam.z * scale * 0.5), y: Math.min(20, Math.abs(cam.y - prev.y) * cam.z * scale * 0.5)};

  const intro = 1 - at(T.send - 0.1, SNAP);
  const thinking = at(T.think[0], SOFT) * (1 - at(T.think[1], SNAP));
  const glow = at(T.glow, POP);
  const redirect = at(T.redirect, SNAP);
  const loading = Math.min(1, Math.max(0, (b - (T.redirect - 0.7)) / 0.7));

  return (
    <AbsoluteFill style={{background: C.bg, overflow: 'hidden'}}>
      <DirBlur x={blur.x} y={blur.y} style={{position: 'absolute', inset: 0}}>
        <div style={{position: 'absolute', left: 0, top: 0, width: L.W, height: L.H, transformOrigin: '0 0', transform: `scale(${scale}) translate(${L.W / 2 - cam.x * cam.z}px, ${L.H / 2 - cam.y * cam.z}px) scale(${cam.z})`, fontFamily: FONT.ui, color: C.text}}>
          <div style={{position: 'absolute', left: L.W / 2 - 142, top: 12}}>
            <WorkspaceTabs active={1} />
          </div>
          {/* chat head */}
          <div style={{position: 'absolute', left: L.chat.x + 6, top: L.chat.y, width: L.chat.w - 12, height: HEAD, display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
            <ModeSwitch alma={1} />
            <div style={{display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: C.muted, opacity: sent ? 1 : 0.35}}>
              <Plus size={15} />
              Nouveau projet
            </div>
          </div>

          {/* messages */}
          <div style={{position: 'absolute', left: listX, top: listTop, width: listW, height: inputY - listTop - 10, fontSize: 14.5, lineHeight: 1.7}}>
            {intro > 0.01 && (
              <div style={{position: 'absolute', left: 8, right: 8, top: 26, opacity: intro, transform: `translateY(${(1 - intro) * -12}px)`}}>
                <div style={{fontSize: 12, fontWeight: 500, color: C.accent}}>Mode guidé · Gratuit</div>
                <div style={{fontSize: 24, fontWeight: 500, letterSpacing: '-0.6px', margin: '8px 0 10px'}}>ALMA te guide pas à pas.</div>
                <p style={{margin: 0, color: C.muted, fontSize: 14}}>Tu n’as jamais codé ? C’est fait pour toi. Tu écris ton site toi-même, et ALMA te dit exactement quoi faire.</p>
                {['Dis quel site tu veux faire', 'Réponds à quelques questions', 'Suis les étapes dans MON SERVEUR'].map((t, i) => (
                  <div key={t} style={{display: 'flex', gap: 12, alignItems: 'center', marginTop: i ? 10 : 18, fontWeight: 500}}>
                    <span style={{width: 24, height: 24, borderRadius: 12, background: C.raised, display: 'grid', placeItems: 'center', fontSize: 12}}>{i + 1}</span>
                    {t}
                  </div>
                ))}
              </div>
            )}
            {sent && (
              <div style={{position: 'absolute', right: 0, top: Y.bubble, padding: '9px 16px 7px', borderRadius: 20, background: C.raised, whiteSpace: 'nowrap', ...up(at(T.send, POP))}}>
                Crée-moi une page qui redirige vers ce lien : <span style={{color: C.accent}}>{URL_TEXT}</span>
              </div>
            )}
            {thinking > 0.01 && (
              <div style={{position: 'absolute', left: 0, top: Y.thinking, display: 'flex', alignItems: 'center', gap: 14, fontSize: 13, color: C.muted, opacity: thinking}}>
                <Infinity3 width={32} rotate={(b - T.think[0]) * 220} />
                OpenMind réfléchit…
              </div>
            )}
            {b >= T.intro && <p style={{position: 'absolute', left: 0, top: Y.intro, margin: 0, ...up(at(T.intro))}}>Voici comment faire, en 3 étapes :</p>}
            {[<>Crée le fichier <Inline>redirection.html</Inline></>, <>Colle ce code :</>].map((item, i) => (
              <div key={i} style={{position: 'absolute', left: 4, top: Y.steps[i], display: 'flex', gap: 10, ...up(at(T.steps[i]))}}>
                <span style={{width: 16, textAlign: 'right'}}>{i + 1}.</span>
                <span>{item}</span>
              </div>
            ))}
            {/* code block, ALMA style: language + file name, no Copy button */}
            <div style={{position: 'absolute', left: 0, right: 0, top: Y.code, border: `1px solid ${C.border}`, borderRadius: 12, background: C.surface, ...up(at(T.block))}}>
              <div style={{display: 'flex', alignItems: 'center', height: 31, padding: '0 10px 0 15px', borderBottom: `1px solid ${C.border}`, fontFamily: FONT.mono, fontSize: 11, color: C.muted}}>
                html<span style={{marginLeft: 10, color: C.text}}>redirection.html</span>
              </div>
              <pre style={{margin: 0, padding: '15px 16px', fontFamily: FONT.mono, fontSize: 12.5, lineHeight: 1.75, whiteSpace: 'pre'}}>
                {CODE.map((_, i) => {
                  let left = shown[i];
                  const spot = LINK_LINES.indexOf(i);
                  const lit = spot < 0 ? 0 : glow * (0.75 + 0.25 * Math.sin(b * Math.PI * 2));
                  const landed = spot < 0 ? 0 : at(T.fly[spot] + T.flyDur, {damping: 8, stiffness: 200, mass: 0.5});
                  return (
                    <div key={i} style={{position: 'relative', height: LINE}}>
                      {lit > 0.01 && (
                        <span
                          style={{
                            position: 'absolute', left: `calc(${CODE[i].indexOf(URL_TEXT)}ch - 3px)`, width: `calc(${URL_TEXT.length}ch + 6px)`, top: 1, height: LINE - 2, borderRadius: 5,
                            background: `rgba(46, 197, 96, ${0.14 + 0.1 * lit})`, boxShadow: `0 0 0 1.5px rgba(46, 197, 96, ${0.6 * lit})`, transform: `scale(${1 + 0.08 * Math.max(0, landed - 1)})`,
                          }}
                        />
                      )}
                      <span style={{position: 'relative'}}>
                        {TOKENS[i].map(([str, color], j) => {
                          const part = str.slice(0, Math.max(0, left));
                          left -= str.length;
                          return part ? <span key={j} style={{color}}>{part}</span> : null;
                        })}
                        {i === caretLine && b > T.type[0] - 0.3 && (
                          <span style={{display: 'inline-block', width: 1.6, height: '1.15em', background: C.text, verticalAlign: '-0.2em', opacity: !codeDone || Math.floor(b * 2) % 2 === 0 ? 1 : 0}} />
                        )}
                      </span>
                    </div>
                  );
                })}
              </pre>
            </div>
            {b >= T.step3 && (
              <div style={{position: 'absolute', left: 4, top: Y.step3, display: 'flex', gap: 10, ...up(at(T.step3))}}>
                <span style={{width: 16, textAlign: 'right'}}>3.</span>
                <span>Remplace le lien par le tien.</span>
              </div>
            )}
            {/* the key moment: the link flies from the request into both places of the code */}
            {LINK_LINES.map((line, i) => {
              const u = Math.min(1, Math.max(0, (b - T.fly[i]) / T.flyDur));
              if (u <= 0 || u >= 1) return null;
              const e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
              const spot = linkSpot(line);
              const from = {x: listW - 16 - 128, y: Y.bubble + 9};
              const arc = Math.sin(Math.PI * e) * 60;
              return (
                <div
                  key={line}
                  style={{
                    position: 'absolute', left: `calc(${from.x * (1 - e) + spot.px * e}px + ${spot.ch * e}ch)`, top: from.y * (1 - e) + (spot.y + 1) * e - arc,
                    fontFamily: FONT.mono, fontSize: 12.5, lineHeight: `${LINE - 2}px`, padding: '0 3px', marginLeft: -3, borderRadius: 5, whiteSpace: 'nowrap',
                    color: C.accent, background: '#e3f6ea', boxShadow: `0 ${6 + 10 * Math.sin(Math.PI * e)}px ${14 + 14 * Math.sin(Math.PI * e)}px rgba(31, 122, 71, 0.22), 0 0 0 1.5px rgba(46, 197, 96, 0.7)`,
                    transform: `scale(${1 + 0.25 * Math.sin(Math.PI * e)})`, transformOrigin: '0 50%', opacity: u > 0.92 ? (1 - u) / 0.08 : 1,
                  }}
                >
                  {URL_TEXT}
                </div>
              );
            })}
          </div>

          {/* composer: the request is typed here */}
          <div style={{position: 'absolute', left: L.chat.x + 8, top: inputY, width: L.chat.w - 16, height: INPUT, display: 'flex', alignItems: 'center', gap: 8, border: `1px solid ${b > T.prompt[0] && !sent ? `color-mix(in srgb, ${C.accent} 45%, ${C.border})` : C.border}`, borderRadius: 26, background: C.raised, padding: '10px 10px 10px 18px'}}>
            <ImageIcon size={18} color={C.muted} />
            <span style={{flex: 1, fontSize: 15, marginLeft: 6, whiteSpace: 'nowrap', overflow: 'hidden', color: !sent && b > T.prompt[0] ? C.text : C.muted}}>
              {!sent && b > T.prompt[0] ? PROMPT.slice(0, typed(b, PROMPT.length, T.prompt)) : 'Quel site veux-tu faire ?'}
              {!sent && b > T.prompt[0] && <span style={{display: 'inline-block', width: 1.6, height: '1.1em', background: C.text, verticalAlign: '-0.18em', marginLeft: 1}} />}
            </span>
            <div style={{width: 34, height: 34, borderRadius: '50%', background: C.button, color: C.buttonText, display: 'grid', placeItems: 'center', opacity: !sent && b > T.prompt[0] ? 1 : 0.2, transform: `scale(${1 - 0.15 * Math.max(0, 1 - Math.abs(b - T.send) / 0.15)})`}}>
              <ArrowUp size={17} />
            </div>
          </div>

          {/* result: white on light, so a clear border and a soft shadow */}
          <div style={{position: 'absolute', left: L.result.x, top: L.result.y, width: L.result.w, height: L.result.h, borderRadius: 20, border: `1px solid ${C.border}`, background: C.surface, overflow: 'hidden', boxShadow: '0 18px 50px rgba(18, 20, 19, 0.08), 0 2px 6px rgba(18, 20, 19, 0.04)', display: 'flex', flexDirection: 'column'}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px 10px 18px', borderBottom: `1px solid ${C.border}`}}>
              <strong style={{fontSize: 14, fontWeight: 600}}>Résultat</strong>
              <div style={{display: 'flex', gap: 4}}>
                <span style={{display: 'flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 9, fontSize: 13, background: C.raised}}><Eye size={14} />Aperçu</span>
                <span style={{display: 'flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 9, fontSize: 13, color: C.muted}}><FileCode2 size={14} />Code</span>
              </div>
            </div>
            <div style={{position: 'relative', flex: 1, background: '#fff', overflow: 'hidden'}}>
              {!codeDone ? (
                <div style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: C.muted, padding: 20, textAlign: 'center'}}>L’aperçu de la page apparaîtra ici, à comparer avec ton résultat.</div>
              ) : (
                <div style={{position: 'absolute', inset: 0, padding: 8, fontFamily: "'Times New Roman', Times, serif", fontSize: 16, color: '#000', transform: `translateX(${-redirect * 30}%)`, opacity: 1 - redirect}}>
                  <p style={{margin: '8px 0'}}>Redirection… <a style={{color: '#0000ee', textDecoration: 'underline'}}>clique ici</a></p>
                </div>
              )}
              {codeDone && loading > 0 && redirect < 1 && <div style={{position: 'absolute', left: 0, top: 0, height: 3, width: `${loading * 100}%`, background: C.dot}} />}
              {redirect > 0 && <Destination k={redirect} />}
              {redirect > 0 && (
                <div style={{position: 'absolute', right: 10, bottom: 10, padding: '5px 10px', borderRadius: 999, background: 'rgba(18,20,19,0.82)', color: '#fff', fontFamily: FONT.mono, fontSize: 11, opacity: redirect, transform: `translateY(${(1 - redirect) * 10}px)`}}>
                  → monsite.fr
                </div>
              )}
            </div>
          </div>
        </div>
      </DirBlur>
    </AbsoluteFill>
  );
};

// Kept for reference by the timeline checks.
export const DEMO_BEATS = (SCENES.demo[1] - SCENES.demo[0]) * (60 / 120);
