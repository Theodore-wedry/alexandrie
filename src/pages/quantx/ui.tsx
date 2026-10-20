import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';
import {fmtPct} from '../../lib/quantx/format';

/** Chargement asynchrone d’un service, avec relance après erreur. */
export function useAsync<T>(load:()=>Promise<T>,deps:unknown[]){
  const [state,setState]=useState<{data:T|null,error:string,loading:boolean}>({data:null,error:'',loading:true});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let live=true;
    setState(s=>({...s,loading:true,error:''}));
    load().then(data=>{if(live)setState({data,error:'',loading:false})},e=>{if(live)setState({data:null,error:e instanceof Error?e.message:'Erreur inattendue.',loading:false})});
    return()=>{live=false};
  },[...deps,attempt]);
  return {...state,retry:useCallback(()=>setAttempt(a=>a+1),[])};
}

/** Bloc du tableau de bord : titre, actions, contenu. */
export function Panel({title,kicker,actions,children,className='',id}:{title?:ReactNode,kicker?:ReactNode,actions?:ReactNode,children:ReactNode,className?:string,id?:string}){
  return <section className={`qx-panel ${className}`} aria-labelledby={id&&title?`${id}-title`:undefined}>
    {(title||actions)&&<header className="qx-panel-head">
      <div>{kicker&&<span className="qx-kicker">{kicker}</span>}{title&&<h2 id={id?`${id}-title`:undefined}>{title}</h2>}</div>
      {actions&&<div className="qx-panel-actions">{actions}</div>}
    </header>}
    {children}
  </section>;
}

export function Skeleton({rows=4,height=18}:{rows?:number,height?:number}){
  return <div className="qx-skeleton" role="status" aria-label="Chargement">{Array.from({length:rows},(_,i)=><span key={i} style={{height,width:`${92-(i*13)%35}%`}}/>)}</div>;
}
export function Empty({icon,title,text,action}:{icon?:ReactNode,title:string,text?:ReactNode,action?:ReactNode}){
  return <div className="qx-empty">{icon}<strong>{title}</strong>{text&&<p>{text}</p>}{action}</div>;
}
export function Failure({message,onRetry}:{message:string,onRetry:()=>void}){
  return <div className="qx-empty qx-failure" role="alert"><AlertTriangle size={18}/><strong>Impossible de charger ce bloc</strong><p>{message}</p><button className="qx-btn" onClick={onRetry}><RotateCcw size={14}/>Réessayer</button></div>;
}

/** Sens d’une variation : couleur + flèche (jamais la couleur seule). */
export const tone=(n:number)=>n>0?'up':n<0?'down':'flat';
export function Delta({value,children,className=''}:{value:number,children?:ReactNode,className?:string}){
  const t=tone(value);
  return <span className={`qx-delta ${t} ${className}`}><span aria-hidden="true">{t==='up'?'▲':t==='down'?'▼':'■'}</span>{children??fmtPct(value)}<span className="sr-only">{t==='up'?' (hausse)':t==='down'?' (baisse)':''}</span></span>;
}

/** Valeur qui clignote en vert ou en rouge quand elle change. */
export function Flash({value,children,className=''}:{value:number,children:ReactNode,className?:string}){
  const prev=useRef(value);
  const [flash,setFlash]=useState<{dir:string,n:number}>({dir:'',n:0});
  useEffect(()=>{
    if(value!==prev.current){setFlash(f=>({dir:value>prev.current?'up':'down',n:f.n+1}));prev.current=value}
  },[value]);
  return <span key={flash.n} className={`qx-flash ${flash.dir?`flash-${flash.dir}`:''} ${className}`}>{children}</span>;
}

/** Choix exclusif compact (périodes, filtres). */
export function Segmented<T extends string>({options,value,onChange,label,small}:{options:readonly (T|{id:T,label:ReactNode})[],value:T,onChange:(v:T)=>void,label:string,small?:boolean}){
  return <div className={`qx-seg ${small?'small':''}`} role="group" aria-label={label}>
    {options.map(o=>{const id=typeof o==='string'?o:o.id;return <button key={id} type="button" aria-pressed={id===value} className={id===value?'active':''} onClick={()=>onChange(id)}>{typeof o==='string'?o:o.label}</button>})}
  </div>;
}

export function Kpi({label,value,sub,className=''}:{label:string,value:ReactNode,sub?:ReactNode,className?:string}){
  return <div className={`qx-kpi ${className}`}><span>{label}</span><strong className="num">{value}</strong>{sub&&<small>{sub}</small>}</div>;
}

/** Re-rendu régulier (heures relatives, durées). */
export function useNow(ms=15_000){
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),ms);return()=>clearInterval(t)},[ms]);
  return now;
}
