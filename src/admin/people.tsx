import {useEffect, useState} from 'react';
import {ArrowLeft, Ban, CheckCircle2, Search, UserX} from 'lucide-react';
import {adminApi, dayOf, fmtCompact, fmtDate, fmtDateTime, fmtDay, fmtDec, fmtEur, fmtGroupKey, fmtInt, fmtPct, fmtRelative, groupSeries, MODEL_LABEL, type InactiveRow, type JournalEvent, type Range, type UserRow, type UserStatus} from './api';
import {BarList, ColumnChart, Heatmap, LineChart} from './charts';
import {dayPoints, modelColor} from './insights';
import {RequestList} from './requests';
import {Badge, Card, Confirm, ExportButton, Granularity, LoadError, Loading, NA, NotCollected, PageHeader, RangeFilter, Since, Stat, StatGrid, useLoad} from './ui';

export const STATUS_LABEL:Record<UserStatus,string>={active:'Actif',suspended:'Banni',disabled:'Désactivé'};
export const StatusBadge=({status}:{status:UserStatus})=><Badge tone={status==='active'?'good':status==='suspended'?'warning':'critical'}>{STATUS_LABEL[status]}</Badge>;
const nameOf=(u:{firstName?:string,lastName?:string,name:string,email:string})=>u.name||u.email;

/** Confirmation avant de bannir, débannir, désactiver ou réactiver un compte (motif facultatif). */
function StatusConfirm({user,next,onDone,onClose}:{user:UserRow,next:UserStatus,onDone:()=>void,onClose:()=>void}){
  const [reason,setReason]=useState('');
  const unban=next==='active';
  const verb=unban?(user.status==='suspended'?'Débannir':'Réactiver'):next==='suspended'?'Bannir':'Désactiver';
  return <Confirm danger={!unban} title={`${verb} ce compte ?`}
    body={<>
      <p>{unban?`${nameOf(user)} pourra de nouveau se connecter et utiliser Alexandrie.`
        :`${nameOf(user)} sera déconnecté immédiatement et ne pourra plus se connecter ni envoyer de requêtes. ${next==='disabled'?'Un compte désactivé est considéré comme fermé.':'Le bannissement est réversible.'}`}</p>
      {!unban&&<label className="an-field">Motif (facultatif, visible des administrateurs)<input value={reason} maxLength={200} onChange={e=>setReason(e.target.value)} placeholder="Ex. : usage abusif signalé"/></label>}
    </>}
    confirm={verb}
    onConfirm={async()=>{await adminApi.updateUser(user.id,{status:next,reason:reason.trim()||undefined});onDone()}}
    onClose={onClose}/>;
}

/* ——— Utilisateurs : liste ——— */
export function Students({range,openUser}:{range:Range,openUser:(id:string)=>void}){
  const [q,setQ]=useState('');
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [sort,setSort]=useState('recent');
  useEffect(()=>{const t=setTimeout(()=>setSearch(q.trim()),250);return()=>clearTimeout(t)},[q]);
  const {data,error,loading,reload}=useLoad(()=>adminApi.users({q:search||undefined,status:status||undefined,sort}),[search,status,sort]);
  // Tous les comptes, admin compris : chaque inscription apparaît ici automatiquement.
  const students=data?.users??[];
  const [action,setAction]=useState<{user:UserRow,next:UserStatus}|null>(null);
  return <>
    <PageHeader title="Utilisateurs" subtitle="Les comptes inscrits, leur activité et leur consommation. Clique sur un compte pour voir sa fiche et l’historique de ses demandes."
      actions={<><ExportButton dataset="students" range={range} label="Exporter (pseudonymisé)"/><ExportButton dataset="students" range={range} label="avec e-mails" withEmail/></>}/>
    <div className="an-toolbar">
      <label className="an-search"><Search size={15}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Rechercher par prénom, nom ou e-mail" aria-label="Rechercher un utilisateur"/></label>
      <select value={status} onChange={e=>setStatus(e.target.value)} aria-label="Filtrer">
        <option value="">Tous les comptes</option>
        <option value="recently_active">Actifs (30 derniers jours)</option>
        <option value="inactive">Inactifs (30 jours et plus)</option>
        <option value="at_quota">Quota atteint aujourd’hui</option>
        <option value="active">Statut : actif</option>
        <option value="suspended">Statut : suspendu</option>
        <option value="disabled">Statut : désactivé</option>
      </select>
      <select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Trier">
        <option value="recent">Inscription la plus récente</option>
        <option value="oldest">Inscription la plus ancienne</option>
        <option value="active">Dernière activité</option>
        <option value="requests">Nombre de requêtes</option>
        <option value="cost">Coût généré</option>
        <option value="today">Requêtes aujourd’hui</option>
      </select>
    </div>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<Card className={loading?'is-refreshing':''}>
      {students.length?<div className="an-table-wrap"><table className="an-table is-clickable">
        <thead><tr><th>Prénom</th><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Inscription</th><th>Dernière activité</th><th className="num">Requêtes</th><th className="num">Aujourd’hui</th><th className="num">Restantes</th><th className="num">Jours actifs</th><th className="num">Coût</th><th>Statut</th><th><span className="an-sr">Action</span></th></tr></thead>
        <tbody>{students.map(u=><tr key={u.id} onClick={()=>openUser(u.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openUser(u.id)}>
          <td>{u.firstName||<span className="an-muted">—</span>}</td>
          <td>{u.lastName||<span className="an-muted">—</span>}</td>
          <td className="an-email">{u.email}</td>
          <td>{u.role==='admin'?<Badge tone="accent">Administrateur</Badge>:'Utilisateur'}</td>
          <td>{fmtDate(u.createdAt)}</td>
          <td title={u.lastActiveAt?fmtDateTime(u.lastActiveAt):undefined}>{fmtRelative(u.lastActiveAt)}</td>
          <td className="num">{fmtInt(u.totalRequests)}</td>
          <td className="num">{fmtInt(u.todayRequests)}</td>
          <td className="num">{u.remainingToday===null?'∞':fmtInt(u.remainingToday)}{u.customLimit!==null&&<small className="an-sub">limite {u.customLimit}</small>}</td>
          <td className="num">{fmtInt(u.activeDays)}</td>
          <td className="num">{fmtEur(u.costEur)}</td>
          <td><StatusBadge status={u.status}/></td>
          <td className="an-row-action">{u.role==='student'&&<button className={`secondary small ${u.status==='active'?'danger':''}`}
            onClick={e=>{e.stopPropagation();setAction({user:u,next:u.status==='active'?'suspended':'active'})}}
            onKeyDown={e=>e.stopPropagation()}>
            {u.status==='active'?<><Ban size={14}/>Bannir</>:<><CheckCircle2 size={14}/>{u.status==='suspended'?'Débannir':'Réactiver'}</>}
          </button>}</td>
        </tr>)}</tbody>
      </table></div>:<p className="an-empty">{search||status?'Aucun utilisateur ne correspond à ces critères.':'Aucun utilisateur inscrit pour l’instant.'}</p>}
      <p className="an-footnote">Prénom et nom : issus du nom saisi à l’inscription, quand il existe. Aucune information supplémentaire n’est demandée aux utilisateurs.</p>
    </Card>}
  </>;
}

const EVENT_LABEL:Record<string,string>={
  signup:'Inscription',login:'Connexion',login_failed:'Connexion échouée',login_rate_limited:'Trop de tentatives de connexion',admin_denied:'Accès admin refusé',
  ai_success:'Requête IA réussie',ai_error:'Requête IA échouée',quota_reached:'Quota atteint',request_blocked:'Requête bloquée',
  account_suspended:'Compte suspendu',account_reactivated:'Compte réactivé',account_disabled:'Compte désactivé',quota_changed:'Quota modifié',
  settings_changed:'Paramètre modifié',budget_alert:'Alerte budgétaire',export:'Export CSV',
};
export const eventLabel=(t:string)=>EVENT_LABEL[t]??t;

export function EventList({events,showUser=true}:{events:JournalEvent[],showUser?:boolean}){
  if(!events.length)return <p className="an-muted">Aucun événement enregistré.</p>;
  return <ul className="an-events">{events.map(e=><li key={e.id}>
    <span className={`an-dot is-${e.type}`}/>
    <div>
      <strong>{eventLabel(e.type)}</strong>
      {showUser&&e.user&&<span> · {e.user}</span>}
      {e.actor&&<span className="an-muted"> · par {e.actor}</span>}
      {(e.resource||e.before||e.after||e.detail)&&<small>
        {e.resource&&<>{e.resource}{(e.before||e.after)?' : ':''}</>}
        {(e.before||e.after)&&<><s>{e.before??'—'}</s> → <b>{e.after??'—'}</b></>}
        {e.detail&&<>{e.resource||e.before?' · ':''}{e.detail}</>}
      </small>}
    </div>
    <time dateTime={new Date(e.at).toISOString()}>{fmtDateTime(e.at)}</time>
  </li>)}</ul>;
}

/* ——— Utilisateurs : fiche ——— */
export function StudentDetail({id,back}:{id:string,back:()=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.user(id),[id]);
  const [confirm,setConfirm]=useState<UserStatus|null>(null);
  const [reason,setReason]=useState('');
  const [limit,setLimit]=useState('');
  const [limitMsg,setLimitMsg]=useState('');
  useEffect(()=>{if(data)setLimit(data.user.customLimit===null?'':String(data.user.customLimit))},[data]);
  const u=data?.user;
  const saveLimit=async(value:number|null)=>{
    setLimitMsg('');
    try{await adminApi.updateUser(id,{dailyLimit:value});setLimitMsg(value===null?'Limite par défaut rétablie.':'Limite enregistrée.');reload()}
    catch(e){setLimitMsg(e instanceof Error?e.message:'Enregistrement impossible.')}
  };
  return <>
    <button className="an-back" onClick={back}><ArrowLeft size={15}/>Tous les utilisateurs</button>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&u&&<div className="an-stack">
      <header className="an-profile">
        <div className="an-avatar" aria-hidden="true">{(u.firstName||u.email)[0]?.toUpperCase()}</div>
        <div>
          <h1>{nameOf(u)}</h1>
          <p>{u.email} · inscrit le {fmtDate(u.createdAt)} · dernière activité : {fmtRelative(u.lastActiveAt).toLowerCase()}</p>
          <div className="an-profile-badges"><StatusBadge status={u.status}/>{u.role==='admin'&&<Badge tone="accent">Administrateur</Badge>}</div>
          {u.status!=='active'&&u.suspendedAt&&<p className="an-muted">Suspendu le {fmtDateTime(u.suspendedAt)}{u.suspensionReason?` · motif : ${u.suspensionReason}`:' · aucun motif enregistré'}</p>}
        </div>
        {u.role==='student'&&<div className="an-profile-actions">
          {u.status==='active'
            ?<><button className="secondary small" onClick={()=>setConfirm('suspended')}><Ban size={14}/>Suspendre</button><button className="secondary small danger" onClick={()=>setConfirm('disabled')}><UserX size={14}/>Désactiver</button></>
            :<button className="primary small" onClick={()=>setConfirm('active')}><CheckCircle2 size={14}/>Réactiver</button>}
        </div>}
      </header>

      <h3 className="an-section-title">Activité</h3>
      <StatGrid>
        <Stat label="Requêtes au total" value={fmtInt(u.totalRequests)}/>
        <Stat label="Aujourd’hui" value={fmtInt(u.todayRequests)} hint={u.remainingToday===null?'illimité':`${fmtInt(u.remainingToday)} restante${u.remainingToday>1?'s':''} sur ${u.dailyLimit}`}/>
        <Stat label="Cette semaine" value={fmtInt(data.activity.week)} hint={`${fmtInt(data.activity.month)} sur 30 jours`}/>
        <Stat label="Jours actifs" value={fmtInt(data.activity.activeDays)} hint={`${fmtDec(data.activity.activeDaysPerWeek)} par semaine en moyenne`}/>
        <Stat label="Connexions enregistrées" value={fmtInt(data.activity.logins)} hint={<Since label="Connexions" day={data.activity.loginsSince}/>}/>
        <Stat label="Dernière requête IA" value={data.activity.lastRequestAt?fmtRelative(data.activity.lastRequestAt):<NA/>} hint={`${fmtDec(data.activity.requestsPerActiveDay)} requêtes par jour actif`}/>
      </StatGrid>

      <h3 className="an-section-title">Consommation IA</h3>
      <StatGrid>
        {data.consumption.byModel.map(m=><Stat key={m.model} label={`Requêtes ${MODEL_LABEL[m.model]}`} value={fmtInt(m.requests)} hint={fmtEur(m.costEur)}/>)}
        <Stat label="Tokens consommés" value={fmtCompact(data.consumption.tokens.input+data.consumption.tokens.output+data.consumption.tokens.cache)} hint={`${fmtCompact(data.consumption.tokens.input)} entrée · ${fmtCompact(data.consumption.tokens.output)} sortie · ${fmtCompact(data.consumption.tokens.cache)} cache`}/>
        <Stat label="Coût total estimé" value={fmtEur(data.consumption.costEur)} hint={`${fmtEur(data.consumption.avgCostEur)} par requête`}/>
      </StatGrid>
      {data.consumption.detailedRequests<u.totalRequests&&<NotCollected>Le détail par modèle couvre {fmtInt(data.consumption.detailedRequests)} requête{data.consumption.detailedRequests>1?'s':''} sur {fmtInt(u.totalRequests)} : les plus anciennes ont été faites avant la collecte détaillée.</NotCollected>}

      <div className="an-grid-2">
        <Card title="Évolution de l’activité" subtitle="Requêtes par jour, 90 derniers jours">
          <ColumnChart points={dayPoints(data.series,d=>({requests:d.requests}))} series={[{key:'requests',label:'Requêtes',color:'var(--viz-single)'}]} format={fmtInt} empty="Aucune requête sur les 90 derniers jours."/>
        </Card>
        <Card title="Quota quotidien" subtitle={`Par défaut : ${u.customLimit===null?u.dailyLimit??'illimité':'limite globale'} requêtes par jour`}>
          <form className="an-inline-form" onSubmit={e=>{e.preventDefault();const n=Number(limit);if(limit.trim()===''){saveLimit(null);return}if(Number.isInteger(n)&&n>=0&&n<=1000)saveLimit(n);else setLimitMsg('Indique un nombre entier entre 0 et 1 000.')}}>
            <label>Limite individuelle<input type="number" min={0} max={1000} step={1} value={limit} onChange={e=>setLimit(e.target.value)} placeholder="Limite globale"/></label>
            <button className="primary small">Enregistrer</button>
            {u.customLimit!==null&&<button type="button" className="secondary small" onClick={()=>saveLimit(null)}>Revenir à la limite globale</button>}
          </form>
          {limitMsg&&<p className="an-muted" role="status">{limitMsg}</p>}
          <h4>Requêtes par modèle</h4>
          <BarList items={data.consumption.byModel.map(m=>({key:m.model,label:MODEL_LABEL[m.model],value:m.requests,color:modelColor(m.model)}))} format={fmtInt}/>
        </Card>
      </div>
      <Card title="Historique du compte" subtitle="Connexions, requêtes et actions administratives. Aucun contenu de conversation.">
        <EventList events={data.events} showUser={false}/>
      </Card>
    </div>}
    {confirm&&u&&<Confirm danger={confirm!=='active'}
      title={confirm==='active'?'Réactiver ce compte ?':confirm==='suspended'?'Suspendre ce compte ?':'Désactiver ce compte ?'}
      body={<>
        <p>{confirm==='active'?`${nameOf(u)} pourra de nouveau se connecter et utiliser Alexandrie.`
          :`${nameOf(u)} sera déconnecté immédiatement et ne pourra plus se connecter ni envoyer de requêtes. ${confirm==='disabled'?'Un compte désactivé est considéré comme fermé.':'La suspension est réversible.'}`}</p>
        {confirm!=='active'&&<label className="an-field">Motif administratif (facultatif, visible des administrateurs)<input value={reason} maxLength={200} onChange={e=>setReason(e.target.value)} placeholder="Ex. : usage abusif signalé"/></label>}
      </>}
      confirm={confirm==='active'?'Réactiver':confirm==='suspended'?'Suspendre':'Désactiver'}
      onConfirm={async()=>{await adminApi.updateUser(id,{status:confirm,reason:reason||undefined});setReason('');reload()}}
      onClose={()=>setConfirm(null)}/>}
  </>;
}

function InactiveTable({rows,openUser}:{rows:InactiveRow[],openUser:(id:string)=>void}){
  if(!rows.length)return <p className="an-empty">Aucun utilisateur dans ce cas.</p>;
  return <div className="an-table-wrap"><table className="an-table is-clickable">
    <thead><tr><th>Utilisateur</th><th>Inscription</th><th>Dernière activité</th><th>Statut</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id} onClick={()=>openUser(r.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openUser(r.id)}>
      <td><strong>{r.name||r.email}</strong>{r.name&&<small className="an-sub">{r.email}</small>}</td>
      <td>{fmtDate(r.createdAt)}</td><td>{r.lastActiveAt?fmtDate(r.lastActiveAt):'Jamais'}</td><td><StatusBadge status={r.status}/></td>
    </tr>)}</tbody>
  </table></div>;
}

/* ——— Activité ——— */
export function ActivityPage({range,setRange,openUser}:{range:Range,setRange:(r:Range)=>void,openUser:(id:string)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.activity(range),[range.from,range.to]);
  const [inactive,setInactive]=useState<'d7'|'d14'|'d30'>('d7');
  return <>
    <PageHeader title="Activité" subtitle="Connexions, fréquence d’utilisation, heures de fréquentation et fidélisation."
      actions={<><RangeFilter range={range} onChange={setRange}/><ExportButton dataset="requests" range={range}/></>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <h3 className="an-section-title">Connexions <Since label="Connexions volontaires" day={data.sources.journal}/></h3>
      <StatGrid>
        <Stat label="Connexions enregistrées" value={fmtInt(data.logins.total)} hint={`${fmtInt(data.logins.period)} sur la période`}/>
        <Stat label="Connexions par jour" value={fmtDec(data.logins.perDay)} hint="moyenne sur la période"/>
        <Stat label="Utilisateurs connectés" value={fmtInt(data.logins.uniqueUsers)} hint="distincts sur la période"/>
        <Stat label="Dernière connexion" value={data.logins.lastAt?fmtRelative(data.logins.lastAt):<NA/>}/>
      </StatGrid>
      <p className="an-footnote">Une connexion = une saisie volontaire de l’e-mail et du mot de passe. La réouverture automatique d’une session déjà ouverte n’est pas comptée ; l’inscription non plus (elle connecte l’utilisateur d’office).</p>
      <h3 className="an-section-title">Fréquence d’utilisation</h3>
      <StatGrid>
        <Stat label="Utilisateurs actifs" value={fmtInt(data.frequency.activeStudents)} hint="au moins une requête ou une connexion sur la période"/>
        <Stat label="Jours actifs par utilisateur" value={fmtDec(data.frequency.activeDaysPerStudent)} hint="parmi les utilisateurs actifs"/>
        <Stat label="Jours actifs par semaine" value={fmtDec(data.frequency.activeDaysPerWeek)} hint="moyenne par utilisateur actif"/>
        <Stat label="Requêtes par jour actif" value={fmtDec(data.frequency.requestsPerActiveDay)}/>
      </StatGrid>
      <div className="an-grid-2">
        <Card title="Évolution hebdomadaire" subtitle="Utilisateurs actifs et requêtes, par semaine">
          <LineChart points={data.weekly.map(w=>({label:fmtGroupKey(w.week,'week'),values:{active:w.active,requests:w.requests}}))} series={[{key:'requests',label:'Requêtes',color:'var(--viz-1)'},{key:'active',label:'Utilisateurs actifs',color:'var(--viz-2)'}]} format={fmtCompact} empty="Aucune activité sur la période."/>
        </Card>
        <Card title="Connexions par jour">
          <ColumnChart points={dayPoints(data.series,d=>({logins:d.logins}))} series={[{key:'logins',label:'Connexions',color:'var(--viz-single)'}]} format={fmtInt} empty="Aucune connexion enregistrée sur la période."/>
        </Card>
      </div>
      <Card title="Heures de fréquentation" subtitle="Requêtes IA par jour de la semaine et par heure (heure de Paris)">
        {data.heatmap?<Heatmap grid={data.heatmap} format={n=>`${fmtInt(n)} requête${n>1?'s':''}`}/>:<NotCollected>L’heure des requêtes n’est pas encore collectée pour cette période.</NotCollected>}
      </Card>
      <Card title="Fidélisation" subtitle="Par cohorte d’inscription (semaine)">
        <StatGrid>
          <Stat label="Retour à 7 jours" value={data.retention.d7?fmtPct(data.retention.d7.rate):<NA/>} hint={data.retention.d7?`${fmtInt(data.retention.d7.eligible)} utilisateurs pris en compte`:'Aucune cohorte de 7 jours ou plus'}/>
          <Stat label="Retour à 30 jours" value={data.retention.d30?fmtPct(data.retention.d30.rate):<NA/>} hint={data.retention.d30?`${fmtInt(data.retention.d30.eligible)} utilisateurs pris en compte`:'Aucune cohorte de 30 jours ou plus'}/>
          <Stat label="Utilisateurs réguliers" value={fmtInt(data.retention.regular)} hint="actifs au moins 3 semaines sur les 4 dernières"/>
        </StatGrid>
        {data.retention.cohorts.length?<div className="an-table-wrap"><table className="an-table">
          <thead><tr><th>Cohorte (semaine d’inscription)</th><th className="num">Inscrits</th><th className="num">Retour à 7 j</th><th className="num">Retour à 30 j</th></tr></thead>
          <tbody>{data.retention.cohorts.map(c=><tr key={c.week}><td>Semaine du {fmtDay(c.week,true)}</td><td className="num">{fmtInt(c.size)}</td>
            <td className="num">{c.d7===null?<span className="an-muted">trop récente</span>:fmtPct(c.d7)}</td><td className="num">{c.d30===null?<span className="an-muted">trop récente</span>:fmtPct(c.d30)}</td></tr>)}</tbody>
        </table></div>:<p className="an-empty">Aucune inscription pour l’instant.</p>}
        <p className="an-footnote">Méthode. Retour à 7 jours : part des utilisateurs actifs au moins une fois entre J+1 et J+7 après leur inscription. Retour à 30 jours : actifs au moins une fois entre J+8 et J+30. Seuls les utilisateurs inscrits depuis au moins 7 (ou 30) jours entrent dans le taux. « Actif » : au moins une requête IA ou une connexion.</p>
      </Card>
      <Card title="Utilisateurs inactifs" subtitle="Sans requête ni connexion depuis…" actions={<div className="an-segmented is-small" role="group" aria-label="Durée d’inactivité">
        {([['d7','7 jours'],['d14','14 jours'],['d30','30 jours']] as const).map(([k,l])=><button key={k} aria-pressed={inactive===k} onClick={()=>setInactive(k)}>{l} ({data.inactive[k].length})</button>)}
      </div>}>
        <InactiveTable rows={data.inactive[inactive]} openUser={openUser}/>
      </Card>
    </div>}
  </>;
}

/* ——— Inscriptions ——— */
export function SignupsPage({range,setRange,openUser}:{range:Range,setRange:(r:Range)=>void,openUser:(id:string)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.signups(range),[range.from,range.to]);
  const [by,setBy]=useState<'day'|'week'|'month'>('day');
  return <>
    <PageHeader title="Inscriptions" subtitle="Chronologie et évolution du nombre d’utilisateurs."
      actions={<><RangeFilter range={range} onChange={setRange}/><ExportButton dataset="signups" range={range}/></>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <StatGrid>
        <Stat label="Utilisateurs inscrits" value={fmtInt(data.total)}/>
        <Stat label="Inscriptions sur la période" value={fmtInt(data.period)}/>
        <Stat label="Par jour en moyenne" value={fmtDec(data.period/Math.max(1,data.series.length),2)}/>
      </StatGrid>
      <div className="an-grid-2">
        <Card title="Nouvelles inscriptions" actions={<Granularity value={by} onChange={setBy}/>}>
          <ColumnChart points={(by==='day'?dayPoints(data.series,d=>({signups:d.signups})):groupSeries(data.series,by,d=>({signups:d.signups})).map(g=>({label:fmtGroupKey(g.key,by),values:g.values})))}
            series={[{key:'signups',label:'Inscriptions',color:'var(--viz-single)'}]} format={fmtInt} empty="Aucune inscription sur la période."/>
        </Card>
        <Card title="Nombre total d’utilisateurs" subtitle="Cumul en fin de journée">
          <LineChart points={dayPoints(data.series,d=>({total:d.total}))} series={[{key:'total',label:'Utilisateurs',color:'var(--viz-single)'}]} format={fmtInt}/>
        </Card>
      </div>
      <Card title="Dernières inscriptions">
        {data.recent.length?<div className="an-table-wrap"><table className="an-table is-clickable">
          <thead><tr><th>Utilisateur</th><th>Inscription</th><th className="num">Requêtes</th><th>Statut</th></tr></thead>
          <tbody>{data.recent.map(r=><tr key={r.id} onClick={()=>openUser(r.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openUser(r.id)}>
            <td><strong>{r.name||r.email}</strong>{r.name&&<small className="an-sub">{r.email}</small>}</td>
            <td title={fmtDateTime(r.createdAt)}>{fmtDay(dayOf(r.createdAt),true)}</td>
            <td className="num">{fmtInt(r.totalRequests)}</td><td><StatusBadge status={r.status}/></td>
          </tr>)}</tbody>
        </table></div>:<p className="an-empty">Aucune inscription pour l’instant.</p>}
      </Card>
    </div>}
  </>;
}

export {fmtPct};
