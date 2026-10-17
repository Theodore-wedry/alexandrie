import {useMemo, useState} from 'react';
import {ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, ClipboardPaste, Download, Keyboard, LogOut, RotateCcw, Search, Timer, Trash2, Zap} from 'lucide-react';
import {fmtDate, fmtDateTime, request} from './api';
import {Badge, Card, Confirm, LoadError, Loading, Notice, PageHeader, Stat, StatGrid, useLoad} from './ui';

/**
 * Recrutement : candidats au test de connaissances en IA (/rejoindre).
 * Les données viennent de /api/admin/recrutement, protégé par la session administrateur côté serveur.
 */
type Status='in_progress'|'grading'|'admitted'|'rejected'|'manual_review';
type Suspicion='low'|'medium'|'high';
type Candidate={
  id:string,firstName:string,lastName:string,email:string,social:string,
  startedAt:number,finishedAt:number|null,totalTimeS:number|null,finalScore:number|null,
  status:Status,suspicion:Suspicion|null,contacted:boolean,notes:string,answered:number,emptyAnswers:number,
  /** Test rapide lancé par l’administrateur (3 questions), à supprimer après vérification. */
  quick?:boolean,
};
type Answer={
  index:number,question:string,level:string|null,answer:string,timeSpentS:number|null,late:boolean,
  pasteAttempts:number,tabSwitches:number,keystrokes:number,maxSingleInsert:number,
  score:number|null,correctPoints:string[],errors:string[],comment:string,
};
type List={threshold:number,total:number,candidates:Candidate[]};
type Detail={threshold:number,total:number,questionSeconds:number,candidate:Candidate,suspicion:{level:Suspicion,points:number,signals:string[]},answers:Answer[]};

const BASE='/api/admin/recrutement';
const api={
  list:()=>request<List>('GET',BASE),
  detail:(id:string)=>request<Detail>('GET',`${BASE}/${id}`),
  update:(id:string,patch:{contacted?:boolean,notes?:string})=>request<Detail>('PATCH',`${BASE}/${id}`,patch),
  regrade:(id:string)=>request<Detail>('POST',`${BASE}/${id}/regrade`),
  remove:(id:string)=>request<{ok:true}>('DELETE',`${BASE}/${id}`),
};

const STATUS:Record<Status,[string,'good'|'critical'|'warning'|'neutral']>={
  admitted:['ADMIS','good'],rejected:['REFUSÉ','critical'],manual_review:['À corriger','warning'],grading:['En correction','neutral'],in_progress:['En cours','neutral'],
};
const SUSPICION:Record<Suspicion,[string,'good'|'warning'|'critical']>={low:['Faible','good'],medium:['Moyen','warning'],high:['Élevé','critical']};
const StatusBadge=({s}:{s:Status})=><Badge tone={STATUS[s][1]}>{STATUS[s][0]}</Badge>;
const SuspicionBadge=({s}:{s:Suspicion|null})=>s?<Badge tone={SUSPICION[s][1]}>{SUSPICION[s][0]}</Badge>:<span className="an-muted">—</span>;
/** Lien cliquable si le candidat a donné une adresse, sinon le pseudo tel quel. */
const Social=({value}:{value:string})=>/^https?:\/\/\S+$/i.test(value)
  ?<a className="an-link" href={value} target="_blank" rel="noopener noreferrer nofollow" onClick={e=>e.stopPropagation()}>{value.replace(/^https?:\/\/(www\.)?/i,'').replace(/\/$/,'')}</a>
  :<>{value}</>;
const fmtScore=(n:number|null)=>n===null?'—':`${n.toLocaleString('fr-FR',{maximumFractionDigits:1})} %`;
const fmtDuration=(s:number|null)=>s===null?'—':`${Math.floor(s/60)} min ${String(s%60).padStart(2,'0')} s`;

type SortKey='score'|'name'|'date'|'time'|'empty';
const SUSPICION_RANK={low:0,medium:1,high:2};

export function RecruitmentPage({openCandidate}:{openCandidate:(id:string)=>void}){
  const {data,error,loading,reload}=useLoad(api.list,[]);
  const [q,setQ]=useState('');
  const [filter,setFilter]=useState<'all'|'admitted'|'rejected'|'suspicious'>('all');
  const [sort,setSort]=useState<{key:SortKey,desc:boolean}>({key:'score',desc:true});
  const rows=useMemo(()=>{
    const term=q.trim().toLowerCase();
    const value=(c:Candidate):number|string=>sort.key==='score'?c.finalScore??-1:sort.key==='name'?`${c.lastName} ${c.firstName}`.toLowerCase():sort.key==='date'?c.startedAt:sort.key==='time'?c.totalTimeS??-1:c.emptyAnswers;
    return (data?.candidates??[])
      .filter(c=>filter==='all'||(filter==='suspicious'?c.suspicion==='high':c.status===filter))
      .filter(c=>!term||`${c.firstName} ${c.lastName} ${c.email} ${c.social}`.toLowerCase().includes(term))
      .sort((a,b)=>{const x=value(a),y=value(b);const r=x<y?-1:x>y?1:0;return sort.desc?-r:r});
  },[data,q,filter,sort]);
  const count=(f:(c:Candidate)=>boolean)=>data?.candidates.filter(f).length??0;
  const Th=({k,label,num}:{k:SortKey,label:string,num?:boolean})=><th className={num?'num':undefined} aria-sort={sort.key===k?(sort.desc?'descending':'ascending'):undefined}>
    <button className="an-sort" onClick={()=>setSort(s=>({key:k,desc:s.key===k?!s.desc:k!=='name'}))}>{label}{sort.key===k&&(sort.desc?<ArrowDown size={12}/>:<ArrowUp size={12}/>)}</button>
  </th>;

  return <>
    <PageHeader title="Recrutement" subtitle={<>Candidats au test de connaissances en IA (page publique <a className="an-link" href="/rejoindre" target="_blank" rel="noreferrer">/rejoindre</a>). Seuil d’admission : {data?.threshold??80} %.</>}
      actions={<>
        {/* Temporaire : test rapide (3 questions simples) pour vérifier le parcours, à retirer ensuite. */}
        <a className="primary small" href="/rejoindre#test-rapide" target="_blank" rel="noreferrer"><Zap size={14}/>Lancer un test rapide</a>
        <a className="secondary small an-export" href={`${BASE}/export`} download><Download size={14}/>Exporter en CSV</a>
      </>}/>
    {data&&<StatGrid>
      <Stat label="Candidats" value={data.candidates.length} hint={`${count(c=>c.status==='in_progress')} test(s) en cours`}/>
      <Stat label="Admis" value={count(c=>c.status==='admitted')} tone="good"/>
      <Stat label="Refusés" value={count(c=>c.status==='rejected')}/>
      <Stat label="Suspicion élevée" value={count(c=>c.suspicion==='high')} tone={count(c=>c.suspicion==='high')?'warning':undefined}/>
    </StatGrid>}
    <div className="an-toolbar">
      <label className="an-search"><Search size={15}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Rechercher par nom, e-mail ou réseau social" aria-label="Rechercher un candidat"/></label>
      <div className="an-segmented" role="group" aria-label="Filtrer">
        {([['all','Tous'],['admitted','Admis'],['rejected','Refusés'],['suspicious','Suspicion élevée']] as const).map(([v,l])=><button key={v} aria-pressed={filter===v} onClick={()=>setFilter(v)}>{l}</button>)}
      </div>
    </div>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<Card className={loading?'is-refreshing':''}>
      {rows.length?<div className="an-table-wrap"><table className="an-table is-clickable">
        <thead><tr><Th k="name" label="Candidat"/><th>E-mail</th><th>Réseau social</th><Th k="date" label="Date"/><Th k="score" label="Score" num/><th>Statut</th><Th k="time" label="Temps total" num/><th>Suspicion</th><Th k="empty" label="Vides" num/></tr></thead>
        <tbody>{rows.map(c=><tr key={c.id} onClick={()=>openCandidate(c.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openCandidate(c.id)}>
          <td>{c.firstName} {c.lastName}{c.quick&&<> <Badge tone="accent">Test admin</Badge></>}{c.contacted&&<small className="an-sub">Contacté</small>}</td>
          <td className="an-email">{c.email}</td>
          <td className="an-social">{c.social?<Social value={c.social}/>:<span className="an-muted">—</span>}</td>
          <td>{fmtDate(c.startedAt)}</td>
          <td className="num"><strong>{fmtScore(c.finalScore)}</strong></td>
          <td><StatusBadge s={c.status}/></td>
          <td className="num">{fmtDuration(c.totalTimeS)}</td>
          <td><SuspicionBadge s={c.suspicion}/></td>
          <td className="num">{c.emptyAnswers}</td>
        </tr>)}</tbody>
      </table></div>:<p className="an-empty">{data.candidates.length?'Aucun candidat ne correspond à ce filtre.':'Aucun candidat pour l’instant. Partage le lien /rejoindre pour recevoir des candidatures.'}</p>}
    </Card>}
  </>;
}

export function CandidateDetail({id,back}:{id:string,back:()=>void}){
  const {data,error,loading,reload}=useLoad(()=>api.detail(id),[id]);
  const [override,setOverride]=useState<Detail|null>(null);
  const d=override??data;
  const [notes,setNotes]=useState<string|null>(null);
  const [msg,setMsg]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState<'regrade'|'delete'|null>(null);

  const run=async(fn:()=>Promise<Detail>,done:string)=>{
    setBusy(true);setMsg('');
    try{setOverride(await fn());setMsg(done)}catch(e){setMsg(e instanceof Error?e.message:'Action impossible.')}
    finally{setBusy(false)}
  };

  if(!d)return <>
    <button className="an-back" onClick={back}><ArrowLeft size={15}/>Tous les candidats</button>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&<Loading/>}
  </>;
  const c=d.candidate;
  const noteValue=notes??c.notes;
  return <>
    <button className="an-back" onClick={back}><ArrowLeft size={15}/>Tous les candidats</button>
    <div className="an-stack">
      <header className="an-profile">
        <div className="an-avatar" aria-hidden="true">{c.firstName[0]?.toUpperCase()}</div>
        <div>
          <h1>{c.firstName} {c.lastName}</h1>
          <p>{c.email}{c.social&&<> · <Social value={c.social}/></>} · test du {fmtDateTime(c.startedAt)}</p>
          <div className="an-profile-badges"><StatusBadge s={c.status}/>{c.suspicion&&<Badge tone={SUSPICION[c.suspicion][1]}>Suspicion {({low:'faible',medium:'moyenne',high:'élevée'} as const)[c.suspicion]}</Badge>}{c.contacted&&<Badge tone="accent">Contacté</Badge>}{c.quick&&<Badge tone="neutral">Test rapide admin</Badge>}</div>
        </div>
        <div className="an-profile-actions">
          <button className={c.contacted?'secondary small':'primary small'} disabled={busy} onClick={()=>run(()=>api.update(id,{contacted:!c.contacted}),c.contacted?'Marqué comme non contacté.':'Marqué comme contacté.')}><CheckCircle2 size={14}/>{c.contacted?'Contacté ✓':'Marquer comme contacté'}</button>
          <button className="secondary small" disabled={busy||c.status==='in_progress'} onClick={()=>setConfirm('regrade')}><RotateCcw size={14}/>Recalculer la note</button>
          <button className="secondary small danger" disabled={busy} onClick={()=>setConfirm('delete')}><Trash2 size={14}/>Supprimer</button>
        </div>
      </header>
      {msg&&<Notice>{msg}</Notice>}
      {busy&&<Loading/>}

      <StatGrid>
        <Stat label="Score final" value={fmtScore(c.finalScore)} hint={`Seuil : ${d.threshold} %`} tone={c.status==='admitted'?'good':c.status==='rejected'?'critical':undefined}/>
        <Stat label="Temps total" value={fmtDuration(c.totalTimeS)} hint={`${c.answered} / ${d.total} questions traitées`}/>
        <Stat label="Réponses vides" value={c.emptyAnswers}/>
        <Stat label="Indice de suspicion" value={<SuspicionBadge s={d.suspicion.level}/>} hint={`${d.suspicion.points} point${d.suspicion.points>1?'s':''}`} tone={d.suspicion.level==='high'?'critical':d.suspicion.level==='medium'?'warning':undefined}/>
      </StatGrid>

      <Card title="Signaux anti-triche" subtitle="Collage, sorties d’onglet, vitesse de frappe, blocs injectés, réponses longues sans frappe.">
        {d.suspicion.signals.length?<ul className="rc-signals">{d.suspicion.signals.map(s=><li key={s}>{s}</li>)}</ul>:<p className="an-muted">Aucun signal suspect.</p>}
      </Card>

      <Card title="Notes perso">
        <textarea className="rc-notes" value={noteValue} maxLength={5000} onChange={e=>setNotes(e.target.value)} placeholder="Impressions, disponibilités, suite à donner…"/>
        <div className="rc-notes-actions"><button className="primary small" disabled={busy||notes===null||notes===c.notes} onClick={()=>run(async()=>{const r=await api.update(id,{notes:noteValue});setNotes(null);return r},'Notes enregistrées.')}>Enregistrer les notes</button></div>
      </Card>

      <h3 className="an-section-title">Réponses</h3>
      {d.answers.map(a=><Card key={a.index} className="rc-answer"
        title={<><span className="rc-qnum">Q{a.index+1}</span>{a.question}</>}
        subtitle={a.level?a.level[0].toUpperCase()+a.level.slice(1):undefined}
        actions={<span className={`rc-score ${a.score===null?'':a.score>=80?'is-good':a.score<50?'is-bad':'is-mid'}`}>{a.score===null?'À corriger':`${a.score}/100`}</span>}>
        <blockquote className={`rc-text ${a.answer.trim()?'':'is-empty'}`}>{a.answer.trim()||'Réponse vide'}</blockquote>
        <div className="rc-metrics">
          <span title="Temps mesuré par le serveur"><Timer size={13}/>{a.timeSpentS===null?'—':`${a.timeSpentS} s / ${d.questionSeconds}`}{a.late&&' · hors délai'}</span>
          <span className={a.pasteAttempts?'is-alert':''}><ClipboardPaste size={13}/>{a.pasteAttempts} collage{a.pasteAttempts>1?'s':''}</span>
          <span className={a.tabSwitches?'is-alert':''}><LogOut size={13}/>{a.tabSwitches} sortie{a.tabSwitches>1?'s':''} d’onglet</span>
          <span><Keyboard size={13}/>{a.keystrokes} frappes · plus gros ajout {a.maxSingleInsert} car.</span>
        </div>
        {(a.correctPoints.length>0||a.errors.length>0)&&<div className="rc-grade">
          {a.correctPoints.length>0&&<div><h4>Points justes</h4><ul>{a.correctPoints.map(p=><li key={p}>{p}</li>)}</ul></div>}
          {a.errors.length>0&&<div><h4>Erreurs ou manques</h4><ul>{a.errors.map(p=><li key={p}>{p}</li>)}</ul></div>}
        </div>}
        {a.comment&&<p className="rc-comment">{a.comment}</p>}
      </Card>)}
    </div>
    {confirm==='regrade'&&<Confirm title="Recalculer la note ?" body={<p>Les {d.total} réponses sont de nouveau corrigées par l’IA. Le score et le statut seront remplacés.</p>} confirm="Recalculer"
      onConfirm={()=>run(()=>api.regrade(id),'Note recalculée.')} onClose={()=>setConfirm(null)}/>}
    {confirm==='delete'&&<Confirm danger title="Supprimer ce candidat ?" body={<p>{c.firstName} {c.lastName} et toutes ses réponses seront définitivement supprimés. Cette adresse pourra repasser le test.</p>} confirm="Supprimer"
      onConfirm={async()=>{await api.remove(id);back()}} onClose={()=>setConfirm(null)}/>}
  </>;
}
