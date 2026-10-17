import {useState} from 'react';
import {AlertTriangle} from 'lucide-react';
import {adminApi, fmtCompact, fmtDay, fmtDec, fmtEur, fmtGroupKey, fmtInt, fmtPct, groupSeries, MODEL_KEYS, MODEL_LABEL, type BudgetAlert, type DaySeries, type Forecast, type ModelKey, type Range, type Rate} from './api';
import {BarList, ColumnChart, LineChart, Meter, type Point, type Series} from './charts';
import {Card, ExportButton, Granularity, LoadError, Loading, NA, Notice, NotCollected, PageHeader, RangeFilter, Since, Stat, StatGrid, useLoad} from './ui';

export const MODEL_SERIES:Series[]=MODEL_KEYS.map((m,i)=>({key:m,label:MODEL_LABEL[m],color:`var(--viz-${i+1})`}));
export const modelColor=(m:ModelKey)=>`var(--viz-${MODEL_KEYS.indexOf(m)+1})`;

export const dayPoints=<T extends {day:string}>(rows:T[],pick:(d:T)=>Record<string,number>):Point[]=>rows.map(d=>({label:fmtDay(d.day),title:fmtDay(d.day,true),values:pick(d)}));
export const hourPoints=(hourly:number[]):Point[]=>hourly.map((n,h)=>({label:`${h} h`,title:`${h} h – ${h+1} h`,values:{requests:n}}));
export const groupPoints=<T extends {day:string}>(rows:T[],by:'day'|'week'|'month',pick:(d:T)=>Record<string,number>):Point[]=>
  by==='day'?dayPoints(rows,pick):groupSeries(rows,by,pick).map(g=>({label:fmtGroupKey(g.key,by),values:g.values}));

export const ESTIMATE_NOTE='Estimation calculée par Alexandrie à partir des tokens réellement consommés et des tarifs publics d’Anthropic. Ce n’est pas le solde officiel de ton compte Anthropic : vérifie-le dans la console Anthropic.';
const rate=(r:Rate)=>r?fmtPct(r.rate):<NA/>;

export function BudgetAlerts({alerts,usedPct}:{alerts:BudgetAlert[],usedPct?:number}){
  const reached=alerts.filter(a=>a.reached).sort((a,b)=>b.threshold-a.threshold)[0];
  if(!reached)return null;
  const over=(usedPct??0)>=1;
  return <Notice tone={reached.threshold>=80?'critical':'warning'}>
    <strong>{over?`Budget initial dépassé : ${fmtPct(usedPct??1)} consommé.`:`Alerte budget : ${reached.threshold} % du budget consommé${reached.reachedAt?` (depuis le ${fmtDay(reached.reachedAt)})`:''}.`}</strong>
    {over?' Vérifie ton solde dans la console Anthropic et ajuste le budget initial ou le plafond serveur.'
      :reached.threshold>=95?' Le budget est presque épuisé : les requêtes seront bloquées une fois le plafond serveur atteint.':' Surveille la consommation ou ajuste les réglages des modèles.'}
  </Notice>;
}

/** Prévision d’épuisement : affichée seulement si les données récentes suffisent. */
export function ForecastView({forecast,compact}:{forecast:Forecast,compact?:boolean}){
  if(forecast.remainingEur<=0)return compact
    ?<Stat label="Épuisement prévu" value="Budget épuisé" tone="critical" hint="Le budget initial est entièrement consommé"/>
    :<p className="an-muted">Le budget initial est déjà entièrement consommé : aucune prévision à faire. Augmente le budget initial dans les paramètres après avoir rechargé ton crédit.</p>;
  const best=forecast.last7.daysLeft!==null?forecast.last7:forecast.last30.daysLeft!==null?forecast.last30:null;
  if(compact)return <Stat label="Épuisement prévu" value={best?.date?fmtDay(best.date):<NA/>}
    hint={best?.daysLeft!==null&&best?`dans ${fmtInt(best.daysLeft)} j · prévision sur ${best.window} j`:'Pas assez de jours de dépenses pour prévoir'}/>;
  return <div className="an-forecast">
    {[forecast.last7,forecast.last30].map(f=><div key={f.window}>
      <span className="an-stat-label">D’après les {f.window} derniers jours</span>
      <strong>{f.date?fmtDay(f.date,true):<NA/>}</strong>
      <span className="an-stat-hint">{f.daysLeft!==null?`${fmtInt(f.daysLeft)} jours restants · ${fmtEur(f.avgPerDayEur)} par jour en moyenne${f.reliable?'':' · prévision encore fragile'}`:'Il faut au moins 3 jours avec des dépenses pour une prévision.'}</span>
    </div>)}
    <p className="an-footnote">Prévision : budget restant estimé ÷ dépense quotidienne moyenne. Elle change dès que l’usage change.</p>
  </div>;
}

/* ——— Vue d’ensemble ——— */
export function Dashboard({range,setRange}:{range:Range,setRange:(r:Range)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.overview(range),[range.from,range.to]);
  const hourly=range.from===range.to;
  return <>
    <PageHeader title="Vue d’ensemble" subtitle="L’essentiel de l’activité d’Alexandrie, à partir des données réelles du serveur."
      actions={<><RangeFilter range={range} onChange={setRange}/><ExportButton dataset="overview" range={range}/></>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <BudgetAlerts alerts={data.alerts} usedPct={data.cost.usedPct}/>
      {!data.collectedSince&&<NotCollected>Aucune statistique n’a encore été collectée : les chiffres apparaîtront dès la première inscription et la première requête.</NotCollected>}
      <h3 className="an-section-title">Utilisateurs</h3>
      <StatGrid>
        <Stat label="Utilisateurs inscrits" value={fmtInt(data.users.total)}/>
        <Stat label="Nouvelles inscriptions" value={fmtInt(data.users.newToday)} hint={`aujourd’hui · ${fmtInt(data.users.new7)} sur 7 j · ${fmtInt(data.users.new30)} sur 30 j`}/>
        <Stat label="Actifs aujourd’hui" value={fmtInt(data.users.activeToday)} hint={`${fmtInt(data.users.active7)} sur 7 j · ${fmtInt(data.users.active30)} sur 30 j`}/>
        <Stat label="Comptes inactifs" value={fmtInt(data.users.inactive30)} hint="Aucune activité depuis 30 jours"/>
        <Stat label="Taux de retour à 7 jours" value={rate(data.users.retention7)} hint={data.users.retention7?`sur ${fmtInt(data.users.retention7.eligible)} utilisateurs inscrits depuis 7 j ou plus`:'Aucune cohorte assez ancienne'}/>
        <Stat label="Taux de retour à 30 jours" value={rate(data.users.retention30)} hint={data.users.retention30?`sur ${fmtInt(data.users.retention30.eligible)} utilisateurs`:'Aucune cohorte assez ancienne'}/>
      </StatGrid>
      <h3 className="an-section-title">Intelligence artificielle</h3>
      <StatGrid>
        <Stat label="Requêtes au total" value={fmtInt(data.requests.total)}/>
        <Stat label="Aujourd’hui" value={fmtInt(data.requests.today)} hint={`${fmtInt(data.requests.last7)} sur 7 j · ${fmtInt(data.requests.last30)} sur 30 j`}/>
        <Stat label="Requêtes par utilisateur" value={fmtDec(data.requests.avgPerUser)} hint="Moyenne depuis le lancement"/>
        <Stat label="Quota atteint aujourd’hui" value={fmtInt(data.users.atQuotaToday)} hint="utilisateurs"/>
        <Stat label="Requêtes échouées" value={fmtInt(data.requests.failed)} tone={data.requests.failed?'warning':undefined} hint={<Since label="Échecs" day={data.sources.journal}/>}/>
        <Stat label="Requêtes bloquées" value={fmtInt(data.requests.blocked)} hint="Quota, budget ou compte suspendu"/>
      </StatGrid>
      <h3 className="an-section-title">Finances <span className="an-estimate">estimation</span></h3>
      <StatGrid>
        <Stat label="Dépenses estimées" value={fmtEur(data.cost.totalEur)} hint={`${fmtEur(data.cost.todayEur)} aujourd’hui · ${fmtEur(data.cost.last7Eur)} sur 7 j · ${fmtEur(data.cost.last30Eur)} sur 30 j`}/>
        <Stat label="Budget restant estimé" value={fmtEur(data.cost.remainingEur)} tone={data.cost.usedPct>=.95?'critical':data.cost.usedPct>=.8?'warning':'good'} hint={<>sur {fmtEur(data.cost.budgetEur)} · {fmtPct(data.cost.usedPct)} consommé</>}/>
        <Stat label="Coût moyen par requête" value={fmtEur(data.cost.avgPerRequestEur)} hint={`${fmtEur(data.cost.avgPerStudentEur)} par utilisateur`}/>
        <ForecastView forecast={data.forecast} compact/>
        <div className="an-stat an-stat-meter"><span className="an-stat-label">Consommation du budget</span><Meter value={data.cost.usedPct}/><span className="an-stat-hint">Alertes à 50, 80 et 95 % · plafond serveur {fmtEur(data.cost.capEur)}</span></div>
      </StatGrid>
      <div className="an-grid-2">
        <Card title="Requêtes" subtitle={hourly?'Par heure, sur la journée':'Par jour, sur la période'}>
          {hourly?(data.hourly?<ColumnChart points={hourPoints(data.hourly)} series={[{key:'requests',label:'Requêtes',color:'var(--viz-single)'}]} format={fmtCompact} empty="Aucune requête sur cette journée."/>:<NotCollected>La répartition par heure n’est pas encore collectée pour cette journée.</NotCollected>)
            :<LineChart points={dayPoints(data.series,d=>({requests:d.requests,failed:d.failed}))} series={[{key:'requests',label:'Requêtes',color:'var(--viz-single)'},{key:'failed',label:'Échouées',color:'var(--viz-critical)'}]} format={fmtCompact} empty="Aucune requête sur la période."/>}
        </Card>
        <Card title="Utilisateurs" subtitle="Inscriptions et utilisateurs actifs par jour">
          <LineChart points={dayPoints(data.series,d=>({active:d.active,signups:d.signups}))} series={[{key:'active',label:'Actifs',color:'var(--viz-1)'},{key:'signups',label:'Inscriptions',color:'var(--viz-2)'}]} format={fmtCompact} empty="Aucune activité sur la période."/>
        </Card>
        <Card title="Répartition des modèles" subtitle="Requêtes sur la période">
          <BarList items={MODEL_KEYS.map(m=>({key:m,label:MODEL_LABEL[m],value:data.requests.periodModels[m]??0,color:modelColor(m)}))} format={fmtInt}/>
        </Card>
        <Card title="Dépenses" subtitle="Coût estimé par jour">
          <ColumnChart points={dayPoints(data.series,d=>({cost:d.costEur}))} series={[{key:'cost',label:'Coût',color:'var(--viz-single)'}]} format={n=>fmtEur(n)} empty="Aucune dépense sur la période."/>
        </Card>
      </div>
      <p className="an-footnote">{ESTIMATE_NOTE}</p>
    </div>}
  </>;
}

/* ——— Intelligence artificielle ——— */
export function AiUsage({range,setRange}:{range:Range,setRange:(r:Range)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.ai(range),[range.from,range.to]);
  return <>
    <PageHeader title="Intelligence artificielle" subtitle="Requêtes, tokens, temps de réponse et coûts, modèle par modèle."
      actions={<><RangeFilter range={range} onChange={setRange}/><ExportButton dataset="models" range={range}/></>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <StatGrid>
        <Stat label="Requêtes" value={fmtInt(data.totals.requests)} hint="sur la période"/>
        <Stat label="Tokens en entrée" value={fmtCompact(data.totals.inputTokens)} hint={fmtInt(data.totals.inputTokens)}/>
        <Stat label="Tokens en sortie" value={fmtCompact(data.totals.outputTokens)} hint={fmtInt(data.totals.outputTokens)}/>
        <Stat label="Tokens de cache" value={fmtCompact(data.totals.cacheTokens)} hint="lecture et écriture"/>
        <Stat label="Taux d’erreur" value={fmtPct(data.totals.errorRate,1)} tone={data.totals.errorRate>.05?'warning':undefined} hint={`${fmtInt(data.totals.errors)} échec${data.totals.errors>1?'s':''}`}/>
        <Stat label="Coût moyen par requête" value={fmtEur(data.totals.avgCostEur)} hint={`${fmtEur(data.totals.costEur)} sur la période`}/>
      </StatGrid>
      <Card title="Comparaison des modèles" subtitle="Sur la période sélectionnée">
        <div className="an-table-wrap"><table className="an-table">
          <thead><tr><th>Modèle</th><th className="num">Requêtes</th><th className="num">Part</th><th className="num">Entrée</th><th className="num">Sortie</th><th className="num">Cache</th><th className="num">Temps moyen</th><th className="num">Erreurs</th><th className="num">Coût</th><th className="num">Par requête</th></tr></thead>
          <tbody>{data.byModel.map(m=><tr key={m.model}>
            <td><span className="an-key" style={{background:modelColor(m.model)}}/>{MODEL_LABEL[m.model]}</td>
            <td className="num">{fmtInt(m.requests)}</td>
            <td className="num">{data.totals.requests?fmtPct(m.requests/data.totals.requests):'—'}</td>
            <td className="num">{fmtInt(m.inputTokens)}</td>
            <td className="num">{fmtInt(m.outputTokens)}</td>
            <td className="num">{fmtInt(m.cacheReadTokens+m.cacheWriteTokens)}</td>
            <td className="num">{m.avgLatencyMs===null?(m.requests?<NA/>:'—'):`${fmtDec(m.avgLatencyMs/1000)} s`}</td>
            <td className="num">{m.requests?fmtPct(m.errors/m.requests,1):'—'}</td>
            <td className="num">{fmtEur(m.costEur)}</td>
            <td className="num">{m.requests?fmtEur(m.avgCostEur):'—'}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="an-footnote"><Since label="Temps de réponse et erreurs par modèle" day={data.sources.journal}/></p>
      </Card>
      <div className="an-grid-2">
        <Card title="Requêtes par jour" subtitle="Par modèle">
          <ColumnChart points={dayPoints(data.series,d=>d.models)} series={MODEL_SERIES} format={fmtCompact} empty="Aucune requête sur la période."/>
        </Card>
        <Card title="Requêtes par heure" subtitle="Cumul sur la période (heure de Paris)">
          {data.hourly?<ColumnChart points={hourPoints(data.hourly)} series={[{key:'requests',label:'Requêtes',color:'var(--viz-single)'}]} format={fmtCompact} empty="Aucune requête sur la période."/>
            :<NotCollected>La répartition par heure n’est pas encore collectée pour cette période.</NotCollected>}
        </Card>
        <Card title="Coût par modèle" subtitle="Estimation en euros sur la période">
          <BarList items={data.byModel.map(m=>({key:m.model,label:MODEL_LABEL[m.model],value:m.costEur,color:modelColor(m.model)}))} format={fmtEur}/>
        </Card>
        <Card title="Utilisateurs les plus consommateurs" subtitle="Par nombre de requêtes sur la période">
          {data.topUsers.length?<BarList items={data.topUsers.map(u=>({key:u.id,label:<>{u.name||u.email}<small>{fmtEur(u.costEur)} au total</small></>,value:u.requests}))} format={fmtInt}/>
            :<p className="an-muted">Aucune requête sur la période.</p>}
        </Card>
      </div>
    </div>}
  </>;
}

/* ——— Budget ——— */
export function BudgetPage({range,setRange,openSettings,openUser}:{range:Range,setRange:(r:Range)=>void,openSettings:()=>void,openUser:(id:string)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.budget(range),[range.from,range.to]);
  const [by,setBy]=useState<'day'|'week'|'month'>('day');
  return <>
    <PageHeader title="Budget" subtitle="Dépenses estimées de l’API Anthropic, prévisions, alertes et plafonds."
      actions={<><RangeFilter range={range} onChange={setRange}/><ExportButton dataset="spending" range={range}/></>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      {data.blocked&&<Notice tone="critical"><strong>Plafond atteint : les requêtes des utilisateurs sont bloquées.</strong> Recharge ton crédit Anthropic, puis augmente le plafond dans les paramètres.</Notice>}
      <BudgetAlerts alerts={data.alerts} usedPct={data.usedPct}/>
      <Card className="an-budget-hero">
        <div className="an-budget-top">
          <div><span className="an-stat-label">Budget restant estimé</span><strong className="an-hero">{fmtEur(data.remainingEur)}</strong>
            <span className="an-stat-hint">sur un budget initial de {fmtEur(data.budgetEur)} · {fmtEur(data.spentEur)} dépensés depuis le lancement · plafond serveur {fmtEur(data.capEur)}</span></div>
          <button className="secondary small" onClick={openSettings}>Modifier le budget</button>
        </div>
        <Meter value={data.usedPct}/>
        <div className="an-alert-steps">{data.alerts.map(a=><span key={a.threshold} className={a.reached?'is-reached':''}>
          {a.reached&&<AlertTriangle size={13}/>}{a.threshold} %{a.reached&&a.reachedAt?` · atteint le ${fmtDay(a.reachedAt)}`:''}
        </span>)}</div>
      </Card>
      <StatGrid>
        <Stat label="Aujourd’hui" value={fmtEur(data.todayEur)}/>
        <Stat label="7 derniers jours" value={fmtEur(data.last7Eur)}/>
        <Stat label="30 derniers jours" value={fmtEur(data.last30Eur)}/>
        <Stat label="Coût moyen par utilisateur" value={fmtEur(data.avgPerStudentEur)}/>
        <Stat label="Coût moyen par requête" value={fmtEur(data.avgPerRequestEur)}/>
      </StatGrid>
      <Card title="Prévision d’épuisement du budget" subtitle="Prévision, pas une certitude">
        <ForecastView forecast={data.forecast}/>
      </Card>
      <Card title="Historique des dépenses" subtitle="Par modèle" actions={<Granularity value={by} onChange={setBy}/>}>
        <ColumnChart points={groupPoints(data.series,by,d=>d.models)} series={MODEL_SERIES} format={n=>fmtEur(n)} empty="Aucune dépense sur la période."/>
      </Card>
      <Card title="Dépenses cumulées" subtitle="Depuis le lancement, sur la période">
        <LineChart points={dayPoints(data.series,d=>({cumulative:d.cumulativeEur}))} series={[{key:'cumulative',label:'Dépenses cumulées',color:'var(--viz-single)'}]} format={n=>fmtEur(n)}/>
      </Card>
      <Card title="Consommation par modèle" subtitle="Depuis le lancement">
        <div className="an-table-wrap"><table className="an-table">
          <thead><tr><th>Modèle</th><th className="num">Requêtes</th><th className="num">Entrée</th><th className="num">Sortie</th><th className="num">Cache lu</th><th className="num">Cache écrit</th><th className="num">Coût</th><th className="num">Par requête</th><th className="num">% du budget</th><th className="num">Plafond</th></tr></thead>
          <tbody>{data.byModel.map(m=><tr key={m.model}>
            <td><span className="an-key" style={{background:modelColor(m.model)}}/>{MODEL_LABEL[m.model]}</td>
            <td className="num">{fmtInt(m.requests)}</td><td className="num">{fmtInt(m.inputTokens)}</td><td className="num">{fmtInt(m.outputTokens)}</td>
            <td className="num">{fmtInt(m.cacheReadTokens)}</td><td className="num">{fmtInt(m.cacheWriteTokens)}</td>
            <td className="num">{fmtEur(m.costEur)}</td><td className="num">{m.requests?fmtEur(m.avgCostEur):'—'}</td>
            <td className="num">{fmtPct(m.budgetPct,1)}</td><td className="num">{m.capEur===null?'—':fmtEur(m.capEur)}</td>
          </tr>)}</tbody>
        </table></div>
      </Card>
      <Card title="Dépenses par utilisateur" subtitle={<Since label="Détail par utilisateur" day={data.perStudentSince}/>}>
        {data.perStudent.length?<div className="an-table-wrap"><table className="an-table is-clickable">
          <thead><tr><th>Utilisateur</th><th className="num">Requêtes</th><th className="num">Tokens</th><th>Modèles</th><th className="num">Coût moyen</th><th className="num">Coût total</th></tr></thead>
          <tbody>{data.perStudent.map(u=><tr key={u.id} onClick={()=>openUser(u.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openUser(u.id)}>
            <td><strong>{u.name||u.email}</strong>{u.name&&<small className="an-sub">{u.email}</small>}</td>
            <td className="num">{fmtInt(u.requests)}</td><td className="num">{fmtCompact(u.tokens)}</td>
            <td>{u.models.map(m=><span key={m} className="an-chip"><span className="an-key" style={{background:modelColor(m)}}/>{MODEL_LABEL[m]}</span>)}</td>
            <td className="num">{fmtEur(u.avgCostEur)}</td><td className="num">{fmtEur(u.costEur)}</td>
          </tr>)}</tbody>
        </table></div>:<p className="an-muted">Aucune dépense par utilisateur enregistrée pour l’instant.</p>}
      </Card>
      <p className="an-footnote">{ESTIMATE_NOTE} Conversion : 1 $ = {fmtDec(data.eurPerUsd,3)} €, réglable dans les paramètres. Le plafond serveur compte aussi les requêtes en cours, au pire cas, pour éviter tout dépassement en cas de requêtes simultanées.</p>
    </div>}
  </>;
}
