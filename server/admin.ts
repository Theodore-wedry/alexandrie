import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {HttpError} from './api.ts';
import {SESSION_COOKIE} from './auth.ts';
import {TIERS, type Settings, type Tier} from './config.ts';
import {parisDay, type Store, type User} from './store.ts';

/**
 * Espace « Analyse » : routes /api/admin/* (vue d’ensemble, étudiants, activité, IA, budget, analytics,
 * inscriptions, sécurité, paramètres, exports CSV), journal d’activité et mesure d’audience.
 *
 * Sécurité : chaque route admin appelle `requireAdmin`, qui relit le compte et son rôle côté serveur à chaque requête.
 * Confidentialité : aucune conversation n’est stockée ni lue ici. Le journal ne garde que des identifiants internes,
 * des dates et des compteurs : ni contenu de message, ni mot de passe, ni adresse IP, ni User-Agent.
 *
 * Sources et dates de début de collecte (affichées dans l’interface) :
 * - store (data/alexandrie.json) : comptes, requêtes par jour, par modèle et par étudiant, coûts — depuis le lancement du serveur.
 * - journal (data/admin-journal.json, ce fichier) : connexions volontaires, échecs, blocages, temps de réponse, heures,
 *   consommation détaillée par étudiant, actions admin — depuis `journal.since`.
 * - mesure d’audience (POST /api/metrics) : pages vues, appareil, navigateur, erreurs, lenteurs, parcours —
 *   agrégée par jour, depuis `journal.analyticsSince`.
 */

/* ——— Journal (data/admin-journal.json) ——— */

export type EventType=
  |'signup'|'login'|'login_failed'|'login_rate_limited'|'admin_denied'
  |'ai_success'|'ai_error'|'quota_reached'|'request_blocked'
  |'account_suspended'|'account_reactivated'|'account_disabled'|'quota_changed'|'settings_changed'|'budget_alert'|'export';
export type JournalEvent={id:number,at:number,day:string,type:EventType,userId?:string,actorId?:string,
  /** Ressource concernée par une action admin (ex. « Étudiant », « Réglage dailyLimit »). */
  resource?:string,before?:string,after?:string,detail?:string};
type Timing={sum:number,n:number};
type TierUsage={requests:number,input:number,output:number,cacheWrite:number,cacheRead:number,costUsd:number};
export type UserStats={tiers:Partial<Record<Tier,TierUsage>>,logins:number,activeDays:string[],firstActive:string|null};
export type DayAnalytics={
  visits:number,views:Record<string,number>,devices:Record<string,number>,browsers:Record<string,number>,
  errors:Record<string,Record<string,number>>,messages:Record<string,number>,
  perf:Record<string,{sum:number,n:number,slow:number}>,steps:Record<string,number>,
};
export type JournalDay={
  /** Réponses en échec (erreur de l’API, réponse interrompue par le serveur). */
  failed:number,
  failedByTier:Partial<Record<Tier,number>>,
  /** Échecs survenus avant toute réponse : absents des compteurs du store. */
  failedBeforeStream:number,
  blocked:Record<string,number>,
  hourly:number[],
  latency:Partial<Record<Tier,Timing>>,
  /** Étudiants ayant ouvert une session ce jour-là (connexion volontaire ou inscription). */
  logins:string[],
  loginCount:number,
  security:Record<string,number>,
  analytics?:DayAnalytics,
};
export type Journal={
  version:2,
  since:number,
  analyticsSince:number|null,
  nextId:number,
  events:JournalEvent[],
  days:Record<string,JournalDay>,
  users:Record<string,UserStats>,
  lastActive:Record<string,number>,
  /** Comptes désactivés (fermés) : en plus de `suspended`, pour distinguer les deux statuts. */
  disabled:string[],
  suspensions:Record<string,{at:number,by:string,reason:string}>,
  prefs:{initialBudgetEur:number,activityRetentionDays:number,analyticsRetentionDays:number},
  /** Seuils d’alerte budgétaire atteints, avec leur date. */
  alerts:Record<string,number>,
};
export type JournalStore={data:Journal,save:()=>void,flush:()=>void};

const MAX_EVENTS=50_000;
const emptyJournal=():Journal=>({version:2,since:Date.now(),analyticsSince:null,nextId:1,events:[],days:{},users:{},lastActive:{},disabled:[],suspensions:{},
  prefs:{initialBudgetEur:5,activityRetentionDays:365,analyticsRetentionDays:395},alerts:{}});
const emptyDay=():JournalDay=>({failed:0,failedByTier:{},failedBeforeStream:0,blocked:{},hourly:Array(24).fill(0),latency:{},logins:[],loginCount:0,security:{}});
const emptyAnalytics=():DayAnalytics=>({visits:0,views:{},devices:{},browsers:{},errors:{},messages:{},perf:{},steps:{}});
const emptyUserStats=():UserStats=>({tiers:{},logins:0,activeDays:[],firstActive:null});

/** `file` à null : en mémoire (tests). Même principe que le store : écritures regroupées et atomiques. */
export function createJournal(file:string|null):JournalStore{
  let data=emptyJournal();
  if(file){
    try{
      const raw=JSON.parse(readFileSync(file,'utf8')) as Partial<Journal>;
      data={...emptyJournal(),...raw,version:2,prefs:{...emptyJournal().prefs,...raw.prefs}};
      for(const d of Object.values(data.days))Object.assign(d,{...emptyDay(),...d});
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw new Error(`Journal illisible : ${file}`)}
  }
  let pending=false;
  const flush=()=>{
    pending=false;
    if(!file)return;
    // Fichier temporaire propre au processus ; un échec d’écriture est signalé, jamais fatal pour le serveur.
    try{
      mkdirSync(dirname(file),{recursive:true});
      const tmp=`${file}.${process.pid}.tmp`;
      writeFileSync(tmp,JSON.stringify(data),{mode:0o600});
      renameSync(tmp,file);
    }catch(error){console.error('[alexandrie admin] journal non enregistré :',error instanceof Error?error.message:error)}
  };
  return {get data(){return data},save(){if(!pending){pending=true;setImmediate(flush)}},flush};
}

/* ——— Outils ——— */

const DAY_RE=/^\d{4}-\d{2}-\d{2}$/;
export function shiftDay(day:string,n:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function daysBetween(from:string,to:string){const out:string[]=[];for(let d=from;d<=to&&out.length<400;d=shiftDay(d,1))out.push(d);return out}
const diffDays=(a:string,b:string)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86_400_000);
/** 0 = lundi … 6 = dimanche. */
const weekday=(day:string)=>(new Date(day+'T12:00:00Z').getUTCDay()+6)%7;
/** Lundi de la semaine du jour donné. */
const weekOf=(day:string)=>shiftDay(day,-weekday(day));
const hourFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'});
const parisHour=(ts:number)=>Number(hourFormat.format(ts))%24;
const round=(n:number,d=4)=>Math.round(n*10**d)/10**d;
const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
const inc=(o:Record<string,number>,k:string,n=1)=>{o[k]=(o[k]??0)+n};

function send(res:ServerResponse,status:number,data:unknown){
  res.statusCode=status;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Robots-Tag','noindex');
  res.end(JSON.stringify(data));
}

async function readJson(req:IncomingMessage,max=64_000):Promise<Record<string,unknown>>{
  if(!String(req.headers['content-type']??'').includes('application/json')&&!String(req.headers['content-type']??'').startsWith('text/plain'))
    throw new HttpError(415,'content_type','Format de requête non accepté.');
  let body='';
  for await(const chunk of req){body+=chunk;if(body.length>max)throw new HttpError(413,'too_large','Requête trop volumineuse.')}
  try{const v=JSON.parse(body||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))return v as Record<string,unknown>}catch{/* plus bas */}
  throw new HttpError(400,'bad_json','Requête illisible.');
}

/** Protection CSRF des actions admin : la requête doit venir de la même origine que la page. */
function assertSameOrigin(req:IncomingMessage){
  const origin=req.headers.origin,host=req.headers['x-forwarded-host']??req.headers.host;
  let ok=false;
  try{ok=Boolean(origin&&host&&new URL(origin).host===host)}catch{ok=false}
  if(!ok)throw new HttpError(403,'origin','Origine de la requête non autorisée.');
}

/* ——— Mesure d’audience : valeurs acceptées (tout le reste est ignoré) ——— */

const PAGES=['/','/decouvrir','/inscription','/connexion','/chat','/chat/:id','/abonnement','/work','/openmind','/lux','/memoire','/skills','/plugins',
  '/projets','/projets/:id','/parametres','/beta','/mentions-legales','/confidentialite','/contact'];
const SETTINGS_SECTIONS=['general','personnalisation','compte','abonnement','utilisation','donnees','raccourcis','a-propos'];
/** Chemin sans paramètres ni identifiants : jamais d’identifiant de conversation, d’email ou de texte libre. */
export function normalizePath(raw:unknown){
  if(typeof raw!=='string')return null;
  const p=raw.split(/[?#]/)[0].replace(/\/+$/,'')||'/';
  if(p.startsWith('/analyse'))return null;
  if(/^\/chat\/[^/]+$/.test(p))return '/chat/:id';
  if(/^\/projets\/[^/]+$/.test(p))return '/projets/:id';
  const settings=/^\/parametres(?:\/([^/]+))?$/.exec(p);
  if(settings)return settings[1]&&SETTINGS_SECTIONS.includes(settings[1])?`/parametres/${settings[1]}`:'/parametres';
  return PAGES.includes(p)?p:'/autre';
}
const DEVICES=['desktop','mobile','tablet'];
const BROWSERS=['safari','chrome','firefox','edge','other'];
const STEPS=['arrive','signup_view'];
const ERROR_KINDS=['js','resource'];
/** Retire d’un message d’erreur tout ce qui pourrait être personnel. */
export function scrubMessage(raw:unknown){
  if(typeof raw!=='string')return 'Erreur inconnue';
  return raw.slice(0,300)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g,'[email]')
    .replace(/https?:\/\/\S+/g,'[url]')
    .replace(/(["'«“]).*?(["'»”])/g,'"…"')
    .replace(/\d{3,}/g,'#')
    .slice(0,140).trim()||'Erreur inconnue';
}

/** Limiteur en mémoire pour /api/metrics (l’adresse IP n’est jamais écrite). */
const buckets=new Map<string,{n:number,reset:number}>();
function allow(key:string,max:number,windowMs:number){
  const now=Date.now(),b=buckets.get(key);
  if(!b||b.reset<now){buckets.set(key,{n:1,reset:now+windowMs});return true}
  return ++b.n<=max;
}
setInterval(()=>{const now=Date.now();for(const [k,b] of buckets)if(b.reset<now)buckets.delete(k)},60_000).unref();

export type AdminDeps={
  store:Store,
  journal:JournalStore,
  userFrom:(req:IncomingMessage)=>User|null,
  requireAdmin:(req:IncomingMessage)=>User,
  quotaFor:(user:User)=>{limit:number|null,used:number,remaining:number|null},
  now?:()=>Date,
};

export function createAdmin(deps:AdminDeps){
  const {store,journal}=deps;
  const now=()=>deps.now?.()??new Date();
  const today=()=>parisDay(now());
  const s=()=>store.data.settings as Settings&Partial<Record<'sonnetEnabled'|'haikuBudgetEur'|'sonnetBudgetEur'|'defaultTier',unknown>>;
  const eur=(usd:number)=>usd*s().eurPerUsd;
  const jday=(day:string)=>journal.data.days[day]??=emptyDay();
  const usersById=()=>new Map(store.data.users.map(u=>[u.id,u]));
  const students=()=>store.data.users.filter(u=>u.role==='student');
  const label=(u:User|undefined)=>u?(u.name?`${u.name} · ${u.email}`:u.email):'Compte supprimé';
  const ustats=(id:string)=>journal.data.users[id]??=emptyUserStats();

  /* Reprise des données déjà présentes dans le store (vraies requêtes, jamais d’estimation). */
  if(!Object.keys(journal.data.users).length&&store.data.log.length){
    for(const l of store.data.log){
      const u=ustats(l.userId),t=u.tiers[l.tier]??={requests:0,input:0,output:0,cacheWrite:0,cacheRead:0,costUsd:0};
      t.requests++;t.input+=l.inputTokens;t.output+=l.outputTokens;t.cacheWrite+=l.cacheWriteTokens;t.cacheRead+=l.cacheReadTokens;t.costUsd+=l.costUsd;
    }
    journal.save();
  }

  function log(type:EventType,o:Omit<JournalEvent,'id'|'at'|'day'|'type'>={}){
    const at=now().getTime();
    const j=journal.data;
    j.events.push({id:j.nextId++,at,day:parisDay(new Date(at)),type,...o});
    if(j.events.length>MAX_EVENTS)j.events.splice(0,j.events.length-MAX_EVENTS);
    journal.save();
  }

  function markActive(userId:string,at:number){
    const day=parisDay(new Date(at)),u=ustats(userId);
    journal.data.lastActive[userId]=Math.max(journal.data.lastActive[userId]??0,at);
    if(!u.activeDays.includes(day)){u.activeDays.push(day);u.activeDays.sort()}
    u.firstActive??=day;
  }

  /** RGPD : conservation limitée et anonymisation des comptes supprimés. */
  function purge(){
    const p=journal.data.prefs,t=today();
    const eventsLimit=shiftDay(t,-p.activityRetentionDays),analyticsLimit=shiftDay(t,-p.analyticsRetentionDays);
    const known=new Set(store.data.users.map(u=>u.id));
    journal.data.events=journal.data.events.filter(e=>e.day>=eventsLimit).map(e=>{
      if(e.userId&&!known.has(e.userId)){const {userId:_u,...rest}=e;return rest}
      return e;
    });
    for(const [day,d] of Object.entries(journal.data.days)){
      if(day<eventsLimit){d.logins=[]}
      if(day<analyticsLimit)delete d.analytics;
      d.logins=d.logins.filter(id=>known.has(id));
    }
    for(const id of Object.keys(journal.data.users))if(!known.has(id)){delete journal.data.users[id];delete journal.data.lastActive[id];delete journal.data.suspensions[id]}
    journal.data.disabled=journal.data.disabled.filter(id=>known.has(id));
    journal.save();
  }
  purge();
  setInterval(purge,6*3600_000).unref();

  /* ——— Statut des comptes ——— */
  const statusOf=(u:User):'active'|'suspended'|'disabled'=>journal.data.disabled.includes(u.id)?'disabled':u.suspended?'suspended':'active';

  /* ——— Agrégats ——— */
  const spentEur=()=>eur(store.data.totals.costUsd);
  const usedPct=()=>{const b=journal.data.prefs.initialBudgetEur;return b>0?spentEur()/b:spentEur()>0?1:0};

  /** Alerte à 50, 80 et 95 % du budget initial : une seule fois par seuil, réarmée si le budget augmente. */
  function checkAlerts(){
    const pct=usedPct()*100;
    for(const t of [50,80,95]){
      const key=String(t);
      if(pct>=t&&!journal.data.alerts[key]){
        journal.data.alerts[key]=now().getTime();
        log('budget_alert',{detail:`${t} % du budget consommé (${spentEur().toFixed(2)} € sur ${journal.data.prefs.initialBudgetEur} €)`});
      }else if(pct<t&&journal.data.alerts[key]){delete journal.data.alerts[key];journal.save()}
    }
  }
  const alerts=()=>[50,80,95].map(t=>({threshold:t,reached:Boolean(journal.data.alerts[String(t)]),reachedAt:journal.data.alerts[String(t)]?parisDay(new Date(journal.data.alerts[String(t)])):null}));

  const requestsOn=(day:string,userId:string)=>store.data.days[day]?.quota[userId]??0;
  /** Jours actifs d’un étudiant : au moins une requête IA ou une connexion. */
  function activeDaysOf(id:string){
    const set=new Set(ustats(id).activeDays);
    for(const [day,d] of Object.entries(store.data.days))if((d.quota[id]??0)>0)set.add(day);
    return [...set].sort();
  }
  function activeOn(days:string[],only?:Set<string>){
    const ids=new Set<string>();
    for(const d of days){
      for(const [u,n] of Object.entries(store.data.days[d]?.quota??{}))if(n>0)ids.add(u);
      for(const u of journal.data.days[d]?.logins??[])ids.add(u);
    }
    if(only)for(const id of [...ids])if(!only.has(id))ids.delete(id);
    return ids;
  }
  const lastDays=(n:number)=>daysBetween(shiftDay(today(),-(n-1)),today());
  const costOn=(days:string[])=>eur(sum(days.map(d=>store.data.days[d]?.costUsd??0)));
  const reqOn=(days:string[])=>sum(days.map(d=>store.data.days[d]?.requests??0));
  const failedOn=(days:string[])=>sum(days.map(d=>journal.data.days[d]?.failed??0));
  const blockedOn=(days:string[],reason?:string)=>sum(days.map(d=>sum(Object.entries(journal.data.days[d]?.blocked??{}).map(([r,c])=>!reason||r===reason?c:0))));
  const lastActiveOf=(u:User)=>{
    const lastLog=[...store.data.log].reverse().find(l=>l.userId===u.id)?.at??0;
    return Math.max(journal.data.lastActive[u.id]??0,lastLog)||null;
  };
  const studentIds=()=>new Set(students().map(u=>u.id));

  function sources(){
    const firstStoreDay=Object.keys(store.data.days).sort()[0]??null;
    const firstUser=store.data.users.reduce((m,u)=>Math.min(m,u.createdAt),Infinity);
    return {
      /** Comptes et requêtes (store). */
      store:[firstStoreDay,Number.isFinite(firstUser)?parisDay(new Date(firstUser)):null].filter((d):d is string=>Boolean(d)).sort()[0]??null,
      /** Connexions, heures, temps de réponse, échecs, détail par étudiant. */
      journal:parisDay(new Date(journal.data.since)),
      /** Mesure d’audience. */
      analytics:journal.data.analyticsSince?parisDay(new Date(journal.data.analyticsSince)):null,
    };
  }

  function series(days:string[]){
    const signups=new Map<string,number>();
    for(const u of students()){const d=parisDay(new Date(u.createdAt));signups.set(d,(signups.get(d)??0)+1)}
    const only=studentIds();
    return days.map(day=>{
      const d=store.data.days[day];
      return {
        day,signups:signups.get(day)??0,requests:d?.requests??0,failed:journal.data.days[day]?.failed??0,
        blocked:blockedOn([day]),active:activeOn([day],only).size,costEur:round(eur(d?.costUsd??0)),
        models:Object.fromEntries(TIERS.map(t=>[t,d?.tiers[t]?.requests??0])) as Record<Tier,number>,
        logins:journal.data.days[day]?.loginCount??0,
      };
    });
  }
  /** null : l’heure n’était pas encore collectée sur cette période (requêtes antérieures au journal). */
  function hourly(days:string[]){
    const known=days.filter(d=>journal.data.days[d]);
    const counted=sum(known.map(d=>sum(journal.data.days[d].hourly)));
    if(!counted&&reqOn(days)>0)return null;
    const out=Array(24).fill(0) as number[];
    for(const d of known)journal.data.days[d].hourly.forEach((n,h)=>out[h]+=n);
    return out;
  }
  /** Carte de chaleur : 7 jours (lundi → dimanche) × 24 heures, heure de Paris. */
  function heatmap(days:string[]){
    if(hourly(days)===null)return null;
    const grid=Array.from({length:7},()=>Array(24).fill(0) as number[]);
    for(const d of days){const j=journal.data.days[d];if(j)j.hourly.forEach((n,h)=>grid[weekday(d)][h]+=n)}
    return grid;
  }

  function parseRange(url:URL){
    const t=today();
    let from=url.searchParams.get('from')??shiftDay(t,-29),to=url.searchParams.get('to')??t;
    if(!DAY_RE.test(from)||!DAY_RE.test(to))throw new HttpError(400,'bad_range','Période invalide.');
    if(to>t)to=t;
    if(from>to)[from,to]=[to,from];
    if(daysBetween(from,to).length>=400)from=shiftDay(to,-399);
    return daysBetween(from,to);
  }

  /** Taux de retour par cohorte d’inscription. Une cohorte n’entre dans un taux que si elle a atteint la durée nécessaire. */
  function retention(){
    const t=today();
    const rows=students().map(u=>({signup:parisDay(new Date(u.createdAt)),days:activeDaysOf(u.id)}));
    const returned=(r:typeof rows[number],a:number,b:number)=>r.days.some(d=>{const k=diffDays(r.signup,d);return k>=a&&k<=b});
    const eligible7=rows.filter(r=>diffDays(r.signup,t)>=7),eligible30=rows.filter(r=>diffDays(r.signup,t)>=30);
    const last4=new Set([0,1,2,3].map(i=>weekOf(shiftDay(t,-7*i))));
    const regular=rows.filter(r=>new Set(r.days.map(weekOf).filter(w=>last4.has(w))).size>=3).length;
    const cohorts=new Map<string,typeof rows>();
    for(const r of rows){const w=weekOf(r.signup);cohorts.set(w,[...(cohorts.get(w)??[]),r])}
    return {
      d7:eligible7.length?{rate:round(eligible7.filter(r=>returned(r,1,7)).length/eligible7.length),eligible:eligible7.length}:null,
      d30:eligible30.length?{rate:round(eligible30.filter(r=>returned(r,8,30)).length/eligible30.length),eligible:eligible30.length}:null,
      regular,
      cohorts:[...cohorts].sort((a,b)=>a[0].localeCompare(b[0])).slice(-12).map(([week,rs])=>{
        const ok7=diffDays(shiftDay(week,6),t)>=7,ok30=diffDays(shiftDay(week,6),t)>=30;
        return {week,size:rs.length,
          d7:ok7?round(rs.filter(r=>returned(r,1,7)).length/rs.length):null,
          d30:ok30?round(rs.filter(r=>returned(r,8,30)).length/rs.length):null};
      }),
    };
  }

  /** Prévision d’épuisement : moyenne quotidienne récente. Pas de prévision sans au moins 3 jours de dépenses. */
  function forecast(){
    const remaining=Math.max(0,journal.data.prefs.initialBudgetEur-spentEur());
    const one=(n:number)=>{
      const days=lastDays(n),withSpend=days.filter(d=>(store.data.days[d]?.costUsd??0)>0).length;
      const known=days.filter(d=>d>=(sources().store??today())).length;
      const avg=known?costOn(days.filter(d=>d>=(sources().store??today())))/known:0;
      if(withSpend<3||avg<=0)return {window:n,avgPerDayEur:round(avg),daysLeft:null,date:null,reliable:false};
      const daysLeft=Math.floor(remaining/avg);
      return {window:n,avgPerDayEur:round(avg),daysLeft,date:shiftDay(today(),daysLeft),reliable:known>=Math.min(n,7)};
    };
    return {remainingEur:round(remaining),last7:one(7),last30:one(30)};
  }

  /* ——— Lectures (une fonction par écran : remplaçables par un autre stockage) ——— */

  function overview(days:string[]){
    checkAlerts();
    const st=students(),only=studentIds();
    const created=(n:number)=>{const since=shiftDay(today(),-(n-1));return st.filter(u=>parisDay(new Date(u.createdAt))>=since).length};
    const active30=activeOn(lastDays(30),only);
    const budget=journal.data.prefs.initialBudgetEur;
    const atQuota=st.filter(u=>{const q=deps.quotaFor(u);return q.limit!==null&&q.remaining===0}).length;
    const ret=retention();
    const periodModels=Object.fromEntries(TIERS.map(t=>[t,sum(days.map(d=>store.data.days[d]?.tiers[t]?.requests??0))]));
    return {
      generatedAt:now().toISOString(),
      sources:sources(),collectedSince:sources().store,
      users:{total:st.length,newToday:created(1),new7:created(7),new30:created(30),
        activeToday:activeOn([today()],only).size,active7:activeOn(lastDays(7),only).size,active30:active30.size,
        inactive30:st.length-active30.size,retention7:ret.d7,retention30:ret.d30,atQuotaToday:atQuota},
      requests:{
        total:store.data.totals.requests,today:reqOn([today()]),last7:reqOn(lastDays(7)),last30:reqOn(lastDays(30)),period:reqOn(days),
        failed:failedOn(Object.keys(journal.data.days)),blocked:blockedOn(Object.keys(journal.data.days)),
        avgPerUser:st.length?round(store.data.totals.requests/st.length,2):0,
        models:Object.fromEntries(TIERS.map(t=>[t,store.data.tiers[t].requests])),periodModels,
      },
      cost:{totalEur:round(spentEur()),todayEur:round(costOn([today()])),last7Eur:round(costOn(lastDays(7))),last30Eur:round(costOn(lastDays(30))),periodEur:round(costOn(days)),
        budgetEur:budget,capEur:s().budgetEur,remainingEur:round(Math.max(0,budget-spentEur())),usedPct:round(usedPct()),
        avgPerRequestEur:store.data.totals.requests?round(spentEur()/store.data.totals.requests,5):0,
        avgPerStudentEur:st.length?round(spentEur()/st.length):0},
      forecast:forecast(),
      series:series(days),
      hourly:hourly(days),
      alerts:alerts(),
    };
  }

  function userCostUsd(id:string){return sum(Object.values(ustats(id).tiers).map(t=>t?.costUsd??0))}
  function userRow(u:User){
    const q=deps.quotaFor(u);
    const total=sum(Object.values(store.data.days).map(d=>d.quota[u.id]??0));
    const [first,...rest]=u.name.trim().split(/\s+/);
    return {
      id:u.id,name:u.name,firstName:first??'',lastName:rest.join(' '),email:u.email,role:u.role,status:statusOf(u),
      createdAt:u.createdAt,lastActiveAt:lastActiveOf(u),
      totalRequests:total,todayRequests:requestsOn(today(),u.id),activeDays:activeDaysOf(u.id).length,
      dailyLimit:q.limit,customLimit:typeof u.dailyLimit==='number'?u.dailyLimit:null,remainingToday:q.remaining,
      costEur:round(eur(userCostUsd(u.id))),
      suspendedAt:journal.data.suspensions[u.id]?.at??null,suspensionReason:journal.data.suspensions[u.id]?.reason||null,
    };
  }

  function listUsers(url:URL){
    const q=(url.searchParams.get('q')??'').trim().toLowerCase();
    const status=url.searchParams.get('status')??'';
    const sort=url.searchParams.get('sort')??'recent';
    const activeSince=shiftDay(today(),-29);
    let rows=store.data.users.map(userRow);
    if(q)rows=rows.filter(r=>r.email.toLowerCase().includes(q)||r.name.toLowerCase().includes(q)||r.id.startsWith(q));
    const lastDay=(r:typeof rows[number])=>r.lastActiveAt?parisDay(new Date(r.lastActiveAt)):null;
    if(status==='at_quota')rows=rows.filter(r=>r.remainingToday===0);
    else if(status==='admin')rows=rows.filter(r=>r.role==='admin');
    else if(status==='recently_active')rows=rows.filter(r=>(lastDay(r)??'')>=activeSince);
    else if(status==='inactive')rows=rows.filter(r=>(lastDay(r)??'')<activeSince);
    else if(status)rows=rows.filter(r=>r.status===status);
    const by:Record<string,(a:typeof rows[number],b:typeof rows[number])=>number>={
      recent:(a,b)=>b.createdAt-a.createdAt,
      oldest:(a,b)=>a.createdAt-b.createdAt,
      active:(a,b)=>(b.lastActiveAt??0)-(a.lastActiveAt??0),
      requests:(a,b)=>b.totalRequests-a.totalRequests,
      cost:(a,b)=>b.costEur-a.costEur,
      today:(a,b)=>b.todayRequests-a.todayRequests,
    };
    rows.sort(by[sort]??by.recent);
    return {users:rows};
  }

  function getUser(id:string){
    const u=store.data.users.find(x=>x.id===id);
    if(!u)throw new HttpError(404,'not_found','Utilisateur introuvable.');
    const days=lastDays(90),t=today();
    const cost=new Map<string,number>();
    for(const l of store.data.log)if(l.userId===id)cost.set(l.day,(cost.get(l.day)??0)+l.costUsd);
    const st=ustats(id),users=usersById(),row=userRow(u);
    const active=activeDaysOf(id);
    const weeks=Math.max(1,Math.ceil((diffDays(parisDay(new Date(u.createdAt)),t)+1)/7));
    const tokens=Object.values(st.tiers).reduce((a,x)=>({input:a.input+(x?.input??0),output:a.output+(x?.output??0),cache:a.cache+(x?.cacheRead??0)+(x?.cacheWrite??0)}),{input:0,output:0,cache:0});
    const detailed=sum(Object.values(st.tiers).map(x=>x?.requests??0));
    return {
      user:row,
      activity:{
        week:sum(lastDays(7).map(d=>requestsOn(d,id))),month:sum(lastDays(30).map(d=>requestsOn(d,id))),
        activeDays:active.length,logins:st.logins,loginsSince:sources().journal,
        activeDaysPerWeek:round(active.length/weeks,2),requestsPerActiveDay:active.length?round(row.totalRequests/active.length,2):0,
        lastRequestAt:[...store.data.log].reverse().find(l=>l.userId===id)?.at??null,
      },
      consumption:{
        byModel:TIERS.map(m=>({model:m,requests:st.tiers[m]?.requests??0,inputTokens:st.tiers[m]?.input??0,outputTokens:st.tiers[m]?.output??0,costEur:round(eur(st.tiers[m]?.costUsd??0))})),
        tokens,costEur:row.costEur,avgCostEur:detailed?round(row.costEur/detailed,5):0,detailedRequests:detailed,
      },
      series:days.map(day=>({day,requests:requestsOn(day,id),costEur:round(eur(cost.get(day)??0))})),
      // Seulement des métadonnées : jamais le contenu des conversations.
      events:journal.data.events.filter(e=>e.userId===id).slice(-50).reverse().map(e=>eventView(e,users)),
    };
  }

  async function updateUser(req:IncomingMessage,admin:User,id:string){
    assertSameOrigin(req);
    const body=await readJson(req);
    const u=store.data.users.find(x=>x.id===id);
    if(!u)throw new HttpError(404,'not_found','Utilisateur introuvable.');
    const reason=typeof body.reason==='string'?body.reason.trim().slice(0,200):'';
    if('status' in body){
      const status=body.status;
      if(status!=='active'&&status!=='suspended'&&status!=='disabled')throw new HttpError(400,'bad_status','Statut invalide.');
      if(u.id===admin.id&&status!=='active')throw new HttpError(400,'self','Tu ne peux pas suspendre ton propre compte.');
      const before=statusOf(u);
      if(before!==status){
        u.suspended=status!=='active';
        journal.data.disabled=journal.data.disabled.filter(x=>x!==u.id);
        if(status==='disabled')journal.data.disabled.push(u.id);
        if(status==='active')delete journal.data.suspensions[u.id];
        else{
          journal.data.suspensions[u.id]={at:now().getTime(),by:admin.id,reason};
          // Déconnexion immédiate de toutes ses sessions.
          for(const [token,session] of Object.entries(store.data.sessions))if(session.userId===u.id)delete store.data.sessions[token];
        }
        log(status==='active'?'account_reactivated':status==='suspended'?'account_suspended':'account_disabled',
          {userId:u.id,actorId:admin.id,resource:'Compte utilisateur',before,after:status,detail:reason||undefined});
      }
    }
    if('dailyLimit' in body){
      const v=body.dailyLimit;
      if(v!==null&&(typeof v!=='number'||!Number.isInteger(v)||v<0||v>1000))throw new HttpError(400,'bad_limit','Le quota doit être un nombre entier entre 0 et 1 000.');
      const before=typeof u.dailyLimit==='number'?u.dailyLimit:null;
      if(before!==v){
        if(v===null)delete u.dailyLimit;else u.dailyLimit=v;
        log('quota_changed',{userId:u.id,actorId:admin.id,resource:'Quota individuel',
          before:before===null?`par défaut (${s().dailyLimit})`:String(before),after:v===null?`par défaut (${s().dailyLimit})`:String(v)});
      }
    }
    store.save();journal.save();
    return userRow(u);
  }

  function aiUsage(days:string[]){
    const byModel=TIERS.map(t=>{
      let requests=0,input=0,output=0,cacheRead=0,cacheWrite=0,costUsd=0,errors=0;const lat:Timing={sum:0,n:0};
      for(const d of days){
        const x=store.data.days[d]?.tiers[t];
        if(x){requests+=x.requests;input+=x.inputTokens;cacheRead+=x.cacheReadTokens;cacheWrite+=x.cacheWriteTokens;output+=x.outputTokens;costUsd+=x.costUsd}
        const j=journal.data.days[d];
        if(j){errors+=j.failedByTier[t]??0;const l=j.latency[t];if(l){lat.sum+=l.sum;lat.n+=l.n}}
      }
      return {model:t,requests,inputTokens:input,outputTokens:output,cacheReadTokens:cacheRead,cacheWriteTokens:cacheWrite,errors,
        avgLatencyMs:lat.n?Math.round(lat.sum/lat.n):null,costEur:round(eur(costUsd)),avgCostEur:requests?round(eur(costUsd)/requests,5):0};
    });
    const requests=sum(byModel.map(m=>m.requests));
    const errors=failedOn(days);
    const attempts=requests+sum(days.map(d=>journal.data.days[d]?.failedBeforeStream??0));
    const costEur=sum(byModel.map(m=>m.costEur));
    const per=new Map<string,number>();
    for(const d of days)for(const [u,n] of Object.entries(store.data.days[d]?.quota??{}))if(n>0)per.set(u,(per.get(u)??0)+n);
    const users=usersById();
    const topUsers=[...per].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([id,n])=>{const u=users.get(id);return {id,name:u?.name??'',email:u?.email??'Compte supprimé',requests:n,costEur:round(eur(userCostUsd(id)))}});
    return {
      totals:{requests,inputTokens:sum(byModel.map(m=>m.inputTokens)),outputTokens:sum(byModel.map(m=>m.outputTokens)),
        cacheTokens:sum(byModel.map(m=>m.cacheReadTokens+m.cacheWriteTokens)),errors,errorRate:attempts?round(errors/attempts):0,avgCostEur:requests?round(costEur/requests,5):0,costEur:round(costEur)},
      byModel,series:series(days),hourly:hourly(days),topUsers,
      latencyCollected:byModel.every(m=>!m.requests||m.avgLatencyMs!==null),
      sources:sources(),
    };
  }

  function budget(days:string[]){
    checkAlerts();
    const st=s(),initial=journal.data.prefs.initialBudgetEur;
    const caps:Record<Tier,number|null>={haiku:typeof st.haikuBudgetEur==='number'?st.haikuBudgetEur:null,sonnet:typeof st.sonnetBudgetEur==='number'?st.sonnetBudgetEur:null,opus:st.opusBudgetEur};
    const before=sum(Object.keys(store.data.days).filter(d=>d<days[0]).map(d=>store.data.days[d].costUsd));
    let cumul=eur(before);
    const users=usersById();
    const perStudent=Object.entries(journal.data.users).map(([id,x])=>{
      const tiers=Object.entries(x.tiers) as [Tier,TierUsage][];
      const requests=sum(tiers.map(([,v])=>v.requests)),cost=eur(sum(tiers.map(([,v])=>v.costUsd)));
      const u=users.get(id);
      return {id,name:u?.name??'',email:u?.email??'Compte supprimé',requests,costEur:round(cost),avgCostEur:requests?round(cost/requests,5):0,
        tokens:sum(tiers.map(([,v])=>v.input+v.output+v.cacheRead+v.cacheWrite)),models:tiers.filter(([,v])=>v.requests>0).map(([t])=>t)};
    }).filter(r=>r.requests>0).sort((a,b)=>b.costEur-a.costEur).slice(0,50);
    return {
      budgetEur:initial,capEur:st.budgetEur,eurPerUsd:st.eurPerUsd,
      spentEur:round(spentEur()),remainingEur:round(Math.max(0,initial-spentEur())),usedPct:round(usedPct()),
      todayEur:round(costOn([today()])),last7Eur:round(costOn(lastDays(7))),last30Eur:round(costOn(lastDays(30))),periodEur:round(costOn(days)),
      avgPerStudentEur:students().length?round(spentEur()/students().length):0,
      avgPerRequestEur:store.data.totals.requests?round(spentEur()/store.data.totals.requests,5):0,
      byModel:TIERS.map(t=>{const x=store.data.tiers[t],c=eur(x.costUsd);return {model:t,requests:x.requests,inputTokens:x.inputTokens,outputTokens:x.outputTokens,
        cacheReadTokens:x.cacheReadTokens,cacheWriteTokens:x.cacheWriteTokens,costEur:round(c),avgCostEur:x.requests?round(c/x.requests,5):0,
        budgetPct:initial>0?round(c/initial):0,capEur:caps[t]}}),
      series:days.map(day=>{const c=eur(store.data.days[day]?.costUsd??0);cumul+=c;
        return {day,costEur:round(c),cumulativeEur:round(cumul),models:Object.fromEntries(TIERS.map(t=>[t,round(eur(store.data.days[day]?.tiers[t]?.costUsd??0))]))}}),
      perStudent,perStudentSince:sources().journal,
      forecast:forecast(),
      alerts:alerts(),
      blocked:spentEur()>=st.budgetEur,
    };
  }

  /** Activité : connexions, fréquence, heures, fidélisation, inactifs. */
  function activity(days:string[]){
    const st=students(),only=studentIds(),t=today();
    const logins=sum(days.map(d=>journal.data.days[d]?.loginCount??0));
    const lastLogin=[...journal.data.events].reverse().find(e=>e.type==='login')?.at??null;
    const activeIds=activeOn(days,only);
    const perStudentDays=st.map(u=>activeDaysOf(u.id).filter(d=>days.includes(d)).length).filter(n=>n>0);
    const activeStudentDays=sum(perStudentDays);
    const weeks=Math.max(1,days.length/7);
    const weekly=new Map<string,{requests:number,active:Set<string>,logins:number}>();
    for(const d of days){
      const w=weekOf(d),x=weekly.get(w)??{requests:0,active:new Set<string>(),logins:0};
      x.requests+=store.data.days[d]?.requests??0;x.logins+=journal.data.days[d]?.loginCount??0;
      for(const id of activeOn([d],only))x.active.add(id);
      weekly.set(w,x);
    }
    const inactive=(n:number)=>st.map(u=>({u,last:lastActiveOf(u)})).filter(({u,last})=>{
      const ref=last?parisDay(new Date(last)):parisDay(new Date(u.createdAt));
      return diffDays(ref,t)>=n;
    }).map(({u,last})=>({id:u.id,name:u.name,email:u.email,createdAt:u.createdAt,lastActiveAt:last,status:statusOf(u)}));
    return {
      sources:sources(),
      logins:{total:sum(Object.values(journal.data.days).map(d=>d.loginCount)),period:logins,perDay:round(logins/days.length,2),lastAt:lastLogin,
        uniqueUsers:new Set(days.flatMap(d=>journal.data.days[d]?.logins??[]).filter(id=>only.has(id))).size},
      frequency:{
        activeStudents:activeIds.size,
        activeDaysPerStudent:perStudentDays.length?round(activeStudentDays/perStudentDays.length,2):0,
        activeDaysPerWeek:perStudentDays.length?round(activeStudentDays/perStudentDays.length/weeks,2):0,
        requestsPerActiveDay:activeStudentDays?round(reqOn(days)/activeStudentDays,2):0,
      },
      weekly:[...weekly].map(([week,x])=>({week,requests:x.requests,active:x.active.size,logins:x.logins})),
      series:series(days),
      heatmap:heatmap(days),
      retention:retention(),
      inactive:{d7:inactive(7),d14:inactive(14),d30:inactive(30)},
    };
  }

  function signups(days:string[]){
    const st=[...students()].sort((a,b)=>a.createdAt-b.createdAt);
    const ser=series(days);
    const before=st.filter(u=>parisDay(new Date(u.createdAt))<days[0]).length;
    let total=before;
    return {
      total:st.length,period:sum(ser.map(d=>d.signups)),
      series:ser.map(d=>{total+=d.signups;return {day:d.day,signups:d.signups,total}}),
      recent:[...st].reverse().slice(0,25).map(u=>({id:u.id,name:u.name,email:u.email,createdAt:u.createdAt,status:statusOf(u),totalRequests:sum(Object.values(store.data.days).map(d=>d.quota[u.id]??0))})),
      sources:sources(),
    };
  }

  function limits(){
    const st=s(),t=today();
    const users=store.data.users;
    return {
      dailyLimit:st.dailyLimit,adminUnlimited:st.adminUnlimited,
      overrides:users.filter(u=>typeof u.dailyLimit==='number').map(u=>({id:u.id,name:u.name,email:u.email,dailyLimit:u.dailyLimit as number})),
      reachedToday:users.map(u=>({u,q:deps.quotaFor(u)})).filter(x=>x.q.limit!==null&&x.q.remaining===0).map(({u,q})=>({id:u.id,name:u.name,email:u.email,used:requestsOn(t,u.id),limit:q.limit as number})),
      blocked:{
        today:blockedOn([t]),last7:blockedOn(lastDays(7)),last30:blockedOn(lastDays(30)),
        byReason:Object.values(journal.data.days).reduce<Record<string,number>>((acc,d)=>{for(const [r,n] of Object.entries(d.blocked))inc(acc,r,n);return acc},{}),
      },
    };
  }

  function security(days:string[]){
    const users=usersById();
    const per=(k:string)=>sum(days.map(d=>journal.data.days[d]?.security[k]??0));
    const suspended=store.data.users.filter(u=>statusOf(u)!=='active').map(u=>({...userRow(u),suspendedBy:journal.data.suspensions[u.id]?label(users.get(journal.data.suspensions[u.id].by)):null}));
    const adminTypes:EventType[]=['account_suspended','account_reactivated','account_disabled','quota_changed','settings_changed','export'];
    return {
      sources:sources(),
      counts:{loginFailed:per('login_failed'),rateLimited:per('login_rate_limited'),adminDenied:per('admin_denied')},
      series:days.map(day=>({day,loginFailed:journal.data.days[day]?.security.login_failed??0,adminDenied:journal.data.days[day]?.security.admin_denied??0,rateLimited:journal.data.days[day]?.security.login_rate_limited??0})),
      recent:journal.data.events.filter(e=>['login_failed','login_rate_limited','admin_denied'].includes(e.type)).slice(-50).reverse().map(e=>eventView(e,users)),
      suspended,
      adminLog:journal.data.events.filter(e=>adminTypes.includes(e.type)).slice(-100).reverse().map(e=>eventView(e,users)),
    };
  }

  /** Mesure d’audience agrégée. Les étapes 3 à 6 du parcours viennent des comptes (données serveur). */
  function analytics(days:string[]){
    const agg=emptyAnalytics();
    const viewsByDay:{day:string,views:number}[]=[];
    for(const d of days){
      const a=journal.data.days[d]?.analytics;
      viewsByDay.push({day:d,views:a?sum(Object.values(a.views)):0});
      if(!a)continue;
      agg.visits+=a.visits;
      for(const [k,v] of Object.entries(a.views))inc(agg.views,k,v);
      for(const [k,v] of Object.entries(a.devices))inc(agg.devices,k,v);
      for(const [k,v] of Object.entries(a.browsers))inc(agg.browsers,k,v);
      for(const [k,v] of Object.entries(a.steps))inc(agg.steps,k,v);
      for(const [k,v] of Object.entries(a.messages))inc(agg.messages,k,v);
      for(const [p,e] of Object.entries(a.errors)){agg.errors[p]??={};for(const [k,v] of Object.entries(e))inc(agg.errors[p],k,v)}
      for(const [p,x] of Object.entries(a.perf)){const y=agg.perf[p]??={sum:0,n:0,slow:0};y.sum+=x.sum;y.n+=x.n;y.slow+=x.slow}
    }
    const since=sources().analytics;
    const cohort=students().filter(u=>days.includes(parisDay(new Date(u.createdAt))));
    const firstSession=cohort.filter(u=>ustats(u.id).logins>0||ustats(u.id).activeDays.length>0||requestsOfUser(u.id)>0).length;
    const firstRequest=cohort.filter(u=>requestsOfUser(u.id)>0).length;
    const returned=cohort.filter(u=>activeDaysOf(u.id).some(d=>d>parisDay(new Date(u.createdAt)))).length;
    const paths=new Set([...Object.keys(agg.views),...Object.keys(agg.errors),...Object.keys(agg.perf)]);
    const pages=[...paths].map(path=>{const views=agg.views[path]??0;
      const errs=sum(Object.values(agg.errors[path]??{})),p=agg.perf[path];
      return {path,views,errors:errs,errorRate:views?round(errs/views):0,avgLoadMs:p?.n?Math.round(p.sum/p.n):null,slow:p?.slow??0};
    }).sort((a,b)=>b.views-a.views);
    return {
      sources:{...sources(),collecting:Boolean(since)},
      visits:agg.visits,views:sum(Object.values(agg.views)),
      devices:DEVICES.map(k=>({key:k,count:agg.devices[k]??0})),
      browsers:BROWSERS.map(k=>({key:k,count:agg.browsers[k]??0})),
      pages,viewsByDay,
      errors:{
        total:sum(pages.map(p=>p.errors)),
        js:sum(Object.values(agg.errors).map(e=>e.js??0)),resource:sum(Object.values(agg.errors).map(e=>e.resource??0)),
        messages:Object.entries(agg.messages).sort((a,b)=>b[1]-a[1]).slice(0,15).map(([message,count])=>({message,count})),
        slowPages:pages.filter(p=>p.slow>0).sort((a,b)=>b.slow-a.slow).slice(0,10),
      },
      funnel:[
        {step:'arrive',label:'Arrivée sur l’application',count:agg.steps.arrive??0,unit:'visites'},
        {step:'signup_view',label:'Ouverture de l’inscription',count:agg.steps.signup_view??0,unit:'visites'},
        {step:'signup',label:'Inscription terminée',count:cohort.length,unit:'comptes'},
        {step:'first_session',label:'Première session',count:firstSession,unit:'comptes'},
        {step:'first_request',label:'Première requête IA',count:firstRequest,unit:'comptes'},
        {step:'return',label:'Retour sur l’application',count:returned,unit:'comptes'},
      ],
    };
  }
  const requestsOfUser=(id:string)=>sum(Object.values(store.data.days).map(d=>d.quota[id]??0));

  function eventView(e:JournalEvent,users:Map<string,User>){
    return {id:e.id,at:e.at,type:e.type,user:e.userId?label(users.get(e.userId)):null,actor:e.actorId?label(users.get(e.actorId)):null,
      resource:e.resource??null,before:e.before??null,after:e.after??null,detail:e.detail??null};
  }
  function journalList(url:URL){
    const type=url.searchParams.get('type')??'';
    const from=url.searchParams.get('from')??'',to=url.searchParams.get('to')??'';
    const page=Math.max(1,Number(url.searchParams.get('page'))||1);
    const users=usersById();
    const list=journal.data.events.filter(e=>(!type||e.type===type)&&(!from||e.day>=from)&&(!to||e.day<=to));
    const size=50;
    const slice=list.slice(Math.max(0,list.length-page*size),list.length-(page-1)*size).reverse();
    return {events:slice.map(e=>eventView(e,users)),total:list.length,pageSize:size,collectedSince:journal.data.events[0]?.day??null,retentionDays:journal.data.prefs.activityRetentionDays};
  }

  async function updatePrefs(req:IncomingMessage,admin:User){
    assertSameOrigin(req);
    const body=await readJson(req);
    const p={...journal.data.prefs};
    const intIn=(v:unknown,min:number,max:number,msg:string)=>{if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)throw new HttpError(400,'bad_pref',msg);return v};
    if('initialBudgetEur' in body){
      const v=body.initialBudgetEur;
      if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100_000)throw new HttpError(400,'bad_budget','Budget initial invalide.');
      p.initialBudgetEur=round(v,2);
    }
    if('activityRetentionDays' in body)p.activityRetentionDays=intIn(body.activityRetentionDays,7,3650,'La conservation du journal doit être comprise entre 7 et 3 650 jours.');
    // 13 mois maximum pour la mesure d’audience (recommandation CNIL).
    if('analyticsRetentionDays' in body)p.analyticsRetentionDays=intIn(body.analyticsRetentionDays,7,395,'La conservation de la mesure d’audience doit être comprise entre 7 et 395 jours (13 mois).');
    const LABEL:Record<string,string>={initialBudgetEur:'Budget initial (€)',activityRetentionDays:'Conservation du journal (jours)',analyticsRetentionDays:'Conservation de la mesure d’audience (jours)'};
    for(const k of Object.keys(p) as (keyof typeof p)[]){
      if(p[k]!==journal.data.prefs[k])log('settings_changed',{actorId:admin.id,resource:LABEL[k],before:String(journal.data.prefs[k]),after:String(p[k])});
    }
    journal.data.prefs=p;
    checkAlerts();purge();
    return journal.data.prefs;
  }

  /* ——— Exports CSV ——— */

  function csv(rows:(string|number|null)[][]){
    const cell=(v:string|number|null)=>{
      if(v===null)return '';
      if(typeof v==='number')return String(v).replace('.',',');
      // Neutralise les formules (injection CSV) et échappe les guillemets.
      const s=/^[=+\-@\t\r]/.test(v)?`'${v}`:v;
      return /[;"\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;
    };
    return '﻿'+rows.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';
  }
  function exportCsv(url:URL,admin:User,res:ServerResponse){
    const dataset=url.searchParams.get('dataset')??'';
    const days=parseRange(url);
    const withEmail=url.searchParams.get('email')==='1';
    let rows:(string|number|null)[][];
    if(dataset==='overview'){
      const o=overview(days);
      rows=[['Indicateur','Valeur'],['Période',`${days[0]} → ${days.at(-1)}`],['Utilisateurs inscrits',o.users.total],['Nouvelles inscriptions (période)',sum(o.series.map(d=>d.signups))],
        ['Utilisateurs actifs (30 j)',o.users.active30],['Requêtes IA (total)',o.requests.total],['Requêtes IA (période)',o.requests.period],['Requêtes échouées',o.requests.failed],['Requêtes bloquées',o.requests.blocked],
        ['Dépenses estimées (total, €)',o.cost.totalEur],['Dépenses estimées (période, €)',o.cost.periodEur],['Budget initial (€)',o.cost.budgetEur],['Budget restant estimé (€)',o.cost.remainingEur]];
    }else if(dataset==='signups'){
      rows=[['Jour','Inscriptions','Total cumulé'],...signups(days).series.map(d=>[d.day,d.signups,d.total])];
    }else if(dataset==='requests'){
      rows=[['Jour','Requêtes','Échouées','Bloquées','Utilisateurs actifs','Haiku','Sonnet','Opus'],...series(days).map(d=>[d.day,d.requests,d.failed,d.blocked,d.active,d.models.haiku,d.models.sonnet,d.models.opus])];
    }else if(dataset==='models'){
      rows=[['Modèle','Requêtes','Tokens entrée','Tokens sortie','Tokens cache (lecture)','Tokens cache (écriture)','Erreurs','Temps moyen (ms)','Coût estimé (€)','Coût moyen / requête (€)'],
        ...aiUsage(days).byModel.map(m=>[m.model,m.requests,m.inputTokens,m.outputTokens,m.cacheReadTokens,m.cacheWriteTokens,m.errors,m.avgLatencyMs,m.costEur,m.avgCostEur])];
    }else if(dataset==='spending'){
      rows=[['Jour','Dépense estimée (€)','Cumul (€)','Haiku (€)','Sonnet (€)','Opus (€)'],...budget(days).series.map(d=>[d.day,d.costEur,d.cumulativeEur,d.models.haiku,d.models.sonnet,d.models.opus])];
    }else if(dataset==='students'){
      // Identifiant interne (pseudonyme) par défaut ; l’email seulement si l’administrateur le demande explicitement.
      rows=[[withEmail?'Email':'Identifiant','Inscription','Dernière activité','Requêtes (total)','Requêtes (période)','Jours actifs','Coût estimé (€)','Statut'],
        ...store.data.users.filter(u=>u.role==='student').map(u=>{const r=userRow(u);return [withEmail?u.email:u.id.slice(0,8),parisDay(new Date(u.createdAt)),r.lastActiveAt?parisDay(new Date(r.lastActiveAt)):null,
          r.totalRequests,sum(days.map(d=>requestsOn(d,u.id))),r.activeDays,r.costEur,r.status]})];
    }else throw new HttpError(400,'bad_dataset','Export inconnu.');
    log('export',{actorId:admin.id,resource:`Export ${dataset}`,detail:`${days[0]} → ${days.at(-1)}${dataset==='students'?withEmail?' · avec emails':' · pseudonymisé':''}`});
    res.statusCode=200;
    res.setHeader('Content-Type','text/csv; charset=utf-8');
    res.setHeader('Content-Disposition',`attachment; filename="alexandrie-${dataset}-${days[0]}-${days.at(-1)}.csv"`);
    res.setHeader('Cache-Control','no-store');
    res.end(csv(rows));
  }

  /* ——— Mesure d’audience (POST /api/metrics) ——— */

  async function collect(req:IncomingMessage,res:ServerResponse){
    const ip=req.socket.remoteAddress??'?';
    if(!allow(`m:${ip}`,120,60_000)){res.statusCode=204;res.end();return}
    const body=await readJson(req,32_000).catch(()=>null);
    // Pas de mesure pour les administrateurs : leurs consultations fausseraient les chiffres.
    const viewer=deps.userFrom(req);
    if(!body||viewer?.role==='admin'||!Array.isArray(body.events)){res.statusCode=204;res.end();return}
    const day=today(),j=jday(day),a=j.analytics??=emptyAnalytics();
    journal.data.analyticsSince??=now().getTime();
    for(const raw of body.events.slice(0,40) as Record<string,unknown>[]){
      if(!raw||typeof raw!=='object')continue;
      const path=normalizePath(raw.path);
      if(raw.t==='view'&&path){
        inc(a.views,path);
        if(raw.first===true){
          a.visits++;
          if(DEVICES.includes(String(raw.device)))inc(a.devices,String(raw.device));
          inc(a.browsers,BROWSERS.includes(String(raw.browser))?String(raw.browser):'other');
        }
      }else if(raw.t==='step'&&STEPS.includes(String(raw.step)))inc(a.steps,String(raw.step));
      else if(raw.t==='error'&&path&&ERROR_KINDS.includes(String(raw.kind))){
        inc(a.errors[path]??={},String(raw.kind));
        if(Object.keys(a.messages).length<200||a.messages[scrubMessage(raw.message)])inc(a.messages,scrubMessage(raw.message));
      }else if(raw.t==='perf'&&path&&typeof raw.ms==='number'&&raw.ms>0&&raw.ms<120_000){
        const p=a.perf[path]??={sum:0,n:0,slow:0};p.sum+=Math.round(raw.ms);p.n++;if(raw.ms>3000)p.slow++;
      }
    }
    journal.save();
    res.statusCode=204;res.end();
  }

  /* ——— Observation des routes du chat et des comptes (sans les modifier) ——— */

  /**
   * Enregistre, à la fin de chaque réponse, ce que le store ne garde pas : connexions volontaires, échecs, blocages,
   * temps de réponse, heure, consommation par étudiant. Le corps des requêtes n’est jamais lu.
   * /api/auth/me (restauration de session au chargement) n’est pas compté comme une connexion.
   */
  function observe(req:IncomingMessage,res:ServerResponse){
    const url=(req.url??'').split('?')[0],method=req.method??'GET';
    const kind=url==='/api/chat'&&method==='POST'?'chat'
      :url==='/api/auth/login'&&method==='POST'?'login'
      :url==='/api/auth/signup'&&method==='POST'?'signup'
      :url==='/api/admin/settings'&&method==='PUT'?'settings'
      :url.startsWith('/api/admin/')?'admin':null;
    if(!kind)return;
    const start=Date.now();
    const user=kind==='chat'||kind==='settings'||kind==='admin'?deps.userFrom(req):null;
    const settingsBefore=kind==='settings'?JSON.stringify(store.data.settings):'';
    let errorCode='';
    const end=res.end.bind(res);
    res.end=((chunk?:unknown,...rest:unknown[])=>{
      if(res.statusCode>=400&&chunk){try{errorCode=String(JSON.parse(String(chunk)).code??'')}catch{/* corps non JSON */}}
      return (end as (...a:unknown[])=>ServerResponse)(chunk,...rest);
    }) as typeof res.end;

    res.on('finish',()=>{
      try{
        const at=Date.now(),day=parisDay(new Date(at)),j=jday(day),status=res.statusCode;
        if(kind==='admin'){
          if(status===401||status===403){inc(j.security,'admin_denied');log('admin_denied',{userId:user?.id,detail:`${status} · ${url.replace(/\/users\/[^/]+$/,'/users/:id')}`})}
          return;
        }
        if(kind==='signup'||kind==='login'){
          if(status>=200&&status<300){
            const token=new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(String(res.getHeader('Set-Cookie')??''))?.[1]??'';
            const who=token?deps.userFrom({headers:{cookie:`${SESSION_COOKIE}=${token}`}} as IncomingMessage):null;
            if(who){
              markActive(who.id,at);
              if(!j.logins.includes(who.id))j.logins.push(who.id);
              if(kind==='login'){j.loginCount++;ustats(who.id).logins++}
              log(kind,{userId:who.id});
            }
          }else if(kind==='login'&&status===429){inc(j.security,'login_rate_limited');log('login_rate_limited')}
          else if(kind==='login'&&(status===401||status===403)){inc(j.security,'login_failed');log('login_failed')}
          journal.save();return;
        }
        if(kind==='settings'){
          if(status===200&&user){
            const before=JSON.parse(settingsBefore) as Record<string,unknown>,after=store.data.settings as unknown as Record<string,unknown>;
            for(const k of Object.keys(after))if(JSON.stringify(before[k])!==JSON.stringify(after[k]))
              log('settings_changed',{actorId:user.id,resource:`Réglage ${k}`,before:JSON.stringify(before[k]),after:JSON.stringify(after[k])});
            checkAlerts();
          }
          return;
        }
        // Chat
        if(!user)return;
        markActive(user.id,at);
        if(status===429&&errorCode==='quota'){inc(j.blocked,'quota');log('quota_reached',{userId:user.id})}
        else if(status===503&&errorCode==='budget'){inc(j.blocked,'budget');log('request_blocked',{userId:user.id,detail:'Budget atteint'})}
        else if(status===403&&errorCode==='suspended'){inc(j.blocked,'suspended');log('request_blocked',{userId:user.id,detail:'Compte suspendu'})}
        else if(status>=500){j.failed++;j.failedBeforeStream++;log('ai_error',{userId:user.id,detail:`Erreur ${status}`})}
        else if(status===200){
          const entry=[...store.data.log].reverse().find(l=>l.userId===user.id&&l.at>=start);
          j.hourly[parisHour(at)]++;
          if(entry){
            const t=ustats(user.id).tiers[entry.tier]??={requests:0,input:0,output:0,cacheWrite:0,cacheRead:0,costUsd:0};
            t.requests++;t.input+=entry.inputTokens;t.output+=entry.outputTokens;t.cacheWrite+=entry.cacheWriteTokens;t.cacheRead+=entry.cacheReadTokens;t.costUsd+=entry.costUsd;
            if(entry.status==='error'){j.failed++;j.failedByTier[entry.tier]=(j.failedByTier[entry.tier]??0)+1;log('ai_error',{userId:user.id,detail:`Réponse interrompue (${entry.tier})`})}
            else{
              const l=j.latency[entry.tier]??={sum:0,n:0};l.sum+=at-start;l.n++;
              log('ai_success',{userId:user.id,detail:`${entry.tier}${entry.status==='stopped'?' · arrêtée par l’utilisateur':''}`});
            }
          }
          checkAlerts();
        }
        journal.save();
      }catch(error){console.error('[alexandrie admin]',error instanceof Error?error.message:error)}
    });
  }

  /* ——— Historique des demandes ——— */

  const REQUESTS_PAGE=25;
  /** Demandes de la plus récente à la plus ancienne ; ?user= (un utilisateur), ?q= (mot-clé), ?page=. */
  function requestLogs(url:URL){
    const d=store.data,days=d.requestLogRetentionDays??90,cutoff=now().getTime()-days*86_400_000;
    const userId=url.searchParams.get('user')||'',q=(url.searchParams.get('q')??'').trim().toLowerCase();
    const page=Math.max(1,Math.min(10_000,Number(url.searchParams.get('page'))||1));
    const users=new Map(d.users.map(u=>[u.id,u]));
    const rows=(d.requestLogs??[]).filter(l=>l.at>=cutoff&&(!userId||l.userId===userId)&&(!q||l.prompt.toLowerCase().includes(q)||l.response.toLowerCase().includes(q)))
      .sort((a,b)=>b.at-a.at||b.id-a.id);
    return {total:rows.length,retentionDays:days,page,pageSize:REQUESTS_PAGE,
      items:rows.slice((page-1)*REQUESTS_PAGE,page*REQUESTS_PAGE).map(l=>({...l,email:users.get(l.userId)?.email??'—',name:users.get(l.userId)?.name??''}))};
  }
  async function updateRequestRetention(req:IncomingMessage,admin:User){
    assertSameOrigin(req);
    const v=(await readJson(req)).days;
    if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>3650)throw new HttpError(400,'bad_pref','La conservation des demandes doit être comprise entre 1 et 3 650 jours.');
    const before=store.data.requestLogRetentionDays??90;
    if(before!==v){
      store.data.requestLogRetentionDays=v;
      store.data.requestLogs=(store.data.requestLogs??[]).filter(l=>l.at>=now().getTime()-v*86_400_000);
      log('settings_changed',{actorId:admin.id,resource:'Préférence requestLogRetentionDays',before:String(before),after:String(v)});
      store.save();journal.save();
    }
    return {days:v};
  }

  /* ——— Routage ——— */

  const ROUTES:Record<string,(url:URL)=>unknown>={
    '/api/admin/overview':url=>overview(parseRange(url)),
    '/api/admin/users':listUsers,
    '/api/admin/ai':url=>aiUsage(parseRange(url)),
    '/api/admin/budget':url=>budget(parseRange(url)),
    '/api/admin/activity':url=>activity(parseRange(url)),
    '/api/admin/signups':url=>signups(parseRange(url)),
    '/api/admin/analytics':url=>analytics(parseRange(url)),
    '/api/admin/security':url=>security(parseRange(url)),
    '/api/admin/limits':()=>limits(),
    '/api/admin/journal':journalList,
    '/api/admin/preferences':()=>journal.data.prefs,
    '/api/admin/requests':requestLogs,
    '/api/admin/request-retention':()=>({days:store.data.requestLogRetentionDays??90}),
  };

  async function handle(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
    const url=new URL(req.url??'/','http://localhost');
    const path=url.pathname,method=req.method??'GET';
    if(path==='/api/metrics'&&method==='POST'){await collect(req,res);return true}
    observe(req,res);
    const known=path in ROUTES||path==='/api/admin/export'||path.startsWith('/api/admin/users/');
    if(!known)return false;
    try{
      // Vérification du rôle sur chaque route, à chaque requête.
      const admin=deps.requireAdmin(req);
      if(method==='GET'&&path in ROUTES)return send(res,200,ROUTES[path](url)),true;
      if(method==='GET'&&path==='/api/admin/export')return exportCsv(url,admin,res),true;
      if(path.startsWith('/api/admin/users/')){
        const id=decodeURIComponent(path.slice('/api/admin/users/'.length));
        if(method==='GET')return send(res,200,getUser(id)),true;
        if(method==='PATCH')return send(res,200,await updateUser(req,admin,id)),true;
      }
      if(path==='/api/admin/preferences'&&method==='PUT')return send(res,200,await updatePrefs(req,admin)),true;
      if(path==='/api/admin/request-retention'&&method==='PUT')return send(res,200,await updateRequestRetention(req,admin)),true;
      throw new HttpError(405,'method','Méthode non autorisée.');
    }catch(error){
      if(res.headersSent){if(!res.writableEnded)res.end();return true}
      if(error instanceof HttpError)return send(res,error.status,{error:error.message,code:error.code}),true;
      console.error('[alexandrie admin]',error instanceof Error?error.message:error);
      return send(res,500,{error:'Erreur interne du serveur.',code:'internal'}),true;
    }
  }

  return {handle,overview,listUsers,getUser,aiUsage,budget,activity,signups,analytics,security,limits,journalList,checkAlerts,log};
}
