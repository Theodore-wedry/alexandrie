import {useEffect, useState, type ReactNode} from 'react';
import {Save} from 'lucide-react';
import {adminApi, fmtCompact, fmtDateTime, fmtEur, fmtInt, fmtPct, MODEL_KEYS, MODEL_LABEL, PROTECTED_EMAILS, type Effort, type IpBanEntry, type ModelKey, type Preferences, type Range, type Settings} from './api';
import {BarList, ColumnChart, Funnel, LineChart} from './charts';
import {dayPoints} from './insights';
import {EventList, StatusBadge, eventLabel} from './people';
import {Card, Confirm, LoadError, Loading, NA, NotCollected, Notice, PageHeader, RangeFilter, Since, Stat, StatGrid, useLoad} from './ui';

const DEVICE_LABEL:Record<string,string>={desktop:'Ordinateur',mobile:'Téléphone',tablet:'Tablette'};
const BROWSER_LABEL:Record<string,string>={safari:'Safari',chrome:'Chrome',firefox:'Firefox',edge:'Edge',other:'Autres'};
const PAGE_LABEL:Record<string,string>={'/':'Accueil','/decouvrir':'Découvrir','/inscription':'Inscription','/connexion':'Connexion','/chat':'Chat (nouveau)','/chat/:id':'Chat (conversation)',
  '/abonnement':'Offres','/work':'Work','/openmind':'OpenMind','/lux':'Lux','/memoire':'Mémoire','/skills':'Skills','/plugins':'Plugins','/projets':'Projets','/projets/:id':'Projet',
  '/parametres':'Paramètres','/beta':'Bêta','/mentions-legales':'Mentions légales','/confidentialite':'Confidentialité','/contact':'Contact','/autre':'Autres pages'};
const pageLabel=(p:string)=>PAGE_LABEL[p]??(p.startsWith('/parametres/')?`Paramètres · ${p.split('/')[2]}`:p);

/* ——— Analytics ——— */
export function AnalyticsPage({range,setRange}:{range:Range,setRange:(r:Range)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.analytics(range),[range.from,range.to]);
  return <>
    <PageHeader title="Analytics" subtitle="Appareils, navigateurs, pages, parcours et problèmes techniques — mesure d’audience interne et agrégée." actions={<RangeFilter range={range} onChange={setRange}/>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <Notice><strong>Collecte minimale.</strong> Seuls sont comptés, par jour : la page (sans paramètres ni identifiants), le type d’appareil, la famille de navigateur, les erreurs techniques anonymisées et le temps de chargement. Ni adresse IP, ni cookie de suivi, ni frappe clavier, ni mouvement de souris, ni contenu. Les consultations des administrateurs sont exclues. <Since label="Mesure d’audience" day={data.sources.analytics}/></Notice>
      {!data.sources.collecting&&<NotCollected>Aucune donnée de mesure d’audience pour l’instant : elle commence dès la première visite après la mise en service.</NotCollected>}
      <StatGrid>
        <Stat label="Visites" value={fmtInt(data.visits)} hint="onglets ouverts sur la période"/>
        <Stat label="Pages vues" value={fmtInt(data.views)}/>
        <Stat label="Erreurs techniques" value={fmtInt(data.errors.total)} tone={data.errors.total?'warning':undefined} hint={`${fmtInt(data.errors.js)} JavaScript · ${fmtInt(data.errors.resource)} chargement`}/>
        <Stat label="Pages lentes" value={fmtInt(data.errors.slowPages.reduce((n,p)=>n+p.slow,0))} hint="chargements de plus de 3 s"/>
      </StatGrid>
      <div className="an-grid-2">
        <Card title="Appareils" subtitle="Par visite">
          <BarList items={data.devices.map((d,i)=>({key:d.key,label:DEVICE_LABEL[d.key],value:d.count,color:`var(--viz-${i+1})`}))} format={n=>`${fmtInt(n)} · ${data.visits?fmtPct(n/data.visits):'0 %'}`}/>
        </Card>
        <Card title="Navigateurs" subtitle="Par visite">
          <BarList items={data.browsers.map((b,i)=>({key:b.key,label:BROWSER_LABEL[b.key],value:b.count,color:b.key==='other'?'var(--viz-muted)':`var(--viz-${i+1})`}))} format={n=>`${fmtInt(n)} · ${data.visits?fmtPct(n/data.visits):'0 %'}`}/>
        </Card>
      </div>
      <Card title="Consultations" subtitle="Pages vues par jour">
        <LineChart points={dayPoints(data.viewsByDay,d=>({views:d.views}))} series={[{key:'views',label:'Pages vues',color:'var(--viz-single)'}]} format={fmtCompact} empty="Aucune page vue enregistrée sur la période."/>
      </Card>
      <Card title="Pages populaires">
        {data.pages.length?<div className="an-table-wrap"><table className="an-table">
          <thead><tr><th>Page</th><th className="num">Vues</th><th className="num">Erreurs</th><th className="num">Taux d’erreur</th><th className="num">Chargement moyen</th><th className="num">Lents</th></tr></thead>
          <tbody>{data.pages.map(p=><tr key={p.path}><td>{pageLabel(p.path)} <small className="an-sub">{p.path}</small></td><td className="num">{fmtInt(p.views)}</td><td className="num">{fmtInt(p.errors)}</td>
            <td className="num">{p.views?fmtPct(p.errorRate,1):'—'}</td><td className="num">{p.avgLoadMs===null?'—':`${(p.avgLoadMs/1000).toFixed(1).replace('.',',')} s`}</td><td className="num">{fmtInt(p.slow)}</td></tr>)}</tbody>
        </table></div>:<p className="an-empty">Aucune page vue sur la période.</p>}
      </Card>
      <Card title="Parcours" subtitle="De l’arrivée au retour sur l’application">
        <Funnel steps={data.funnel} format={fmtInt}/>
        <p className="an-footnote">Étapes 1 et 2 : visites anonymes, comptées une fois par onglet. Étapes 3 à 6 : utilisateurs inscrits sur la période. Première session = le compte a été utilisé au moins une fois. Retour = actif un autre jour que celui de l’inscription.</p>
      </Card>
      <Card title="Problèmes d’interface" subtitle="Messages d’erreur anonymisés (e-mails, adresses, nombres et textes retirés)">
        {data.errors.messages.length?<BarList items={data.errors.messages.map((m,i)=>({key:String(i),label:<code>{m.message}</code>,value:m.count,color:'var(--viz-critical)'}))} format={fmtInt}/>
          :<p className="an-empty">Aucune erreur technique enregistrée sur la période.</p>}
      </Card>
    </div>}
  </>;
}

/* ——— Sécurité ——— */
export function SecurityPage({range,setRange,openUser}:{range:Range,setRange:(r:Range)=>void,openUser:(id:string)=>void}){
  const {data,error,loading,reload}=useLoad(()=>adminApi.security(range),[range.from,range.to]);
  const [type,setType]=useState('');
  const [page,setPage]=useState(1);
  const journal=useLoad(()=>adminApi.journal({type:type||undefined,from:range.from,to:range.to,page:String(page)}),[type,page,range.from,range.to]);
  return <>
    <PageHeader title="Sécurité" subtitle="Tentatives de connexion, accès refusés, comptes suspendus et journal administrateur." actions={<RangeFilter range={range} onChange={r=>{setPage(1);setRange(r)}}/>}/>
    {error&&<LoadError error={error} onRetry={reload}/>}
    {loading&&!data&&<Loading/>}
    {data&&<div className={`an-stack ${loading?'is-refreshing':''}`}>
      <StatGrid>
        <Stat label="Connexions échouées" value={fmtInt(data.counts.loginFailed)} tone={data.counts.loginFailed>20?'warning':undefined} hint="mauvais mot de passe ou compte suspendu"/>
        <Stat label="Blocages anti-force brute" value={fmtInt(data.counts.rateLimited)} hint="trop de tentatives en peu de temps"/>
        <Stat label="Accès admin refusés" value={fmtInt(data.counts.adminDenied)} tone={data.counts.adminDenied?'warning':undefined} hint="appels aux routes admin sans le rôle"/>
        <Stat label="Comptes suspendus ou désactivés" value={fmtInt(data.suspended.length)}/>
      </StatGrid>
      <p className="an-footnote"><Since label="Événements de sécurité" day={data.sources.journal}/>. Le journal n’enregistre ni l’adresse e-mail saisie lors d’un échec ni l’adresse IP ; seul le tableau « Adresses IP » ci-dessous les conserve, 30 jours, pour bloquer les tentatives de mot de passe.</p>
      <IpBansCard/>
      <Card title="Événements de sécurité" subtitle="Par jour">
        <ColumnChart points={dayPoints(data.series,d=>({loginFailed:d.loginFailed,rateLimited:d.rateLimited,adminDenied:d.adminDenied}))}
          series={[{key:'loginFailed',label:'Connexions échouées',color:'var(--viz-2)'},{key:'rateLimited',label:'Blocages',color:'var(--viz-4)'},{key:'adminDenied',label:'Accès admin refusés',color:'var(--viz-critical)'}]} format={fmtInt} empty="Aucun événement de sécurité sur la période."/>
      </Card>
      <Card title="Comptes suspendus et désactivés">
        {data.suspended.length?<div className="an-table-wrap"><table className="an-table is-clickable">
          <thead><tr><th>Utilisateur</th><th>Statut</th><th>Depuis</th><th>Par</th><th>Motif</th></tr></thead>
          <tbody>{data.suspended.map(u=><tr key={u.id} onClick={()=>openUser(u.id)} tabIndex={0} onKeyDown={e=>e.key==='Enter'&&openUser(u.id)}>
            <td><strong>{u.name||u.email}</strong>{u.name&&<small className="an-sub">{u.email}</small>}</td><td><StatusBadge status={u.status}/></td>
            <td>{u.suspendedAt?fmtDateTime(u.suspendedAt):<NA/>}</td><td>{u.suspendedBy??'—'}</td><td>{u.suspensionReason??<span className="an-muted">non renseigné</span>}</td>
          </tr>)}</tbody>
        </table></div>:<p className="an-empty">Aucun compte suspendu.</p>}
        <p className="an-footnote">Pour suspendre ou réactiver un compte, ouvre la fiche de l’utilisateur.</p>
      </Card>
      <div className="an-grid-2">
        <Card title="Journal administrateur" subtitle="Quotas, suspensions, modèles, budget, paramètres, exports">
          <EventList events={data.adminLog}/>
        </Card>
        <Card title="Derniers événements de sécurité">
          <EventList events={data.recent}/>
        </Card>
      </div>
      <Card title="Journal complet" subtitle="Tous les événements enregistrés sur la période" actions={<select value={type} onChange={e=>{setType(e.target.value);setPage(1)}} aria-label="Type d’événement">
        <option value="">Tous les types</option>
        {['signup','login','login_failed','login_rate_limited','admin_denied','ai_success','ai_error','quota_reached','request_blocked','account_suspended','account_reactivated','account_disabled','quota_changed','settings_changed','budget_alert','export'].map(t=><option key={t} value={t}>{eventLabel(t)}</option>)}
      </select>}>
        {journal.error&&<LoadError error={journal.error} onRetry={journal.reload}/>}
        {journal.data&&<>
          <EventList events={journal.data.events}/>
          <div className="an-pager">
            <span>{fmtInt(journal.data.total)} événement{journal.data.total>1?'s':''} · conservés {journal.data.retentionDays} jours</span>
            <button className="secondary small" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Plus récents</button>
            <button className="secondary small" disabled={page*journal.data.pageSize>=journal.data.total} onClick={()=>setPage(p=>p+1)}>Plus anciens</button>
          </div>
        </>}
      </Card>
    </div>}
  </>;
}

/* ——— Adresses IP : tentatives de mot de passe, blocage manuel ——— */
const deviceLabel=(key:string)=>key.startsWith('dev:')?`Appareil ${key.slice(4,12)}…`:key;

function IpBansCard(){
  const {data,error,loading,reload}=useLoad(()=>adminApi.ipBans(),[]);
  const [ask,setAsk]=useState<{kind:'ban'|'unban'|'return'|'forget',key:string}|null>(null);
  const [manual,setManual]=useState('');
  if(error)return <Card title="Adresses IP"><LoadError error={error} onRetry={reload}/></Card>;
  if(!data)return <Card title="Adresses IP">{loading&&<Loading/>}</Card>;
  if(!data.available)return <Card title="Adresses IP"><Notice>Disponible uniquement avec la base Supabase (en production).</Notice></Card>;
  const banKey=(ip:string)=>data.bans.find(b=>b.key===ip)?.key;
  // Un blocage automatique crée deux lignes (l'IP et l'appareil) : une seule ligne affichée, l'IP, avec l'appareil en dessous.
  const banned=new Set(data.bans.map(b=>b.key));
  const shown=(b:IpBanEntry)=>!b.key.startsWith('dev:')||!b.linked.some(k=>!k.startsWith('dev:')&&banned.has(k));
  const auto=data.bans.filter(b=>b.auto&&shown(b)),byHand=data.bans.filter(b=>!b.auto&&shown(b));
  const attempt=(key:string)=>data.attempts.find(a=>a.ip===key);
  const unban=(key:string)=><span className="an-actions">
    <button className="secondary small" onClick={()=>setAsk({kind:'return',key})} title="Débloquée, sauf pour essayer un mot de passe sur tes comptes">Faire revenir</button>
    <button className="secondary small" onClick={()=>setAsk({kind:'unban',key})}>Débloquer</button>
  </span>;
  const restricted=(data.restricted??[]).filter(b=>!b.key.startsWith('dev:')||!b.linked.some(k=>!k.startsWith('dev:')&&data.restricted.some(r=>r.key===k)));
  return <>
    <Card title="Bloquées automatiquement" subtitle="Adresses bloquées pour avoir essayé 3 mots de passe différents sur un même compte en 24 h.">
      {auto.length?<div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Adresse IP</th><th>Compte visé</th><th>Essais ratés</th><th>Bloquée le</th><th></th></tr></thead>
        <tbody>{auto.map(b=>{const a=attempt(b.key);
          return <tr key={b.key}>
            <td><strong>{deviceLabel(b.key)}</strong>{b.key===data.me&&<small className="an-sub">c’est ton adresse actuelle</small>}{b.linked.length>0&&<small className="an-sub">+ {b.linked.map(deviceLabel).join(', ')}</small>}</td>
            <td>{b.email}</td>
            <td>{a?<>{fmtInt(a.failures)}<small className="an-sub">{fmtInt(a.passwords)} mot{a.passwords>1?'s':''} de passe différent{a.passwords>1?'s':''}</small></>:<NA/>}</td>
            <td>{fmtDateTime(b.createdAt)}</td>
            <td>{unban(b.key)}</td>
          </tr>})}</tbody>
      </table></div>:<p className="an-empty">Aucune adresse bloquée automatiquement.</p>}
    </Card>
    <Card title="Adresses IP" subtitle="Connexions ratées sur les 30 derniers jours, et blocage à la main.">
      <div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Adresse IP</th><th>Compte(s) visé(s)</th><th>Essais</th><th>Mots de passe différents</th><th>Dernier essai</th><th></th></tr></thead>
        <tbody>{data.attempts.length?data.attempts.map(a=><tr key={a.ip}>
          <td><strong>{a.ip||<NA/>}</strong>{a.ip===data.me&&<small className="an-sub">c’est ton adresse actuelle</small>}{a.devices>1&&<small className="an-sub">{a.devices} appareils</small>}</td>
          <td>{a.emails.map(e=><div key={e}>{e}</div>)}</td>
          <td>{fmtInt(a.failures)}</td><td>{fmtInt(a.passwords)}</td>
          <td>{fmtDateTime(a.lastAt)}</td>
          <td>{a.banned
            ?(banKey(a.ip)?unban(a.ip):<span className="an-muted">bloqué (appareil)</span>)
            :<button className="secondary small danger-text" disabled={!a.ip||a.ip===data.me} title={a.ip===data.me?'Tu te bloquerais toi-même':undefined} onClick={()=>setAsk({kind:'ban',key:a.ip})}>Bloquer</button>}</td>
        </tr>):<tr><td colSpan={6}><p className="an-empty">Aucune connexion ratée sur 30 jours.</p></td></tr>}</tbody>
      </table></div>
      <h3 className="an-subhead">Bloquées à la main</h3>
      {byHand.length?<div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Adresse IP</th><th>Motif</th><th>Depuis</th><th></th></tr></thead>
        <tbody>{byHand.map(b=><tr key={b.key}>
          <td><strong>{deviceLabel(b.key)}</strong></td><td>{b.reason}</td><td>{fmtDateTime(b.createdAt)}</td><td>{unban(b.key)}</td>
        </tr>)}</tbody>
      </table></div>:<p className="an-empty">Aucune adresse bloquée à la main.</p>}
      <form className="an-inline-form an-ip-form" onSubmit={e=>{e.preventDefault();if(manual.trim())setAsk({kind:'ban',key:manual.trim()})}}>
        <input value={manual} onChange={e=>setManual(e.target.value)} placeholder="Bloquer une adresse IP (ex. 203.0.113.7)" aria-label="Adresse IP à bloquer" spellCheck={false}/>
        <button className="secondary small" disabled={!manual.trim()}>Bloquer</button>
      </form>
      <h3 className="an-subhead">Débloquées, à surveiller</h3>
      {restricted.length?<div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Adresse IP</th><th>Accès</th><th>Débloquée le</th><th></th></tr></thead>
        <tbody>{restricted.map(b=><tr key={b.key}>
          <td><strong>{deviceLabel(b.key)}</strong>{b.key===data.me&&<small className="an-sub">c’est ton adresse actuelle</small>}{b.linked.length>0&&<small className="an-sub">+ {b.linked.map(deviceLabel).join(', ')}</small>}</td>
          <td>{b.restricted?`Tout, sauf se connecter à ${PROTECTED_EMAILS.join(' et ')}`:'Complet'}</td><td>{fmtDateTime(b.createdAt)}</td>
          <td><span className="an-actions">
            <button className="secondary small danger-text" disabled={b.key===data.me} onClick={()=>setAsk({kind:'ban',key:b.key})}>Rebloquer</button>
            {b.restricted&&<button className="secondary small" onClick={()=>setAsk({kind:'unban',key:b.key})}>Accès complet</button>}
            <button className="secondary small" onClick={()=>setAsk({kind:'forget',key:b.key})}>Retirer</button>
          </span></td>
        </tr>)}</tbody>
      </table></div>:<p className="an-empty">Aucune adresse débloquée gardée en mémoire.</p>}
      <p className="an-footnote">Ton adresse actuelle : <strong>{data.me||'inconnue'}</strong>. Si la personne utilise le même Wi-Fi que toi, vous avez la même IP : bloque-la et tu restes connecté, mais tu ne pourras plus te reconnecter depuis ce réseau avant de la débloquer. Un blocage peut mettre jusqu’à 5 minutes à se lever partout.</p>
    </Card>
    {ask&&<Confirm danger={ask.kind==='ban'} title={ask.kind==='ban'?`Bloquer ${deviceLabel(ask.key)} ?`:ask.kind==='return'?`Faire revenir ${deviceLabel(ask.key)} ?`:ask.kind==='forget'?`Retirer ${deviceLabel(ask.key)} de la liste ?`:`Débloquer ${deviceLabel(ask.key)} ?`}
      body={ask.kind==='ban'?'Toute requête depuis cette adresse recevra « Accès bloqué ». Tu pourras la débloquer ici.'
        :ask.kind==='return'?`L’adresse et l’appareil liés retrouvent l’accès et peuvent se connecter à d’autres comptes, mais ne peuvent plus essayer de mot de passe sur ${PROTECTED_EMAILS.join(' ni ')} : l’essai est refusé, sans les rebloquer.`
        :ask.kind==='forget'?'L’adresse n’apparaîtra plus dans « Débloquées, à surveiller » et garde un accès complet (une restriction sur tes comptes est levée aussi).'
        :'L’adresse et l’appareil liés retrouvent tout l’accès, leurs tentatives ratées sont effacées. Elle reste listée en bas pour pouvoir la rebloquer.'}
      confirm={ask.kind==='ban'?'Bloquer':ask.kind==='return'?'Faire revenir':ask.kind==='forget'?'Retirer':'Débloquer'}
      onConfirm={async()=>{if(ask.kind==='ban'){await adminApi.banIp(ask.key);setManual('')}else await adminApi.unbanIp(ask.key,ask.kind==='return'?'restrict':ask.kind==='forget'?'forget':'watch');setAsk(null);reload()}}
      onClose={()=>setAsk(null)}/>}
  </>;
}

/* ——— Paramètres ——— */
const EFFORT_LABEL:Record<Effort,string>={low:'Faible',medium:'Moyen',high:'Élevé',xhigh:'Très élevé',max:'Maximum'};

function Field({label,hint,children}:{label:string,hint?:ReactNode,children:ReactNode}){
  return <label className="an-field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
}
function Toggle({checked,onChange,label}:{checked:boolean,onChange:(v:boolean)=>void,label:string}){
  return <label className="an-toggle"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span aria-hidden="true"/>{label}</label>;
}
const numberOr=(v:string,fallback:number)=>{const n=Number(v.replace(',','.'));return v.trim()!==''&&Number.isFinite(n)?n:fallback};

/** Description lisible d’un changement de réglage, pour la confirmation. */
function describe(before:Settings,after:Settings){
  const out:string[]=[];
  for(const k of Object.keys(after) as (keyof Settings)[]){
    if(JSON.stringify(before[k])!==JSON.stringify(after[k]))out.push(`${k} : ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`);
  }
  return out;
}

export function SettingsPage(){
  const settings=useLoad(()=>adminApi.settings(),[]);
  const prefs=useLoad(()=>adminApi.preferences(),[]);
  const limits=useLoad(()=>adminApi.limits(),[]);
  const [draft,setDraft]=useState<Settings|null>(null);
  const [pdraft,setPdraft]=useState<Preferences|null>(null);
  const [confirm,setConfirm]=useState<'settings'|'prefs'|null>(null);
  const [saved,setSaved]=useState('');
  useEffect(()=>{if(settings.data)setDraft(settings.data)},[settings.data]);
  useEffect(()=>{if(prefs.data)setPdraft(prefs.data)},[prefs.data]);
  useEffect(()=>{if(saved){const t=setTimeout(()=>setSaved(''),3000);return()=>clearTimeout(t)}},[saved]);
  const set=<K extends keyof Settings>(k:K,v:Settings[K])=>setDraft(d=>d&&{...d,[k]:v});
  const changes=settings.data&&draft?describe(settings.data,draft):[];
  const prefChanges=prefs.data&&pdraft?(Object.keys(pdraft) as (keyof Preferences)[]).filter(k=>pdraft[k]!==prefs.data![k]):[];
  const enabledKey=(m:ModelKey)=>m==='haiku'?'haikuEnabled':m==='sonnet'?'sonnetEnabled':'opusEnabled';
  const capKey=(m:ModelKey)=>m==='haiku'?'haikuBudgetEur':m==='sonnet'?'sonnetBudgetEur':'opusBudgetEur';
  return <>
    <PageHeader title="Paramètres" subtitle="Budget, modèles IA, limites d’utilisation et confidentialité. Tout est appliqué côté serveur."/>
    {(settings.error||prefs.error)&&<LoadError error={(settings.error??prefs.error)!} onRetry={()=>{settings.reload();prefs.reload()}}/>}
    {(!draft||!pdraft)&&!settings.error&&<Loading/>}
    {draft&&pdraft&&<div className="an-stack">
      {saved&&<Notice>{saved}</Notice>}

      <Card title="Budget" subtitle="Le budget initial sert aux alertes et au budget restant affiché ; le plafond serveur bloque les requêtes quand il est atteint.">
        <div className="an-form-grid">
          <Field label="Budget initial (€)" hint="Crédit acheté chez Anthropic. Actuellement 5 € par défaut."><input type="number" min={0} step={0.5} value={pdraft.initialBudgetEur} onChange={e=>setPdraft({...pdraft,initialBudgetEur:numberOr(e.target.value,pdraft.initialBudgetEur)})}/></Field>
          <Field label="Plafond de consommation serveur (€)" hint="Inclut une réserve pour les requêtes en cours (coût maximal possible)."><input type="number" min={0} step={0.5} value={draft.budgetEur} onChange={e=>set('budgetEur',numberOr(e.target.value,draft.budgetEur))}/></Field>
          <Field label="Taux de conversion (€ pour 1 $)" hint="Anthropic facture en dollars. Règle-le sur le taux réel de ta banque, frais compris."><input type="number" min={0.1} step={0.01} value={draft.eurPerUsd} onChange={e=>set('eurPerUsd',numberOr(e.target.value,draft.eurPerUsd))}/></Field>
        </div>
      </Card>

      <Card title="Modèles IA" subtitle="Routage automatique : chaque question est classée localement (sans appel à l’IA), puis envoyée au modèle adapté.">
        <div className="an-models">
          {MODEL_KEYS.map(m=>{
            const ek=enabledKey(m) as 'haikuEnabled'|'sonnetEnabled'|'opusEnabled',ck=capKey(m) as 'haikuBudgetEur'|'sonnetBudgetEur'|'opusBudgetEur';
            const supportsToggle=draft[ek]!==undefined,supportsCap=ck in draft;
            return <div key={m} className="an-model">
              <div className="an-model-head"><strong>{MODEL_LABEL[m]}</strong>
                {supportsToggle?<Toggle checked={Boolean(draft[ek])} onChange={v=>set(ek,v)} label={draft[ek]?'Activé':'Désactivé'}/>:<span className="an-muted">Toujours actif</span>}</div>
              <Field label="Tokens max par réponse"><input type="number" min={500} max={64000} step={500} value={draft.maxTokens[m]} onChange={e=>set('maxTokens',{...draft.maxTokens,[m]:numberOr(e.target.value,draft.maxTokens[m])})}/></Field>
              <Field label="Effort de réflexion"><select value={draft.effort[m]} onChange={e=>set('effort',{...draft.effort,[m]:e.target.value as Effort})}>{(['low','medium','high','xhigh','max'] as Effort[]).map(x=><option key={x} value={x}>{EFFORT_LABEL[x]}</option>)}</select></Field>
              {supportsCap&&(m==='opus'
                ?<Field label="Plafond de dépenses (€)" hint="Budget réservé à Opus, inclus dans le budget global."><input type="number" min={0} step={0.1} value={draft.opusBudgetEur} onChange={e=>set('opusBudgetEur',numberOr(e.target.value,draft.opusBudgetEur))}/></Field>
                :<Field label="Plafond de dépenses (€)" hint="Vide : pas de plafond propre"><input type="number" min={0} step={0.1} value={draft[ck]??''} placeholder="Aucun"
                  onChange={e=>set(ck,(e.target.value.trim()===''?null:numberOr(e.target.value,0)) as never)}/></Field>)}
            </div>;
          })}
        </div>
        <div className="an-form-grid">
          {draft.defaultTier!==undefined&&<Field label="Modèle par défaut" hint="Utilisé quand la question n’a pas de signal particulier, et en repli."><select value={draft.defaultTier} onChange={e=>set('defaultTier',e.target.value as ModelKey)}>{MODEL_KEYS.map(m=><option key={m} value={m}>{MODEL_LABEL[m]}</option>)}</select></Field>}
          <Field label="Part maximale d’Opus (%)" hint="Au-delà, les demandes complexes passent par le modèle suivant."><input type="number" min={0} max={100} step={1} value={Math.round(draft.opusMaxShare*100)} onChange={e=>set('opusMaxShare',numberOr(e.target.value,draft.opusMaxShare*100)/100)}/></Field>
          <Field label="Seuil de complexité pour Opus" hint="Plus il est haut, moins Opus est utilisé (1 à 20)."><input type="number" min={1} max={20} step={1} value={draft.opusThreshold} onChange={e=>set('opusThreshold',numberOr(e.target.value,draft.opusThreshold))}/></Field>
          <Field label="Mots-clés qui orientent vers Opus" hint="Une expression par ligne."><textarea rows={3} value={draft.extraOpusKeywords.join('\n')} onChange={e=>set('extraOpusKeywords',e.target.value.split('\n'))}/></Field>
          <Field label="Mots-clés qui orientent vers Haiku" hint="Une expression par ligne."><textarea rows={3} value={draft.extraHaikuKeywords.join('\n')} onChange={e=>set('extraHaikuKeywords',e.target.value.split('\n'))}/></Field>
        </div>
        <div className="an-toggles">
          <Toggle checked={draft.fallbacks} onChange={v=>set('fallbacks',v)} label="Relancer sur un autre modèle si un filtre de sécurité refuse (Sonnet et Opus)"/>
          <Toggle checked={draft.promptCaching} onChange={v=>set('promptCaching',v)} label="Cache de prompt pour les longues conversations (réduit les coûts)"/>
        </div>
      </Card>

      <Card title="Limites d’utilisation" subtitle="Appliquées par le serveur à chaque requête.">
        <div className="an-form-grid">
          <Field label="Requêtes par utilisateur et par jour" hint="Remise à zéro à minuit, heure de Paris. Une limite individuelle se règle dans la fiche de l’utilisateur."><input type="number" min={0} max={1000} step={1} value={draft.dailyLimit} onChange={e=>set('dailyLimit',Math.round(numberOr(e.target.value,draft.dailyLimit)))}/></Field>
          <Field label="Historique envoyé au modèle" hint="Nombre de messages précédents (plus = plus cher)."><input type="number" min={0} max={40} step={1} value={draft.historyMessages} onChange={e=>set('historyMessages',Math.round(numberOr(e.target.value,draft.historyMessages)))}/></Field>
          <Field label="Taille maximale d’un fichier joint (Mo)"><input type="number" min={0.1} max={30} step={0.5} value={draft.maxAttachmentMb} onChange={e=>set('maxAttachmentMb',numberOr(e.target.value,draft.maxAttachmentMb))}/></Field>
        </div>
        <div className="an-toggles"><Toggle checked={draft.adminUnlimited} onChange={v=>set('adminUnlimited',v)} label="L’administrateur n’est pas limité par le quota quotidien"/></div>
        {limits.data&&<div className="an-grid-2 an-limits">
          <div>
            <h4>Quota atteint aujourd’hui ({limits.data.reachedToday.length})</h4>
            {limits.data.reachedToday.length?<ul className="an-plain">{limits.data.reachedToday.map(u=><li key={u.id}>{u.name||u.email}<span className="an-muted"> · {u.used}/{u.limit}</span></li>)}</ul>:<p className="an-muted">Personne pour l’instant.</p>}
            <h4>Limites individuelles ({limits.data.overrides.length})</h4>
            {limits.data.overrides.length?<ul className="an-plain">{limits.data.overrides.map(u=><li key={u.id}>{u.name||u.email}<span className="an-muted"> · {u.dailyLimit} / jour</span></li>)}</ul>:<p className="an-muted">Aucune.</p>}
          </div>
          <div>
            <h4>Requêtes bloquées</h4>
            <StatGrid><Stat label="Aujourd’hui" value={fmtInt(limits.data.blocked.today)}/><Stat label="7 jours" value={fmtInt(limits.data.blocked.last7)}/><Stat label="30 jours" value={fmtInt(limits.data.blocked.last30)}/></StatGrid>
            <p className="an-muted">Par motif : quota {fmtInt(limits.data.blocked.byReason.quota??0)} · budget {fmtInt(limits.data.blocked.byReason.budget??0)} · compte suspendu {fmtInt(limits.data.blocked.byReason.suspended??0)}</p>
          </div>
        </div>}
      </Card>

      {/* Barre d’enregistrement : n’apparaît qu’avec des modifications en attente. */}
      {changes.length>0&&<div className="an-savebar">
        <span>{changes.length} modification{changes.length>1?'s':''} non enregistrée{changes.length>1?'s':''}</span>
        <button className="secondary small" onClick={()=>setDraft(settings.data)}>Annuler</button>
        <button className="primary small" onClick={()=>setConfirm('settings')}><Save size={14}/>Enregistrer les réglages</button>
      </div>}

      <Card title="Confidentialité et conservation" subtitle="Ce qu’Alexandrie enregistre, et combien de temps.">
        <div className="an-form-grid">
          <Field label="Conservation du journal d’activité (jours)" hint="Connexions, requêtes, actions admin. Au-delà, les événements sont supprimés."><input type="number" min={7} max={3650} step={1} value={pdraft.activityRetentionDays} onChange={e=>setPdraft({...pdraft,activityRetentionDays:Math.round(numberOr(e.target.value,pdraft.activityRetentionDays))})}/></Field>
          <Field label="Conservation de la mesure d’audience (jours)" hint="395 jours (13 mois) au maximum."><input type="number" min={7} max={395} step={1} value={pdraft.analyticsRetentionDays} onChange={e=>setPdraft({...pdraft,analyticsRetentionDays:Math.round(numberOr(e.target.value,pdraft.analyticsRetentionDays))})}/></Field>
        </div>
        <ul className="an-transparency">
          <li><strong>Jamais lu ni stocké par l’administration :</strong> le contenu des conversations, les mots de passe, les clés API, les adresses IP.</li>
          <li><strong>Comptes :</strong> e-mail, nom saisi à l’inscription, date d’inscription, statut. Supprimés avec le compte.</li>
          <li><strong>Usage IA :</strong> date, modèle, nombre de tokens et coût estimé de chaque requête — pour les quotas et le budget.</li>
          <li><strong>Journal :</strong> connexions volontaires, échecs, blocages, actions administratives — pour la sécurité et le suivi.</li>
          <li><strong>Mesure d’audience :</strong> compteurs quotidiens agrégés (page, appareil, navigateur, erreurs techniques) — sans cookie de suivi ni identifiant, exemptée de consentement.</li>
          <li><strong>Suppression d’un compte :</strong> ses statistiques détaillées sont effacées ; seuls restent des compteurs anonymes.</li>
        </ul>
        <div className="an-savebar is-inline">
          <button className="primary small" disabled={!prefChanges.length} onClick={()=>setConfirm('prefs')}><Save size={14}/>Enregistrer budget et conservation</button>
        </div>
      </Card>
    </div>}
    {confirm==='settings'&&draft&&<Confirm title="Enregistrer ces réglages ?" confirm="Enregistrer"
      body={<><p>Ces changements s’appliquent immédiatement à toutes les requêtes des utilisateurs et sont inscrits au journal administrateur :</p><ul className="an-diff">{changes.map(c=><li key={c}><code>{c}</code></li>)}</ul></>}
      onConfirm={async()=>{const s=await adminApi.saveSettings({...draft,extraOpusKeywords:draft.extraOpusKeywords.filter(Boolean),extraHaikuKeywords:draft.extraHaikuKeywords.filter(Boolean)});settings.reload();limits.reload();setDraft(s);setSaved('Réglages enregistrés et appliqués.')}}
      onClose={()=>setConfirm(null)}/>}
    {confirm==='prefs'&&pdraft&&<Confirm title="Enregistrer ces paramètres ?" confirm="Enregistrer"
      body={<ul className="an-diff">{prefChanges.map(k=><li key={k}><code>{k} : {String(prefs.data?.[k])} → {String(pdraft[k])}</code></li>)}
        {pdraft.activityRetentionDays<(prefs.data?.activityRetentionDays??0)&&<li><strong>Les événements plus anciens que {pdraft.activityRetentionDays} jours seront supprimés définitivement.</strong></li>}</ul>}
      onConfirm={async()=>{const p=await adminApi.savePreferences(pdraft);prefs.reload();setPdraft(p);setSaved(`Paramètres enregistrés. Budget initial : ${fmtEur(p.initialBudgetEur)}.`)}}
      onClose={()=>setConfirm(null)}/>}
  </>;
}
