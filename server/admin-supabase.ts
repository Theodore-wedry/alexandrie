import type {IncomingMessage, ServerResponse} from 'node:http';
import {sanitizeSettings, type Settings} from './config.ts';
import {createAdmin, createJournal, type DayAnalytics, type EventType, type Journal, type JournalDay, type JournalEvent, type JournalStore} from './admin.ts';
import {HttpError} from './api.ts';
import {createStore, emptyDay, emptyTier, parisDay, type Data, type Store, type User} from './store.ts';
import {DataError, type AdminSnapshot, type DataStore} from './supabase-store.ts';

/**
 * Espace « Analyse » en mode Supabase.
 * server/admin.ts calcule tous les écrans à partir de deux structures (store + journal). Ici, à chaque requête admin,
 * ces structures sont reconstruites à partir de la base (admin_snapshot) : une seule logique de calcul, des données réelles.
 * Les écritures (statut, quota, préférences) vont directement en base, journalisées avec les valeurs avant et après.
 * La mesure d'audience réutilise la validation de admin.ts, puis ses compteurs sont versés dans analytics_daily.
 */

/** Types d'événements affichés par l'espace Analyse (les autres restent en base, pour l'audit). */
const KNOWN_EVENTS=new Set<EventType>(['signup','login','login_failed','login_rate_limited','admin_denied','ai_success','ai_error','quota_reached','request_blocked',
  'account_suspended','account_reactivated','account_disabled','quota_changed','settings_changed','budget_alert','export']);

const emptyJournalDay=():JournalDay=>({failed:0,failedByTier:{},failedBeforeStream:0,blocked:{},hourly:Array(24).fill(0),latency:{},logins:[],loginCount:0,security:{}});
const emptyAnalytics=():DayAnalytics=>({visits:0,views:{},devices:{},browsers:{},errors:{},messages:{},perf:{},steps:{}});
const inc=(o:Record<string,number>,k:string,n=1)=>{o[k]=(o[k]??0)+n};

/** Photographie de la base → structures attendues par admin.ts. Fonction pure (testée). */
export function snapshotToData(snap:AdminSnapshot):{data:Data,journal:Journal}{
  const settings={...sanitizeSettings(snap.settings as unknown as Partial<Settings>),...snap.settings} as unknown as Settings;
  const data:Data={version:1,users:[],sessions:{},settings,days:{},tiers:{haiku:emptyTier(),sonnet:emptyTier(),opus:emptyTier()},totals:{requests:0,costUsd:0},conversations:{},log:[]};
  const journal:Journal={
    version:2,since:snap.since,analyticsSince:snap.analyticsSince,nextId:1,events:[],days:{},users:{},lastActive:{},disabled:[],suspensions:{},
    prefs:{...snap.prefs},
    alerts:Object.fromEntries(Object.entries(snap.alerts??{}).filter((e):e is [string,number]=>typeof e[1]==='number')),
  };
  const day=(d:string)=>data.days[d]??=emptyDay();
  const jday=(d:string)=>journal.days[d]??=emptyJournalDay();
  const ustats=(id:string)=>journal.users[id]??={tiers:{},logins:0,activeDays:[],firstActive:null};
  const active=(id:string,d:string,at:number)=>{
    const u=ustats(id);
    if(!u.activeDays.includes(d))u.activeDays.push(d);
    journal.lastActive[id]=Math.max(journal.lastActive[id]??0,at);
  };

  for(const [id,email,name,role,status,dailyLimit,createdAt,reason,changedAt,changedBy,lastActive] of snap.users){
    data.users.push({id,email,name,role,passwordHash:'',salt:'',createdAt,...(status!=='active'?{suspended:true}:{}),...(dailyLimit!==null?{dailyLimit}:{})});
    if(status==='disabled')journal.disabled.push(id);
    if(status!=='active')journal.suspensions[id]={at:changedAt??0,by:changedBy??'',reason:reason??''};
    if(lastActive)journal.lastActive[id]=lastActive;
  }
  for(const [d,userId,tier,n,input,output,cacheWrite,cacheRead,cost] of snap.requests){
    const x=day(d),t=x.tiers[tier]??=emptyTier(),all=data.tiers[tier];
    for(const s of [t,all]){s.requests+=n;s.inputTokens+=input;s.outputTokens+=output;s.cacheWriteTokens+=cacheWrite;s.cacheReadTokens+=cacheRead;s.costUsd+=cost}
    x.requests+=n;x.costUsd+=cost;data.totals.requests+=n;data.totals.costUsd+=cost;
    if(userId){
      const u=ustats(userId).tiers[tier]??={requests:0,input:0,output:0,cacheWrite:0,cacheRead:0,costUsd:0};
      u.requests+=n;u.input+=input;u.output+=output;u.cacheWrite+=cacheWrite;u.cacheRead+=cacheRead;u.costUsd+=cost;
    }
  }
  for(const [d,userId,used] of snap.usage)day(d).quota[userId]=used;
  for(const [d,tier,failed,failedBefore,latSum,latN] of snap.outcomes){
    const j=jday(d);
    j.failed+=failed+failedBefore;j.failedBeforeStream+=failedBefore;
    if(tier){
      if(failed)j.failedByTier[tier]=(j.failedByTier[tier]??0)+failed;
      if(latN){const l=j.latency[tier]??={sum:0,n:0};l.sum+=latSum;l.n+=latN}
    }
  }
  for(const [d,hour,n] of snap.hourly)jday(d).hourly[hour]+=n;
  for(const [d,reason,n] of snap.blocked)inc(jday(d).blocked,reason,n);
  for(const [at,d,userId,tier,model,input,output,cacheWrite,cacheRead,cost,score,reasons,status] of snap.log)
    if(userId)data.log.push({at,day:d,userId,tier,model:model??'',inputTokens:input,outputTokens:output,cacheWriteTokens:cacheWrite,cacheReadTokens:cacheRead,costUsd:cost,score,reasons,status});

  for(const [id,at,d,type,userId,actorId,resource,before,after,detail] of snap.events){
    journal.nextId=Math.max(journal.nextId,id+1);
    const j=jday(d);
    // Connexions volontaires et inscriptions : jours actifs et « connectés ce jour-là », comme dans admin.ts.
    if((type==='login'||type==='signup')&&userId){
      if(!j.logins.includes(userId))j.logins.push(userId);
      active(userId,d,at);
      if(type==='login'){j.loginCount++;ustats(userId).logins++}
    }
    if(type==='login_failed'||type==='login_rate_limited'||type==='admin_denied')inc(j.security,type);
    if(!KNOWN_EVENTS.has(type as EventType))continue;
    const e:JournalEvent={id,at,day:d,type:type as EventType};
    if(userId)e.userId=userId;if(actorId)e.actorId=actorId;if(resource)e.resource=resource;
    if(before!==null)e.before=before;if(after!==null)e.after=after;if(detail)e.detail=detail;
    journal.events.push(e);
  }
  for(const u of Object.values(journal.users)){u.activeDays.sort();u.firstActive=u.activeDays[0]??null}

  for(const [d,metric,key,value] of snap.analytics){
    const a=jday(d).analytics??=emptyAnalytics();
    if(metric==='visits')a.visits+=value;
    else if(metric==='views'||metric==='devices'||metric==='browsers'||metric==='steps'||metric==='messages')inc(a[metric],key,value);
    else if(metric==='errors'){const [path,kind]=key.split('\t');inc(a.errors[path]??={},kind??'js',value)}
    else if(metric==='perf_sum'||metric==='perf_n'||metric==='perf_slow'){
      const p=a.perf[key]??={sum:0,n:0,slow:0};
      if(metric==='perf_sum')p.sum+=value;else if(metric==='perf_n')p.n+=value;else p.slow+=value;
    }
  }
  return {data,journal};
}

/** Compteurs d'audience collectés par admin.ts → lignes pour analytics_bump. */
export function analyticsRows(a:DayAnalytics){
  const rows:{metric:string,key:string,value:number}[]=[];
  if(a.visits)rows.push({metric:'visits',key:'*',value:a.visits});
  for(const metric of ['views','devices','browsers','steps','messages'] as const)for(const [key,value] of Object.entries(a[metric]))rows.push({metric,key,value});
  for(const [path,kinds] of Object.entries(a.errors))for(const [kind,value] of Object.entries(kinds))rows.push({metric:'errors',key:`${path}\t${kind}`,value});
  for(const [path,p] of Object.entries(a.perf)){
    rows.push({metric:'perf_sum',key:path,value:p.sum},{metric:'perf_n',key:path,value:p.n});
    if(p.slow)rows.push({metric:'perf_slow',key:path,value:p.slow});
  }
  return rows;
}

const EMPTY:AdminSnapshot={settings:{} as AdminSnapshot['settings'],prefs:{initialBudgetEur:5,activityRetentionDays:365,analyticsRetentionDays:395},
  users:[],requests:[],usage:[],outcomes:[],hourly:[],blocked:[],log:[],events:[],analytics:[],alerts:{},since:Date.now(),analyticsSince:null};

function send(res:ServerResponse,status:number,data:unknown){
  res.statusCode=status;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Robots-Tag','noindex');
  res.end(JSON.stringify(data));
}
async function readJson(req:IncomingMessage):Promise<Record<string,unknown>>{
  if(!String(req.headers['content-type']??'').includes('application/json'))throw new HttpError(415,'content_type','Format de requête non accepté.');
  let body='';
  for await(const chunk of req){body+=chunk;if(body.length>64_000)throw new HttpError(413,'too_large','Requête trop volumineuse.')}
  try{const v=JSON.parse(body||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))return v as Record<string,unknown>}catch{/* plus bas */}
  throw new HttpError(400,'bad_json','Requête illisible.');
}
/** Protection CSRF des actions admin : même règle que admin.ts (l'origine doit être l'hôte servi). */
function assertSameOrigin(req:IncomingMessage){
  const origin=req.headers.origin,host=req.headers['x-forwarded-host']??req.headers.host;
  let ok=false;
  try{ok=Boolean(origin&&host&&new URL(String(origin)).host===String(host))}catch{ok=false}
  if(!ok)throw new HttpError(403,'origin','Origine de la requête non autorisée.');
}

export type SupabaseAdminDeps={
  db:DataStore,
  adminEmail:string,
  userFrom:(req:IncomingMessage)=>User|null,
  requireAdmin:(req:IncomingMessage)=>User,
  now?:()=>Date,
};

export function createSupabaseAdmin(deps:SupabaseAdminDeps){
  const {db}=deps;
  const now=()=>deps.now?.()??new Date();

  // Une seule instance de admin.ts, dont on remplace les données avant chaque requête.
  let current=snapshotToData(EMPTY);
  const store:Store={get data(){return current.data},save(){},flush(){},day:k=>current.data.days[k]??=emptyDay()};
  const journal:JournalStore={get data(){return current.journal},save(){},flush(){}};
  const quotaFor=(u:User)=>{
    const s=current.data.settings,used=current.data.days[parisDay(now())]?.quota[u.id]??0;
    const unlimited=u.role==='admin'&&s.adminUnlimited,limit=u.dailyLimit??s.dailyLimit;
    return {limit:unlimited?null:limit,used,remaining:unlimited?null:Math.max(0,limit-used)};
  };
  const admin=createAdmin({store,journal,userFrom:deps.userFrom,requireAdmin:deps.requireAdmin,quotaFor,now:deps.now});
  const refresh=async()=>{current=snapshotToData(await db.admin.snapshot(null))};

  // Mesure d'audience : validation de admin.ts dans une instance à part, puis versement des compteurs dans la base.
  const metricsJournal=createJournal(null);
  const metrics=createAdmin({store:createStore(null),journal:metricsJournal,userFrom:deps.userFrom,requireAdmin:deps.requireAdmin,quotaFor:()=>({limit:null,used:0,remaining:null}),now:deps.now});
  async function flushMetrics(){
    const rows=Object.values(metricsJournal.data.days).flatMap(d=>d.analytics?analyticsRows(d.analytics):[]);
    metricsJournal.data.days={};
    if(rows.length)await db.journal.bumpAnalytics(rows).catch(e=>console.error('[alexandrie admin] audience',e instanceof Error?e.message:e));
  }

  const adminId=async()=>(await db.ensureAdmin(deps.adminEmail)).user.id;

  async function updateUser(req:IncomingMessage,id:string){
    assertSameOrigin(req);
    const body=await readJson(req);
    const patch:Record<string,unknown>={};
    if('status' in body){
      if(body.status!=='active'&&body.status!=='suspended'&&body.status!=='disabled')throw new HttpError(400,'bad_status','Statut invalide.');
      patch.status=body.status;
    }
    if('dailyLimit' in body){
      const v=body.dailyLimit;
      if(v!==null&&(typeof v!=='number'||!Number.isInteger(v)||v<0||v>1000))throw new HttpError(400,'bad_limit','Le quota doit être un nombre entier entre 0 et 1 000.');
      patch.dailyLimit=v;
    }
    if(typeof body.reason==='string')patch.reason=body.reason.trim().slice(0,200);
    await db.admin.updateUser(null,id,patch,await adminId());
    await refresh();
    const row=admin.listUsers(new URL('http://localhost/api/admin/users')).users.find(u=>u.id===id);
    if(!row)throw new HttpError(404,'not_found','Utilisateur introuvable.');
    return row;
  }

  async function updatePrefs(req:IncomingMessage){
    assertSameOrigin(req);
    const body=await readJson(req);
    const patch:Record<string,unknown>={};
    const intIn=(v:unknown,min:number,max:number,msg:string)=>{if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)throw new HttpError(400,'bad_pref',msg);return v};
    if('initialBudgetEur' in body){
      const v=body.initialBudgetEur;
      if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100_000)throw new HttpError(400,'bad_budget','Budget initial invalide.');
      patch.initialBudgetEur=Math.round(v*100)/100;
    }
    if('activityRetentionDays' in body)patch.activityRetentionDays=intIn(body.activityRetentionDays,7,3650,'La conservation du journal doit être comprise entre 7 et 3 650 jours.');
    if('analyticsRetentionDays' in body)patch.analyticsRetentionDays=intIn(body.analyticsRetentionDays,7,395,'La conservation de la mesure d’audience doit être comprise entre 7 et 395 jours (13 mois).');
    return db.admin.savePreferences(null,patch,await adminId());
  }

  async function handle(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
    const url=new URL(req.url??'/','http://localhost');
    const path=url.pathname,method=req.method??'GET';
    if(path==='/api/metrics'&&method==='POST'){
      const handled=await metrics.handle(req,res);
      await flushMetrics();
      return handled;
    }
    // Réglages du serveur, statistiques historiques et modèles : servis par api.ts.
    if(!path.startsWith('/api/admin/')||path==='/api/admin/settings'||path==='/api/admin/stats'||path==='/api/admin/models')return false;
    try{
      try{deps.requireAdmin(req)}
      catch(error){
        if(error instanceof HttpError&&(error.status===401||error.status===403))
          void db.journal.log('admin_denied',{detail:`${error.status} · ${path.replace(/\/users\/[^/]+$/,'/users/:id')}`});
        throw error;
      }
      if(path.startsWith('/api/admin/users/')&&method==='PATCH')return send(res,200,await updateUser(req,decodeURIComponent(path.slice('/api/admin/users/'.length)))),true;
      if(path==='/api/admin/preferences'&&method==='PUT')return send(res,200,await updatePrefs(req)),true;
      // Historique des demandes : lu directement dans la base (clé serveur), après la vérification de l'admin ci-dessus.
      if(path==='/api/admin/requests'&&method==='GET'){
        const page=Math.max(1,Math.min(10_000,Number(url.searchParams.get('page'))||1));
        const r=await db.requestLog.list({userId:url.searchParams.get('user')||null,q:url.searchParams.get('q')||null,page,pageSize:25});
        return send(res,200,{...r,page,pageSize:25}),true;
      }
      if(path==='/api/admin/request-retention'&&method==='GET')return send(res,200,{days:await db.requestLog.retention(null)}),true;
      if(path==='/api/admin/request-retention'&&method==='PUT'){
        assertSameOrigin(req);
        const v=(await readJson(req)).days;
        if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>3650)throw new HttpError(400,'bad_pref','La conservation des demandes doit être comprise entre 1 et 3 650 jours.');
        return send(res,200,{days:await db.requestLog.retention(v,await adminId())}),true;
      }
      if(method!=='GET')throw new HttpError(405,'method','Méthode non autorisée.');
      await refresh();
      const handled=await admin.handle(req,res);
      if(handled&&path==='/api/admin/export'&&res.statusCode===200)
        void db.journal.log('export',{actorId:await adminId().catch(()=>null),resource:'Export CSV',detail:url.searchParams.get('dataset')??''});
      return handled;
    }catch(error){
      if(res.headersSent){if(!res.writableEnded)res.end();return true}
      if(error instanceof HttpError||error instanceof DataError)return send(res,error.status,{error:error.message,code:error.code}),true;
      console.error('[alexandrie admin]',error instanceof Error?error.message:error);
      return send(res,500,{error:'Erreur interne du serveur.',code:'internal'}),true;
    }
  }

  return {handle,refresh};
}
export type SupabaseAdmin=ReturnType<typeof createSupabaseAdmin>;
