import {useMemo, useState} from 'react';
import {ArrowDown, ArrowUp, Download} from 'lucide-react';
import {fmtDateTime, request} from './api';
import {Badge, Card, LoadError, Loading, PageHeader, Stat, StatGrid, useLoad} from './ui';

/**
 * Pupitre trading (/rejoindre/trading) : tentatives au test de recrutement déterministe (20 QCM).
 * Données de /api/admin/trading, réservées à l’administrateur par le serveur.
 */
type Theme='marches'|'probas'|'options'|'risque'|'decision';
type Attempt={
  id:string,email:string,startedAt:number,submittedAt:number|null,globalPct:number|null,themePct:Record<Theme,number>|null,
  elite:number|null,admitted:boolean|null,grade:'A'|'B'|null,expired:boolean,status:string,
  candidacy:{firstName:string,lastName:string,email:string,link:string,note:string,sentAt:string}|null,
};
type Data={total:number,themes:{id:Theme,label:string}[],classes:{A:string,B:string},attempts:Attempt[]};

const BASE='/api/admin/trading';
type SortKey='date'|'score'|'email';

export function TradingAdminPage(){
  const {data,error,loading,reload}=useLoad(()=>request<Data>('GET',BASE),[]);
  const [sort,setSort]=useState<{key:SortKey,desc:boolean}>({key:'date',desc:true});

  const rows=useMemo(()=>{
    const value=(a:Attempt):number|string=>sort.key==='email'?a.email:sort.key==='score'?a.globalPct??-1:a.startedAt;
    return [...(data?.attempts??[])].sort((a,b)=>{const x=value(a),y=value(b);const r=x<y?-1:x>y?1:0;return sort.desc?-r:r});
  },[data,sort]);

  const Th=({k,label,num}:{k:SortKey,label:string,num?:boolean})=><th className={num?'num':undefined} aria-sort={sort.key===k?(sort.desc?'descending':'ascending'):undefined}>
    <button className="an-sort" onClick={()=>setSort(s=>({key:k,desc:s.key===k?!s.desc:k!=='email'}))}>{label}{sort.key===k&&(sort.desc?<ArrowDown size={12}/>:<ArrowUp size={12}/>)}</button>
  </th>;

  if(loading&&!data)return <Loading/>;
  if(error)return <LoadError error={error} onRetry={reload}/>;
  if(!data)return null;

  const submitted=data.attempts.filter(a=>a.submittedAt);
  const admitted=submitted.filter(a=>a.admitted);
  const classA=admitted.filter(a=>a.grade==='A').length;
  const candidacies=submitted.filter(a=>a.candidacy).length;

  return <>
    <PageHeader title="Pupitre trading" subtitle={<>Test de recrutement <a className="an-link" href="/rejoindre/trading" target="_blank" rel="noreferrer">/rejoindre/trading</a> : {data.total} questions, déterministe, aucun appel au modèle.</>}
      actions={<a className="secondary small an-export" href={`${BASE}/export`} download><Download size={14}/>Exporter en CSV</a>}/>
    <div className="an-stack">
      <StatGrid>
        <Stat label="Tentatives terminées" value={submitted.length} hint={`${data.attempts.length-submitted.length} en cours`}/>
        <Stat label="Admis" value={admitted.length} hint={`${classA} en ${data.classes.A}`} tone="good"/>
        <Stat label="Candidatures reçues" value={candidacies}/>
        <Stat label="Taux d’admission" value={submitted.length?`${Math.round(admitted.length/submitted.length*100)} %`:'—'}/>
      </StatGrid>

      <Card title="Tentatives">
        {rows.length?<div className="an-table-wrap"><table className="an-table">
          <thead><tr>
            <Th k="email" label="Email"/><Th k="date" label="Date"/><Th k="score" label="Score global" num/>
            {data.themes.map(t=><th key={t.id} className="num">{t.label}</th>)}
            <th className="num">Élite</th><th>Classe</th><th>Statut</th><th>Candidature</th>
          </tr></thead>
          <tbody>{rows.map(a=><tr key={a.id}>
            <td>{a.email}</td><td>{fmtDateTime(a.startedAt)}</td><td className="num">{a.globalPct===null?'—':`${a.globalPct} %`}</td>
            {data.themes.map(t=><td key={t.id} className="num">{a.themePct?`${a.themePct[t.id]} %`:'—'}</td>)}
            <td className="num">{a.elite===null?'—':`${a.elite} / 5`}</td>
            <td>{a.grade??'—'}</td>
            <td>{a.admitted===true?<Badge tone="good">{a.status}</Badge>:a.admitted===false?<Badge tone={a.expired?'warning':'neutral'}>{a.status}</Badge>:<Badge tone="accent">{a.status}</Badge>}</td>
            <td>{a.candidacy?<span title={`${a.candidacy.firstName} ${a.candidacy.lastName} · ${a.candidacy.email}`}>Oui</span>:'—'}</td>
          </tr>)}</tbody>
        </table></div>:<p className="an-muted">Aucune tentative pour l’instant.</p>}
      </Card>
    </div>
  </>;
}
