import {useEffect, useId, useRef, useState, type ReactNode} from 'react';
import {initialOf, localLogo, remoteLogo} from '../../lib/quantx/logos';
import {fmtPct, fmtSignedEur} from '../../lib/quantx/format';

/** Composants communs de QuantX. Couleurs : variables --qx-* de quantx.css. */

/** Logos qui n’ont pas pu être chargés : on ne les redemande pas pendant la session. */
const broken=new Set<string>();

/** Le seul composant de logo de QuantX : actifs (NVDA, BTC, AIR.PA…) et applis (n26, coinbase…). */
export function AssetLogo({symbol,size=40,className=''}:{symbol:string,size?:number,className?:string}){
  const [failed,setFailed]=useState<string|null>(null);
  const src=localLogo(symbol)??remoteLogo(symbol);
  const style={width:size,height:size};
  if(!src||failed===symbol||broken.has(symbol))
    return <span className={`qx-logo qx-logo-initial ${className}`} style={{...style,fontSize:Math.round(size*.42)}} aria-hidden="true">{initialOf(symbol)}</span>;
  return <img className={`qx-logo ${className}`} src={src} width={size} height={size} style={style} alt="" loading="lazy" decoding="async"
    onError={()=>{broken.add(symbol);setFailed(symbol)}}/>;
}

/** « QuantX. » : le mot-symbole, suivi du point vert. */
export const Wordmark=({className=''}:{className?:string})=><span className={`qx-wordmark ${className}`}>QuantX<span>.</span></span>;
/** Herzig : rond blanc, « H » noir et point vert. */
export const HerzigMark=({size=34}:{size?:number})=><span className="qx-hmark" style={{width:size,height:size,fontSize:Math.round(size*.47)}} aria-hidden="true">H<span>.</span></span>;
export const HerzigName=()=><>Herzig<span className="qx-dot">.</span></>;

/** Variation colorée ; `chip` : sur fond teinté (tableaux). */
/** Variation en % ; avec `amount`, le gain ou la perte en euros devant : « +12,40 € (+0,34 %) ». */
export function Delta({value,amount,chip=false,decimals=2,className=''}:{value:number,amount?:number,chip?:boolean,decimals?:number,className?:string}){
  const dir=value>0?'up':value<0?'down':'flat';
  return <span className={`qx-delta ${dir} ${chip?'chip':''} ${className}`}>{amount===undefined?fmtPct(value,decimals):`${fmtSignedEur(amount)} (${fmtPct(value,decimals)})`}</span>;
}

/** Onglets en pilule. `tone` : fond des onglets inactifs (raised : #1E1E21, card : #161618, none : transparent). */
export function Pills<T extends string>({options,value,onChange,label,tone='raised',size='md',className=''}:{options:readonly T[]|{id:T,label:ReactNode}[],value:T,onChange:(v:T)=>void,label:string,tone?:'raised'|'card'|'none',size?:'sm'|'md'|'lg',className?:string}){
  const list=(options as readonly (T|{id:T,label:ReactNode})[]).map(o=>typeof o==='string'?{id:o,label:o as ReactNode}:o);
  return <div role="tablist" aria-label={label} className={`qx-pills tone-${tone} size-${size} ${className}`}>
    {list.map(o=><button key={o.id} type="button" role="tab" aria-selected={o.id===value} className={o.id===value?'on':''} onClick={()=>onChange(o.id)}>{o.label}</button>)}
  </div>;
}

/** Mini-courbe : verte si la dernière valeur dépasse la première, rouge sinon. */
export function Sparkline({points,width=72,height=28,className='',stroke=1.6}:{points:number[],width?:number,height?:number,className?:string,stroke?:number}){
  if(points.length<2)return <svg className={className} width={width} height={height} aria-hidden="true"/>;
  const lo=Math.min(...points),hi=Math.max(...points),span=hi-lo||1,pad=2;
  const d=points.map((p,i)=>`${i?'L':'M'}${(i/(points.length-1)*(width-2*pad)+pad).toFixed(1)} ${((hi-p)/span*(height-2*pad)+pad).toFixed(1)}`).join(' ');
  const up=points[points.length-1]>=points[0];
  return <svg className={`qx-spark ${className}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" aria-hidden="true">
    <path d={d} fill="none" stroke={up?'var(--qx-up)':'var(--qx-down)'} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  </svg>;
}

export const Disclaimer=({children='Version test · données simulées · pas un conseil en investissement'}:{children?:ReactNode})=><p className="qx-disclaimer">{children}</p>;

/** Fenêtre modale légère (ordre démo, confirmation). Échap et clic à l’extérieur ferment. */
export function Sheet({title,onClose,children}:{title:string,onClose:()=>void,children:ReactNode}){
  const id=useId(),ref=useRef<HTMLDivElement>(null);
  // onClose change à chaque rendu du parent (cours en direct) : on garde la dernière version sans relancer l’effet,
  // sinon le focus repartait sur le premier bouton pendant la saisie.
  const close=useRef(onClose);close.current=onClose;
  useEffect(()=>{
    const prev=document.activeElement as HTMLElement|null;
    // Un champ en autoFocus a déjà le focus : on ne le lui reprend pas.
    if(!ref.current?.contains(document.activeElement))(ref.current?.querySelector<HTMLElement>('input,select,textarea')??ref.current?.querySelector<HTMLElement>('button'))?.focus();
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close.current()};
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('keydown',key);prev?.focus()};
  },[]);
  return <div className="qx-sheet-shade" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div className="qx-sheet" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  </div>;
}

/** Heure qui avance d’elle-même (marchés, agenda). */
export function useNow(every=30_000){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),every);return()=>clearInterval(t)},[every]);
  return now;
}

/** Première lettre en capitale (« jeu. 14:30 » → « Jeu. 14:30 »). */
export const capital=(s:string)=>s.charAt(0).toLocaleUpperCase('fr')+s.slice(1);

/** Saisie du capital de départ : curseur, champ numérique (espaces entre les milliers) et raccourcis, de 1 000 à 100 000 €. */
export function CapitalPicker({value,onChange}:{value:number,onChange:(v:number)=>void}){
  const [text,setText]=useState<string|null>(null);
  const fmt=(n:number)=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00A0');
  const commit=(raw:string)=>{const n=Number(raw.replace(/\D/g,''));if(n)onChange(Math.min(100_000,Math.max(1_000,Math.round(n/1_000)*1_000)));setText(null)};
  const typed=text!==null?Number(text.replace(/\D/g,'')):value,over=typed>100_000;
  return <div className="qx-capital">
    <label className="qx-amount"><input inputMode="numeric" aria-label="Capital de départ en euros" value={text??fmt(value)} style={{width:`${Math.max(1,(text??fmt(value)).length)+.3}ch`}}
      onChange={e=>setText(fmt(Number(e.target.value.replace(/\D/g,'').slice(0,7))||0))} onBlur={e=>commit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commit(e.currentTarget.value)}}}/><span>€</span></label>
    {over&&<p className="qx-error" role="alert">100 000 € au maximum.</p>}
    <input type="range" className="qx-range" min={1_000} max={100_000} step={1_000} value={value} aria-label="Capital de départ" onChange={e=>{setText(null);onChange(Number(e.target.value))}}
      style={{['--p' as string]:`${(value-1_000)/990}%`}}/>
    <div className="qx-range-ends" aria-hidden="true"><span>1 000 €</span><span>100 000 €</span></div>
    <div className="qx-chips">{[5_000,10_000,50_000,100_000].map(v=><button key={v} type="button" className={value===v?'on':''} onClick={()=>{setText(null);onChange(v)}}>{fmt(v)} €</button>)}</div>
  </div>;
}
