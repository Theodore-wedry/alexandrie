import {useEffect, useState} from 'react';
import {Search} from 'lucide-react';
import {adminApi, fmtDateTime, fmtInt, type RequestLogItem} from './api';
import {Badge, Card, LoadError, Loading, PageHeader, useLoad} from './ui';

/* ——— Historique des demandes : texte envoyé par l’utilisateur et début de la réponse ——— */

const STATUS:Record<RequestLogItem['status'],[string,'good'|'critical'|'warning']>={success:['Réussie','good'],error:['Échouée','critical'],aborted:['Interrompue','warning']};

function RequestRow({r,showUser,openUser}:{r:RequestLogItem,showUser:boolean,openUser?:(id:string)=>void}){
  const [open,setOpen]=useState(false);
  const [label,tone]=STATUS[r.status];
  return <li className="an-request">
    <button className="an-request-head" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <span className="an-request-prompt">{r.prompt||'(demande vide)'}</span>
      <span className="an-request-meta">
        {showUser&&<span className="an-email">{r.name||r.email}</span>}
        <Badge tone={tone}>{label}</Badge>
        <time dateTime={new Date(r.at).toISOString()}>{fmtDateTime(r.at)}</time>
      </span>
    </button>
    {open&&<div className="an-request-body">
      <h4>Demande</h4>
      <p>{r.prompt||'—'}</p>
      <h4>Réponse{r.response.length>=4000?' (début)':''}</h4>
      <p>{r.response||'—'}</p>
      {showUser&&openUser&&<button className="secondary small" onClick={()=>openUser(r.userId)}>Voir la fiche de {r.name||r.email}</button>}
    </div>}
  </li>;
}

/** Liste paginée, de la plus récente à la plus ancienne. `user` : un seul utilisateur ; `q` : mot-clé. */
export function RequestList({user,q,openUser}:{user?:string,q?:string,openUser?:(id:string)=>void}){
  const [page,setPage]=useState(1);
  useEffect(()=>setPage(1),[user,q]);
  const {data,error,loading,reload}=useLoad(()=>adminApi.requests({user,q,page}),[user,q,page]);
  if(error)return <LoadError error={error} onRetry={reload}/>;
  if(!data)return <Loading/>;
  return <div className={loading?'is-refreshing':''}>
    {data.items.length
      ?<ul className="an-requests">{data.items.map(r=><RequestRow key={r.id} r={r} showUser={!user} openUser={openUser}/>)}</ul>
      :<p className="an-empty">{q?'Aucune demande ne contient ce mot-clé.':'Aucune demande enregistrée pour l’instant.'}</p>}
    <div className="an-pager">
      <span>{fmtInt(data.total)} demande{data.total>1?'s':''} · page {page} sur {Math.max(1,Math.ceil(data.total/data.pageSize))} · conservées {data.retentionDays} jours</span>
      <button className="secondary small" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Plus récentes</button>
      <button className="secondary small" disabled={page*data.pageSize>=data.total} onClick={()=>setPage(p=>p+1)}>Plus anciennes</button>
    </div>
  </div>;
}

function RetentionForm(){
  const {data,error,reload}=useLoad(()=>adminApi.requestRetention(),[]);
  const [days,setDays]=useState('');
  const [msg,setMsg]=useState('');
  useEffect(()=>{if(data)setDays(String(data.days))},[data]);
  if(error)return <LoadError error={error} onRetry={reload}/>;
  return <form className="an-inline-form" onSubmit={async e=>{
    e.preventDefault();setMsg('');
    const n=Number(days);
    if(!Number.isInteger(n)||n<1||n>3650){setMsg('Indique un nombre entier de jours entre 1 et 3 650.');return}
    try{await adminApi.saveRequestRetention(n);setMsg('Durée enregistrée. Les demandes plus anciennes sont supprimées.');reload()}
    catch(err){setMsg(err instanceof Error?err.message:'Enregistrement impossible.')}
  }}>
    <label>Conserver les demandes pendant (jours)<input type="number" min={1} max={3650} step={1} value={days} onChange={e=>setDays(e.target.value)}/></label>
    <button className="primary small">Enregistrer</button>
    {msg&&<p className="an-muted" role="status">{msg}</p>}
  </form>;
}

/** Vue globale : toutes les demandes récentes, recherche par mot-clé et filtre par utilisateur. */
export function RequestsPage({openUser}:{openUser:(id:string)=>void}){
  const [text,setText]=useState('');
  const [q,setQ]=useState('');
  const [user,setUser]=useState('');
  useEffect(()=>{const t=setTimeout(()=>setQ(text.trim()),300);return()=>clearTimeout(t)},[text]);
  const users=useLoad(()=>adminApi.users({sort:'recent'}),[]);
  return <>
    <PageHeader title="Requêtes" subtitle="Ce que demandent les utilisateurs : texte de la demande, début de la réponse et résultat. Visible uniquement par les administrateurs."/>
    <div className="an-toolbar">
      <label className="an-search"><Search size={15}/><input value={text} onChange={e=>setText(e.target.value)} placeholder="Rechercher un mot dans les demandes ou les réponses" aria-label="Rechercher dans les demandes"/></label>
      <select value={user} onChange={e=>setUser(e.target.value)} aria-label="Filtrer par utilisateur">
        <option value="">Tous les utilisateurs</option>
        {users.data?.users.map(u=><option key={u.id} value={u.id}>{u.name?`${u.name} · ${u.email}`:u.email}</option>)}
      </select>
    </div>
    <Card><RequestList user={user||undefined} q={q||undefined} openUser={openUser}/></Card>
    <Card title="Conservation" subtitle="Les demandes plus anciennes que cette durée sont supprimées automatiquement.">
      <RetentionForm/>
    </Card>
  </>;
}
