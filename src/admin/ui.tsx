import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {AlertTriangle, Download, Info, Loader2, RotateCcw} from 'lucide-react';
import {Modal} from '../components/Modal';
import {AdminError, adminApi, presetRange, today, type ExportDataset, type Range} from './api';

/** Chargement d’une ressource admin, rechargée quand ses dépendances changent. */
export function useLoad<T>(load:()=>Promise<T>,deps:unknown[]){
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState<AdminError|null>(null);
  const [loading,setLoading]=useState(true);
  const seq=useRef(0);
  const run=useCallback(()=>{
    const id=++seq.current;
    setLoading(true);
    load().then(d=>{if(id===seq.current){setData(d);setError(null)}})
      .catch(e=>{if(id===seq.current)setError(e instanceof AdminError?e:new AdminError(0,'Le serveur ne répond pas.'))})
      .finally(()=>{if(id===seq.current)setLoading(false)});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },deps);
  useEffect(run,[run]);
  return {data,error,loading,reload:run};
}

export function PageHeader({title,subtitle,actions}:{title:string,subtitle?:ReactNode,actions?:ReactNode}){
  return <header className="an-page-header">
    <div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>
    {actions&&<div className="an-page-actions">{actions}</div>}
  </header>;
}

/** Filtre de période : aujourd’hui, 7 jours, 30 jours ou dates choisies. */
export function RangeFilter({range,onChange}:{range:Range,onChange:(r:Range)=>void}){
  const presets:[Exclude<Range['preset'],'custom'>,string][]=[['today','Aujourd’hui'],['7d','7 jours'],['30d','30 jours'],['90d','90 jours']];
  const max=today();
  return <div className="an-range" role="group" aria-label="Période">
    <div className="an-segmented">
      {presets.map(([p,label])=><button key={p} aria-pressed={range.preset===p} onClick={()=>onChange(presetRange(p))}>{label}</button>)}
      <button aria-pressed={range.preset==='custom'} onClick={()=>onChange({...range,preset:'custom'})}>Personnalisée</button>
    </div>
    {range.preset==='custom'&&<div className="an-dates">
      <label><span className="sr-only">Du</span><input type="date" value={range.from} max={range.to} onChange={e=>e.target.value&&onChange({...range,from:e.target.value})}/></label>
      <span aria-hidden="true">→</span>
      <label><span className="sr-only">Au</span><input type="date" value={range.to} min={range.from} max={max} onChange={e=>e.target.value&&onChange({...range,to:e.target.value})}/></label>
    </div>}
  </div>;
}

export function Card({title,subtitle,actions,children,className=''}:{title?:ReactNode,subtitle?:ReactNode,actions?:ReactNode,children:ReactNode,className?:string}){
  return <section className={`an-card ${className}`}>
    {(title||actions)&&<div className="an-card-head"><div>{title&&<h2>{title}</h2>}{subtitle&&<p>{subtitle}</p>}</div>{actions}</div>}
    {children}
  </section>;
}

/** Carte statistique : libellé, valeur, précision facultative. */
export function Stat({label,value,hint,tone}:{label:string,value:ReactNode,hint?:ReactNode,tone?:'good'|'warning'|'critical'}){
  return <div className={`an-stat ${tone?`is-${tone}`:''}`}>
    <span className="an-stat-label">{label}</span>
    <strong className="an-stat-value">{value}</strong>
    {hint&&<span className="an-stat-hint">{hint}</span>}
  </div>;
}

export function StatGrid({children}:{children:ReactNode}){return <div className="an-stats">{children}</div>}

export function Notice({tone='info',children}:{tone?:'info'|'warning'|'critical',children:ReactNode}){
  return <div className={`an-notice is-${tone}`} role={tone==='info'?'note':'alert'}>{tone==='info'?<Info size={16}/>:<AlertTriangle size={16}/>}<div>{children}</div></div>;
}

export function Loading(){return <div className="an-loading" role="status"><Loader2 size={18} className="spinning"/>Chargement…</div>}

export function LoadError({error,onRetry}:{error:AdminError,onRetry:()=>void}){
  const missing=error.status===404;
  return <Notice tone="critical">
    <strong>{error.status===403?'Accès refusé.':missing?'Cette donnée n’est pas encore disponible sur le serveur.':'Chargement impossible.'}</strong> {error.message}
    {!missing&&<button className="an-link" onClick={onRetry}><RotateCcw size={13}/>Réessayer</button>}
  </Notice>;
}

/** Donnée pas encore collectée : on le dit clairement plutôt que d’afficher zéro. */
export function NotCollected({children}:{children:ReactNode}){return <div className="an-not-collected"><Info size={15}/>{children}</div>}

export function Badge({tone='neutral',children}:{tone?:'neutral'|'good'|'warning'|'critical'|'accent',children:ReactNode}){
  return <span className={`an-badge is-${tone}`}>{children}</span>;
}

/** Confirmation obligatoire avant toute action sensible. */
export function Confirm({title,body,confirm,danger,onConfirm,onClose}:{title:string,body:ReactNode,confirm:string,danger?:boolean,onConfirm:()=>Promise<void>|void,onClose:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <Modal label={title} onClose={()=>!busy&&onClose()} className="an-modal">
    <h2>{title}</h2>
    <div className="an-modal-body">{body}</div>
    {error&&<p className="an-error">{error}</p>}
    <div className="modal-actions">
      <button className="secondary" disabled={busy} onClick={onClose}>Annuler</button>
      <button className={danger?'primary danger':'primary'} disabled={busy} onClick={async()=>{
        setBusy(true);setError('');
        try{await onConfirm();onClose()}catch(e){setError(e instanceof Error?e.message:'Action impossible.');setBusy(false)}
      }}>{busy?'Patiente…':confirm}</button>
    </div>
  </Modal>;
}

/** Export CSV de la période affichée. Le serveur vérifie le rôle et journalise chaque export. */
export function ExportButton({dataset,range,label='Exporter en CSV',withEmail=false}:{dataset:ExportDataset,range:Range,label?:string,withEmail?:boolean}){
  return <a className="secondary small an-export" href={adminApi.exportUrl(dataset,range,withEmail)} download><Download size={14}/>{label}</a>;
}

/** Bascule jour / semaine / mois pour les historiques. */
export function Granularity({value,onChange}:{value:'day'|'week'|'month',onChange:(v:'day'|'week'|'month')=>void}){
  return <div className="an-segmented is-small" role="group" aria-label="Regroupement">
    {([['day','Jour'],['week','Semaine'],['month','Mois']] as const).map(([v,l])=><button key={v} aria-pressed={value===v} onClick={()=>onChange(v)}>{l}</button>)}
  </div>;
}

/** Valeur indisponible : jamais de zéro inventé. */
export const NA=()=><span className="an-na">Données non disponibles</span>;

/** Rappelle d’où vient une statistique et depuis quand elle est collectée. */
export function Since({label,day}:{label:string,day:string|null}){
  return <span className="an-since">{label} : {day?`collecté depuis le ${new Date(day+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})}`:'pas encore collecté'}</span>;
}
