import type {CSSProperties, ReactNode} from 'react';
import {Code2, MessageSquare, Monitor} from 'lucide-react';
import {interpolate} from 'remotion';
import {C, FONT} from './theme';

/** A line of text that rises out of an invisible baseline. k: 0 → hidden, 1 → in place. */
export const Rise = ({k, out = 0, children, style}: {k: number; out?: number; children: ReactNode; style?: CSSProperties}) => (
  <div style={{overflow: 'hidden', paddingBottom: '0.16em', marginBottom: '-0.16em', ...style}}>
    <div style={{transform: `translateY(${(1 - k) * 115 - out * 115}%)`}}>{children}</div>
  </div>
);

/** The round dot of "Alexandrie." (.lp-hero-word > span): 0.095em, 0.045em from the last letter. */
export const Dot = ({style}: {style?: CSSProperties}) => (
  <span
    style={{
      display: 'inline-block', width: '0.095em', height: '0.095em', marginLeft: '0.045em', borderRadius: '50%',
      background: C.dot, verticalAlign: 'baseline', ...style,
    }}
  />
);

/** "Alexandrie." exactly as the landing hero sets it. */
export const AlexandrieWord = ({size, dot = 1, style}: {size: number; dot?: number; style?: CSSProperties}) => (
  <span style={{fontFamily: FONT.brand, fontWeight: 600, fontSize: size, letterSpacing: '-0.075em', lineHeight: 1.13, color: C.text, whiteSpace: 'nowrap', ...style}}>
    Alexandrie
    <Dot style={{transform: `scale(${dot})`, transformOrigin: '50% 100%'}} />
  </span>
);

/* ───── the module tabs of the workspace header (.workspace-tabs, compact version) ───── */

const TABS = [
  {label: 'Alexandrie', Icon: MessageSquare, w: 104},
  {label: 'OpenMind', Icon: Code2, w: 108},
  {label: 'LUX', Icon: Monitor, w: 68},
];
const tabLeft = (i: number) => 2 + TABS.slice(0, i).reduce((s, t) => s + t.w, 0);

/** active: a float, so the pill can slide from one tab to the next. */
export const WorkspaceTabs = ({active}: {active: number}) => {
  const i = Math.floor(active), f = active - i;
  const left = interpolate(f, [0, 1], [tabLeft(i), tabLeft(Math.min(2, i + 1))]);
  const width = interpolate(f, [0, 1], [TABS[i].w, TABS[Math.min(2, i + 1)].w]);
  return (
    <div style={{position: 'relative', width: 284, height: 34, padding: 2, borderRadius: 50, background: C.raised, display: 'flex', fontFamily: FONT.ui}}>
      <div style={{position: 'absolute', left, top: 2, width, height: 30, borderRadius: 40, background: C.bg, border: `1px solid ${C.border}`, boxShadow: '0 2px 7px #00000008'}} />
      {TABS.map(({label, Icon, w}, n) => {
        const on = 1 - Math.min(1, Math.abs(active - n));
        return (
          <div key={label} style={{position: 'relative', width: w, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, fontWeight: 500, color: on > 0.5 ? C.text : C.muted}}>
            <Icon size={13} strokeWidth={2} />
            {label}
          </div>
        );
      })}
    </div>
  );
};

/* ───── the ALMA / Normal selector of OpenMind (.omw-modes) ───── */

const MODES = [
  {label: 'ALMA', w: 104, tag: 'Gratuit'},
  {label: 'Normal', w: 78},
];

/** alma: 0 → Normal is active, 1 → ALMA is active (the pill slides between them). */
export const ModeSwitch = ({alma}: {alma: number}) => {
  const left = interpolate(alma, [0, 1], [3 + MODES[0].w, 3]);
  const width = interpolate(alma, [0, 1], [MODES[1].w, MODES[0].w]);
  return (
    <div style={{position: 'relative', display: 'flex', padding: 3, borderRadius: 30, background: C.raised, fontFamily: FONT.ui}}>
      <div style={{position: 'absolute', left, top: 3, width, bottom: 3, borderRadius: 30, background: C.bg, border: `1px solid ${C.border}`}} />
      {MODES.map((m, n) => {
        const on = n === 0 ? alma : 1 - alma;
        const color = n === 0 && on > 0.5 ? C.accent : on > 0.5 ? C.text : C.muted;
        return (
          <div key={m.label} style={{position: 'relative', width: m.w, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13, fontWeight: 500, color}}>
            {m.label}
            {m.tag && (
              <em style={{fontStyle: 'normal', fontSize: 10.5, fontWeight: 500, padding: '1px 6px', borderRadius: 8, color: C.accent, border: `1px solid color-mix(in srgb, ${C.accent} 40%, ${C.border})`}}>
                {m.tag}
              </em>
            )}
          </div>
        );
      })}
    </div>
  );
};

/** A plain mouse pointer, for the click on ALMA. */
export const Pointer = ({press = 0}: {press?: number}) => (
  <svg width={26} height={30} viewBox="0 0 26 30" style={{transform: `scale(${1 - 0.12 * press})`, transformOrigin: '4px 3px', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))'}}>
    <path d="M4 3l17 15-8 1.2 4.6 8.4-3.3 1.6-4.5-8.6L4 26z" fill={C.text} stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);
