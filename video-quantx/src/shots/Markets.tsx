import {AbsoluteFill} from 'remotion';
import {clamp, fmt, hit, lerp, outBack, outCubic, prog, rng} from '../math';
import {FONT} from '../theme';
import {NEW} from '../timeline';
import {HDWordmark, live, Logo} from '../ui';

// Nouveau plan : l'Accueil de QuantX, comme la vraie page (même mise en page, même palette que l'appli).
// Les indices arrivent un par un, le tableau passe de Populaires à Hausses puis à Baisses, les news se remplissent,
// puis la news Nvidia s'ouvre et la ligne Nvidia bouge en même temps.
const T = (k: number) => NEW.home[0] + k;
const Q = {bg: '#0B0B0C', card: '#161618', soft: '#1E1E21', line: 'rgba(255,255,255,0.06)', text: '#F4F4F5', muted: '#A1A1AA', up: '#3DD68C', down: '#FF7A7A'};
const pill = (up: boolean) => ({background: up ? 'rgba(61,214,140,0.16)' : 'rgba(255,122,122,0.16)', color: up ? Q.up : Q.down});

const spark = (seed: number, trend: number, n = 40) => { const r = rng(seed); let y = 0; return Array.from({length: n}, () => (y += (r() - 0.5 + trend * 0.08) * 1)); };
const Line = ({pts, w, h, color, draw = 1}: {pts: number[]; w: number; h: number; color: string; draw?: number}) => {
  const lo = Math.min(...pts), hi = Math.max(...pts), n = pts.length;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (n - 1)) * w).toFixed(1)},${(h - ((v - lo) / (hi - lo || 1)) * h).toFixed(1)}`).join('');
  return <svg width={w} height={h} style={{display: 'block', overflow: 'visible'}}><path d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeDasharray={1500} strokeDashoffset={1500 * (1 - draw)} /></svg>;
};

const INDICES = [['CAC 40', 7995.01, -0.86, ''], ['Euro Stoxx 50', 5559.64, -0.76, ''], ['S&P 500', 6461.03, -0.36, ''], ['Nasdaq 100', 23612.17, -0.89, ''], ['BTC', 99016, -2.01, ' $'], ['EUR/USD', 1.0836, -0.26, '']] as const;
type Row = [string, string, string, number, number, string];
const POP: Row[] = [['btc', 'Bitcoin', 'BTC', 99016, -2.01, '3,9 Md $'], ['nvda', 'Nvidia', 'NVDA · Nasdaq', 174.29, 0.3, '97,6 M'], ['tsla', 'Tesla', 'TSLA · Nasdaq', 457.26, 0.55, '93,9 M'], ['aapl', 'Apple', 'AAPL · Nasdaq', 247.36, 1.37, '46,6 M'], ['eth', 'Ether', 'ETH', 3602.07, 0.55, '3,3 Md $']];
const UP: Row[] = [['sol', 'Solana', 'SOL', 214.3, 7.42, '4,1 Md $'], ['nvda', 'Nvidia', 'NVDA · Nasdaq', 181.4, 4.38, '142 M'], ['tsla', 'Tesla', 'TSLA · Nasdaq', 471.9, 3.75, '118 M'], ['meta', 'Meta', 'META · Nasdaq', 612.4, 2.94, '21,3 M'], ['aapl', 'Apple', 'AAPL · Nasdaq', 247.36, 1.37, '46,6 M']];
const DOWN: Row[] = [['btc', 'Bitcoin', 'BTC', 99016, -2.01, '3,9 Md $'], ['msft', 'Microsoft', 'MSFT · Nasdaq', 486.2, -1.83, '24,1 M'], ['googl', 'Alphabet', 'GOOGL · Nasdaq', 168.2, -1.12, '31,7 M'], ['eth', 'Ether', 'ETH', 3552.9, -0.84, '3,1 Md $'], ['xau', 'Or', 'XAU', 2718.4, -0.31, '—']];
const NEWS = [
  ['N', 'il y a 19 min', 'Nasdaq 100', -0.89, 'Wall Street : rotation des valeurs technologiques vers les valeurs défensives', 'Les investisseurs prennent leurs bénéfices sur la tech pour des valeurs plus calmes.'],
  ['googl', 'il y a 31 min', 'GOOGL', 1.78, 'Alphabet : la recherche résiste face aux assistants d’IA, selon une étude', 'La recherche Google reste la première source de revenus d’Alphabet.'],
  ['nvda', 'il y a 2 min', 'NVDA', 4.38, 'Nvidia : résultats record, le chiffre d’affaires des centres de données bondit', 'Les acheteurs reviennent sur toute la tech. Le titre accélère en séance.'],
] as const;

const TabBar = ({items, active, size = 19}: {items: string[]; active: number; size?: number}) => (
  <div style={{display: 'flex', gap: 8}}>
    {items.map((t, i) => <div key={t} style={{fontSize: size, fontWeight: i === active ? 600 : 500, padding: '11px 20px', borderRadius: 999, background: i === active ? Q.text : Q.soft, color: i === active ? Q.bg : '#d4d4d8'}}>{t}</div>)}
  </div>
);

export const Markets = ({b}: {b: number}) => {
  const enter = outCubic(prog(b, T(0), T(0.6))), zoom = lerp(1.05, 1, outCubic(prog(b, T(0), T(3))));
  const tab = b >= T(6.8) && b < T(9.2) ? 2 : b >= T(4.5) && b < T(9.2) ? 1 : 0;
  const rows = tab === 1 ? UP : tab === 2 ? DOWN : POP, tabAt = tab === 1 ? T(4.5) : tab === 2 ? T(6.8) : b >= T(9.2) ? T(9.2) : T(2.2);
  const open = outCubic(prog(b, T(9.5), T(10.1))), move = prog(b, T(9.7), T(13.5));
  return (
    <AbsoluteFill style={{background: Q.bg, fontFamily: FONT.ui, color: Q.text, fontVariantNumeric: 'tabular-nums'}}>
      <AbsoluteFill style={{transform: `scale(${zoom})`, transformOrigin: '50% 20%', opacity: enter}}>
        {/* En-tête de l'appli. */}
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 92, borderBottom: `1px solid ${Q.line}`, display: 'flex', alignItems: 'center', padding: '0 52px', gap: 18}}>
          <HDWordmark h={30} /><span style={{fontSize: 17, color: Q.muted, border: '1px solid rgba(255,255,255,0.14)', padding: '5px 12px', borderRadius: 999}}>Version test</span>
          <div style={{flex: 1, display: 'flex', justifyContent: 'center'}}>
            <div style={{display: 'flex', gap: 4, background: Q.card, padding: 5, borderRadius: 999}}>
              {['Accueil', 'Portefeuille', 'Graphiques', 'Stratégies', 'Herzig'].map((t, i) => <div key={t} style={{fontSize: 19, fontWeight: i ? 500 : 600, padding: '11px 22px', borderRadius: 999, background: i ? 'transparent' : Q.text, color: i ? '#d4d4d8' : Q.bg}}>{t}{i === 4 && <span style={{color: Q.up}}>.</span>}</div>)}
            </div>
          </div>
          <div style={{width: 230, height: 52, borderRadius: 999, background: Q.card, display: 'flex', alignItems: 'center', padding: '0 20px', color: Q.muted, fontSize: 18}}>Rechercher</div>
          <div style={{height: 52, borderRadius: 999, background: Q.card, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', fontSize: 19, fontWeight: 600}}>48 362,57 € <span style={{color: Q.up, fontWeight: 500}}>+4,82 %</span></div>
        </div>
        {/* Titre. */}
        <div style={{position: 'absolute', left: 52, top: 128}}>
          <div style={{fontSize: 68, fontWeight: 600, letterSpacing: '-0.04em'}}>Marchés</div>
          <div style={{fontSize: 22, color: '#d4d4d8', marginTop: 6}}>Jeudi 22 octobre · Paris fermé · New York ouvert · Crypto ouvert</div>
        </div>
        <div style={{position: 'absolute', right: 52, top: 170}}><TabBar items={['Tout', 'Actions', 'Crypto', 'Indices']} active={0} /></div>
        {/* 1. Les indices, un par un. */}
        <div style={{position: 'absolute', left: 52, right: 52, top: 290, display: 'flex', gap: 16}}>
          {INDICES.map(([n, v, c, u], i) => {
            const at = T(0.5 + i * 0.3), k = outBack(prog(b, at, at + 0.35)), roll = outCubic(prog(b, at, at + 1.1));
            return (
              <div key={n} style={{flex: 1, height: 160, borderRadius: 24, background: Q.card, padding: '20px 22px', boxSizing: 'border-box', position: 'relative', opacity: clamp(k * 1.4), transform: `translateY(${(1 - Math.min(1, k)) * 36}px)`}}>
                <div style={{fontSize: 19, color: '#d4d4d8'}}>{n}</div>
                <div style={{fontSize: 34, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 8}}>{fmt(live(v * lerp(0.93, 1, roll), b, i + 3, 0.0005), v < 10 ? 4 : v > 50000 ? 0 : 2)}{u}</div>
                <div style={{fontSize: 19, color: c >= 0 ? Q.up : Q.down, marginTop: 6}}>{(c >= 0 ? '+' : '-') + fmt(Math.abs(c))} %</div>
                <div style={{position: 'absolute', right: 20, bottom: 26}}><Line pts={spark(i + 50, -1)} w={76} h={28} color={Q.down} draw={roll} /></div>
              </div>
            );
          })}
        </div>
        {/* 2. Le tableau des actifs : Populaires, puis Hausses, puis Baisses. */}
        <div style={{position: 'absolute', left: 52, top: 480, width: 1250, height: 700, borderRadius: 32, background: Q.card, padding: '34px 44px', boxSizing: 'border-box', opacity: outCubic(prog(b, T(1.8), T(2.3)))}}>
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
            <div style={{fontSize: 36, fontWeight: 600}}>Actifs</div>
            <TabBar items={['Populaires', 'Hausses', 'Baisses', 'Plus échangées', 'Ma watchlist']} active={tab} size={18} />
          </div>
          <div style={{display: 'flex', fontSize: 18, color: Q.muted, marginTop: 30, paddingBottom: 14, borderBottom: `1px solid ${Q.line}`}}>
            <span style={{width: 390}}>Actif</span><span style={{width: 250}}>Séance</span><span style={{width: 150, textAlign: 'right'}}>Prix</span><span style={{width: 190, textAlign: 'right'}}>Jour</span><span style={{flex: 1, textAlign: 'right'}}>Volume</span>
          </div>
          {rows.map(([s, n, sub, p, c, vol], i) => {
            const k = outCubic(prog(b, tabAt + i * 0.12, tabAt + 0.35 + i * 0.12)), nv = s === 'nvda' && tab === 0 && b >= T(9.2);
            const price = nv ? lerp(p, 181.4, outCubic(move)) : p, pct = nv ? lerp(c, 4.38, outCubic(move)) : c, up = pct >= 0;
            const star = (tab === 1 && (s === 'nvda' || s === 'tsla')) || (tab === 2 && s === 'msft') || nv;
            return (
              <div key={tab + s} style={{display: 'flex', alignItems: 'center', height: 92, borderBottom: `1px solid ${Q.line}`, opacity: k, transform: `translateX(${(1 - k) * 40}px)`, background: star ? `rgba(${up ? '61,214,140' : '255,122,122'},${nv ? 0.06 + 0.04 * open : 0.05})` : undefined, margin: '0 -16px', padding: '0 16px', borderRadius: star ? 16 : 0}}>
                <div style={{width: 390, display: 'flex', alignItems: 'center', gap: 18}}><Logo s={s} size={56} /><div><div style={{fontSize: 23}}>{n}</div><div style={{fontSize: 18, color: Q.muted}}>{sub}</div></div></div>
                <div style={{width: 250}}><Line pts={spark(i * 7 + tab * 31 + 3, up ? 1 : -1, nv ? Math.round(lerp(40, 52, move)) : 40)} w={190} h={52} color={up ? Q.up : Q.down} draw={outCubic(prog(b, tabAt + i * 0.12, tabAt + 0.9 + i * 0.12))} /></div>
                <div style={{width: 150, textAlign: 'right', fontSize: 23}}>{fmt(live(price, b, i + tab * 5, 0.0004), p > 50000 ? 0 : 2)} $</div>
                <div style={{width: 190, display: 'flex', justifyContent: 'flex-end'}}><span style={{...pill(up), fontSize: 21, fontWeight: 600, padding: '9px 16px', borderRadius: 12, transform: `scale(${1 + (nv ? 0.12 * hit(b, T(9.8), 2) : 0)})`}}>{(up ? '+' : '-') + fmt(Math.abs(pct))} %</span></div>
                <div style={{flex: 1, textAlign: 'right', fontSize: 21, color: '#d4d4d8'}}>{vol}</div>
              </div>
            );
          })}
        </div>
        {/* 3. Pourquoi ça bouge : les news arrivent, puis celle de Nvidia s'ouvre. */}
        <div style={{position: 'absolute', left: 1326, top: 480, width: 542, height: 700, borderRadius: 32, background: Q.card, padding: '34px 36px', boxSizing: 'border-box', overflow: 'hidden', opacity: outCubic(prog(b, T(2.4), T(2.9)))}}>
          <div style={{fontSize: 30, fontWeight: 600}}>Pourquoi ça bouge</div>
          <div style={{marginTop: 18}}><TabBar items={['Tout', 'Mes actifs']} active={0} size={17} /></div>
          <div style={{marginTop: 18, display: 'flex', flexDirection: 'column-reverse'}}>
            {NEWS.map(([s, when, tk, c, title, body], i) => {
              const at = T(3 + i * 1.6), k = outCubic(prog(b, at, at + 0.4)), nv = s === 'nvda', ex = nv ? open : 0;
              if (k <= 0) return null;
              return (
                <div key={title} style={{display: 'flex', gap: 16, padding: '20px 0', borderTop: `1px solid ${Q.line}`, opacity: k, transform: `translateY(${(1 - k) * -24}px)`, background: ex ? `rgba(61,214,140,${0.07 * ex})` : undefined, borderRadius: ex ? 16 : 0, margin: ex ? '0 -14px' : 0, paddingLeft: ex ? 14 : 0, paddingRight: ex ? 14 : 0}}>
                  {s === 'N' ? <div style={{width: 48, height: 48, flex: 'none', borderRadius: '50%', background: Q.soft, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 19}}>N</div> : <Logo s={s} size={48} />}
                  <div style={{flex: 1}}>
                    <div style={{display: 'flex', gap: 10, alignItems: 'center', fontSize: 16, color: Q.muted}}>{when}<span style={{border: '1px solid rgba(255,255,255,0.15)', borderRadius: 999, padding: '2px 9px'}}>Fictif</span><span style={{marginLeft: 'auto'}}>{tk} <b style={{color: c >= 0 ? Q.up : Q.down}}>{(c >= 0 ? '+' : '-') + fmt(Math.abs(nv ? c * (0.07 + 0.93 * outCubic(move)) : c))} %</b></span></div>
                    <div style={{fontSize: 22, fontWeight: 600, lineHeight: 1.3, marginTop: 6}}>{title}</div>
                    {(!nv || ex > 0) && <div style={{fontSize: 18, color: '#d4d4d8', lineHeight: 1.45, marginTop: 8, opacity: nv ? ex : 1, maxHeight: nv ? 90 * ex : undefined, overflow: 'hidden'}}>{body}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
