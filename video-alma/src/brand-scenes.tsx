import type {CSSProperties} from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {WorkspaceTabs} from './components';
import {dropDot} from './drop';
import {DirBlur, FallingDot, Mask} from './fx';
import {C, FONT} from './theme';
import {FPS, FRAMES_PER_BEAT} from './timeline';
import {POP, SNAP, useScene} from './use-scene';

const page: CSSProperties = {background: C.bg, alignItems: 'center', justifyContent: 'center', textAlign: 'center', overflow: 'hidden'};
const display = (size: number, extra?: CSSProperties): CSSProperties => ({fontFamily: FONT.brand, fontWeight: 600, fontSize: size, letterSpacing: '-0.055em', lineHeight: 1.04, color: C.text, ...extra});
const SYMBOL = {src: 'assets/alexandrie-symbol-clear.png', ratio: 666 / 373};

/** The transparent infinity symbol of the site's hero, turning in 3D. */
const Symbol3D = ({width, angle, style}: {width: number; angle: number; style?: CSSProperties}) => (
  <div style={{perspective: 1600, ...style}}>
    <Img src={staticFile(SYMBOL.src)} style={{width, height: width / SYMBOL.ratio, display: 'block', transform: `rotateY(${angle}deg)`}} />
  </div>
);

/* ───────── 0–2 s · Opening ───────── */

export const Opening = () => {
  const {b, at, ease, vertical, frame} = useScene();
  const spinAt = (f: number) => {
    const k = at(0.1 - (frame - f) / FRAMES_PER_BEAT, {damping: 16, stiffness: 55, mass: 1});
    return k * 360 + ease(2.0, 2.55) * 90;
  };
  const angle = spinAt(frame), speed = Math.abs(angle - spinAt(frame - 1));
  const word = at(2.35, POP);
  return (
    <AbsoluteFill style={page}>
      {b < 2.6 && (
        <DirBlur x={Math.min(18, speed * 0.6)} style={{transform: `scale(${0.82 + 0.18 * at(0, POP)})`}}>
          <Symbol3D width={vertical ? 640 : 760} angle={angle} />
        </DirBlur>
      )}
      {b >= 2.3 && (
        <div style={{position: 'absolute', perspective: 1600}}>
          <div style={{...display(vertical ? 168 : 214, {letterSpacing: '-0.075em', lineHeight: 1.13}), whiteSpace: 'nowrap', transform: `rotateY(${(1 - word) * -90}deg)`, opacity: word > 0.02 ? 1 : 0}}>
            Alexandrie
            <FallingDot b={b} land={3} height={1.3} ring={0.7} />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

/* ───────── 2–4 s · OpenMind ───────── */

export const OpenMindIntro = () => {
  const {at, b, vertical} = useScene();
  const tabs = at(0, POP);
  const select = at(0.7, SNAP);
  return (
    <AbsoluteFill style={page}>
      <div style={{position: 'absolute', top: vertical ? 520 : 200, left: '50%', perspective: 1200, transform: `translateX(-50%)`}}>
        <div style={{transform: `translateY(${(1 - tabs) * -160}px) rotateX(${(1 - tabs) * 50}deg) scale(${vertical ? 3.2 : 2.7})`, transformOrigin: '50% 0', opacity: Math.min(1, tabs * 1.5)}}>
          <WorkspaceTabs active={select} />
        </div>
      </div>
      <div style={{position: 'absolute', top: vertical ? 860 : 470, left: 0, right: 0}}>
        {b < 2.4 && (
          <Mask k={at(0.3)} out={at(2, SNAP)} style={display(vertical ? 170 : 190)}>
            OpenMind
            <FallingDot b={b} land={0.75} height={0.9} />
          </Mask>
        )}
        {b >= 1.9 && (
          <div style={display(vertical ? 138 : 150)}>
            <Mask k={at(2.0)}>{vertical ? 'Un nouveau' : 'Un nouveau modèle.'}</Mask>
            {vertical && <Mask k={at(2.15)}>modèle.</Mask>}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/* ───────── 4–7 s · Drop 1: ALMA. ───────── */

/** A capital that falls onto the baseline on its beat, smeared vertically while it falls. */
const FallingLetter = ({ch, land, b}: {ch: string; land: number; b: number}) => {
  const d = dropDot(b, land, {height: 1.25, fall: 0.38, bounce: 0.08});
  const prev = dropDot(b - 1 / FRAMES_PER_BEAT, land, {height: 1.25, fall: 0.38, bounce: 0.08});
  const speed = Math.abs(d.y - prev.y) * 250; // em per frame → px of blur
  const squash = d.since >= 0 ? 0.12 * Math.exp(-d.since / 0.08) : 0;
  return (
    <DirBlur y={Math.min(26, speed)} style={{display: 'inline-block', opacity: d.visible ? 1 : 0}}>
      <span style={{display: 'inline-block', transform: `translateY(${d.y}em) scale(${1 + squash}, ${1 - squash})`, transformOrigin: '50% 100%'}}>{ch}</span>
    </DirBlur>
  );
};

/** "ALMA." — letters on beats `letters`, an optional 3D flip, the dot on `dot`. */
export const AlmaWordmark = ({size, letters, flipAt, dot, ring = 1, pulse = 0}: {size: number; letters: number[]; flipAt?: number; dot: number; ring?: number; pulse?: number}) => {
  const {at, b} = useScene();
  const flip = flipAt === undefined ? 0 : at(flipAt, {damping: 13, stiffness: 85, mass: 0.9});
  return (
    <div style={{perspective: 1800}}>
      <div style={{...display(size, {letterSpacing: '0.06em', lineHeight: 1}), whiteSpace: 'nowrap', transform: `rotateY(${flip * 360}deg)`}}>
        {'ALMA'.split('').map((ch, i) => <FallingLetter key={i} ch={ch} land={letters[i]} b={b} />)}
        <span style={{marginLeft: '-0.06em'}}>
          <FallingDot b={b} land={dot} height={2} ring={ring} pulse={pulse} />
        </span>
      </div>
    </div>
  );
};

export const AlmaDrop = () => {
  const {vertical} = useScene();
  return (
    <AbsoluteFill style={page}>
      <AlmaWordmark size={vertical ? 250 : 300} letters={[0, 1, 2, 3]} flipAt={3.6} dot={5} />
    </AbsoluteFill>
  );
};

/* ───────── 20–23 s · What ALMA tells you ───────── */

const WHAT = [
  ['Quel fichier', 'créer.'],
  ['Quel code', 'coller.'],
  ['Où le', 'coller.'],
  ['Comment', 'vérifier.'],
  ['La méthode', 'vue en cours.'],
];

export const What = () => {
  const {at, b, vertical} = useScene();
  const size = vertical ? 92 : 84;
  const lineH = vertical ? size * 2.08 + 26 : size * 1.08 + 18;
  // the list grows one line per beat and keeps itself centred
  const shown = WHAT.reduce((n, _, i) => n + at(i, SNAP), 0);
  const shift = (WHAT.length - shown) * lineH * 0.5;
  return (
    <AbsoluteFill style={page}>
      <div style={{transform: `translateY(${shift}px)`, textAlign: 'left', width: vertical ? 900 : 1300}}>
        {WHAT.map(([a, c], i) => {
          const k = at(i, POP);
          const current = at(i + 1, SNAP);
          const last = i === WHAT.length - 1;
          const color = last ? C.text : current > 0.5 ? '#9ea39f' : C.text;
          return (
            <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: vertical ? 34 : 30, marginBottom: vertical ? 26 : 18, opacity: k > 0.01 ? 1 : 0}}>
              <span style={{fontFamily: FONT.mono, fontSize: size * 0.32, color: last ? C.accent : '#9ea39f', marginTop: size * 0.22, width: size * 0.5, transform: `scale(${Math.min(1.2, k)})`}}>
                0{i + 1}
              </span>
              <div style={display(size, {color})}>
                {vertical ? (
                  <>
                    <Mask k={k}>{a}</Mask>
                    <Mask k={at(i + 0.08, POP)}>
                      {c.replace(/\.$/, '')}
                      {last ? <FallingDot b={b} land={i + 0.6} height={1.2} ring={0.5} /> : '.'}
                    </Mask>
                  </>
                ) : (
                  <Mask k={k}>
                    {a} {c.replace(/\.$/, '')}
                    {last ? <FallingDot b={b} land={i + 0.6} height={1.2} ring={0.5} /> : '.'}
                  </Mask>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/* ───────── 27–30 s · The end ───────── */

export const EndCard = () => {
  const {at, b, vertical, frame} = useScene();
  const lines = ['25 octobre.', 'Gratuit.', 'Sur OpenMind.'];
  const pulse = at(5, {damping: 8, stiffness: 160, mass: 0.6}) * (1 - at(5.5, {damping: 200}));
  const symbol = at(1.6);
  return (
    <AbsoluteFill style={{...page, justifyContent: 'flex-start'}}>
      <div style={{position: 'absolute', top: vertical ? 420 : 150, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
        <AlmaWordmark size={vertical ? 260 : 250} letters={[0, 0.2, 0.4, 0.6]} dot={1.2} ring={0.6} pulse={pulse} />
      </div>
      <div style={{position: 'absolute', top: vertical ? 840 : 500, left: 0, right: 0, display: 'flex', flexDirection: vertical ? 'column' : 'row', justifyContent: 'center', alignItems: 'center', gap: vertical ? 0 : 34}}>
        {lines.map((l, i) => (
          <Mask key={l} k={at(2 + i, POP)} style={display(vertical ? 104 : 84, {color: i === 1 ? C.accent : C.text})}>
            {l}
          </Mask>
        ))}
      </div>
      <div style={{position: 'absolute', bottom: vertical ? 210 : 70, left: '50%', transform: `translateX(-50%) translateY(${(1 - symbol) * 30}px)`, opacity: symbol}}>
        <Symbol3D width={vertical ? 300 : 230} angle={(frame / FPS) * 70} />
      </div>
    </AbsoluteFill>
  );
};
