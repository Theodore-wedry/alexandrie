/**
 * Client de l’espace Analyse. Toutes les données viennent de `/api/admin/*`, où le serveur vérifie
 * le rôle administrateur à chaque requête : ce module ne contient aucune règle d’accès.
 * Les formes ci-dessous sont celles renvoyées par server/admin.ts.
 */
export type ModelKey='haiku'|'sonnet'|'opus';
export const MODEL_KEYS:ModelKey[]=['haiku','sonnet','opus'];
export const MODEL_LABEL:Record<ModelKey,string>={haiku:'Haiku',sonnet:'Sonnet',opus:'Opus'};

export type Range={preset:'today'|'7d'|'30d'|'90d'|'custom',from:string,to:string};

/** Premier jour couvert par chaque source de données (null : pas encore de données). */
export type Sources={store:string|null,journal:string,analytics:string|null};

export type DaySeries={day:string,signups:number,requests:number,failed:number,blocked:number,active:number,costEur:number,models:Record<ModelKey,number>,logins:number};
export type BudgetAlert={threshold:50|80|95,reached:boolean,reachedAt:string|null};
export type Rate={rate:number,eligible:number}|null;
export type ForecastWindow={window:number,avgPerDayEur:number,daysLeft:number|null,date:string|null,reliable:boolean};
export type Forecast={remainingEur:number,last7:ForecastWindow,last30:ForecastWindow};

export type Overview={
  generatedAt:string,sources:Sources,collectedSince:string|null,
  users:{total:number,newToday:number,new7:number,new30:number,activeToday:number,active7:number,active30:number,inactive30:number,retention7:Rate,retention30:Rate,atQuotaToday:number},
  requests:{total:number,today:number,last7:number,last30:number,period:number,failed:number,blocked:number,avgPerUser:number,models:Record<ModelKey,number>,periodModels:Record<ModelKey,number>},
  cost:{totalEur:number,todayEur:number,last7Eur:number,last30Eur:number,periodEur:number,budgetEur:number,capEur:number,remainingEur:number,usedPct:number,avgPerRequestEur:number,avgPerStudentEur:number},
  forecast:Forecast,
  series:DaySeries[],
  hourly:number[]|null,
  alerts:BudgetAlert[],
};

export type UserStatus='active'|'suspended'|'disabled';
export type UserRow={
  id:string,name:string,firstName:string,lastName:string,email:string,role:'student'|'admin',status:UserStatus,
  createdAt:number,lastActiveAt:number|null,
  totalRequests:number,todayRequests:number,activeDays:number,
  /** Limite effective du jour (null : illimité) et limite individuelle éventuelle. */
  dailyLimit:number|null,customLimit:number|null,remainingToday:number|null,
  costEur:number,suspendedAt:number|null,suspensionReason:string|null,
};
export type UserDetail={
  user:UserRow,
  activity:{week:number,month:number,activeDays:number,logins:number,loginsSince:string,activeDaysPerWeek:number,requestsPerActiveDay:number,lastRequestAt:number|null},
  consumption:{byModel:{model:ModelKey,requests:number,inputTokens:number,outputTokens:number,costEur:number}[],tokens:{input:number,output:number,cache:number},costEur:number,avgCostEur:number,detailedRequests:number},
  series:{day:string,requests:number,costEur:number}[],
  events:JournalEvent[],
};

export type ModelStats={model:ModelKey,requests:number,inputTokens:number,outputTokens:number,cacheReadTokens:number,cacheWriteTokens:number,errors:number,avgLatencyMs:number|null,costEur:number,avgCostEur:number};
export type AiUsage={
  totals:{requests:number,inputTokens:number,outputTokens:number,cacheTokens:number,errors:number,errorRate:number,avgCostEur:number,costEur:number},
  byModel:ModelStats[],series:DaySeries[],hourly:number[]|null,
  topUsers:{id:string,name:string,email:string,requests:number,costEur:number}[],
  latencyCollected:boolean,sources:Sources,
};

export type Budget={
  budgetEur:number,capEur:number,eurPerUsd:number,
  spentEur:number,remainingEur:number,usedPct:number,
  todayEur:number,last7Eur:number,last30Eur:number,periodEur:number,
  avgPerStudentEur:number,avgPerRequestEur:number,
  byModel:{model:ModelKey,requests:number,inputTokens:number,outputTokens:number,cacheReadTokens:number,cacheWriteTokens:number,costEur:number,avgCostEur:number,budgetPct:number,capEur:number|null}[],
  series:{day:string,costEur:number,cumulativeEur:number,models:Record<ModelKey,number>}[],
  perStudent:{id:string,name:string,email:string,requests:number,costEur:number,avgCostEur:number,tokens:number,models:ModelKey[]}[],
  perStudentSince:string,
  forecast:Forecast,alerts:BudgetAlert[],blocked:boolean,
};

export type InactiveRow={id:string,name:string,email:string,createdAt:number,lastActiveAt:number|null,status:UserStatus};
export type Activity={
  sources:Sources,
  logins:{total:number,period:number,perDay:number,lastAt:number|null,uniqueUsers:number},
  frequency:{activeStudents:number,activeDaysPerStudent:number,activeDaysPerWeek:number,requestsPerActiveDay:number},
  weekly:{week:string,requests:number,active:number,logins:number}[],
  series:DaySeries[],
  /** 7 lignes (lundi → dimanche) × 24 heures ; null si l’heure n’était pas encore collectée. */
  heatmap:number[][]|null,
  retention:{d7:Rate,d30:Rate,regular:number,cohorts:{week:string,size:number,d7:number|null,d30:number|null}[]},
  inactive:{d7:InactiveRow[],d14:InactiveRow[],d30:InactiveRow[]},
};

export type Signups={total:number,period:number,series:{day:string,signups:number,total:number}[],
  recent:{id:string,name:string,email:string,createdAt:number,status:UserStatus,totalRequests:number}[],sources:Sources};

export type PageStat={path:string,views:number,errors:number,errorRate:number,avgLoadMs:number|null,slow:number};
export type Analytics={
  sources:Sources&{collecting:boolean},
  visits:number,views:number,
  devices:{key:string,count:number}[],browsers:{key:string,count:number}[],
  pages:PageStat[],viewsByDay:{day:string,views:number}[],
  errors:{total:number,js:number,resource:number,messages:{message:string,count:number}[],slowPages:PageStat[]},
  funnel:{step:string,label:string,count:number,unit:'visites'|'comptes'}[],
};

export type EventType=
  |'signup'|'login'|'login_failed'|'login_rate_limited'|'admin_denied'|'ai_success'|'ai_error'|'quota_reached'|'request_blocked'
  |'account_suspended'|'account_reactivated'|'account_disabled'|'quota_changed'|'settings_changed'|'budget_alert'|'export';
export type JournalEvent={id:number,at:number,type:EventType,user:string|null,actor:string|null,resource:string|null,before:string|null,after:string|null,detail:string|null};
export type JournalPage={events:JournalEvent[],total:number,pageSize:number,collectedSince:string|null,retentionDays:number};

export type Security={
  sources:Sources,
  counts:{loginFailed:number,rateLimited:number,adminDenied:number},
  series:{day:string,loginFailed:number,adminDenied:number,rateLimited:number}[],
  recent:JournalEvent[],
  suspended:(UserRow&{suspendedBy:string|null})[],
  adminLog:JournalEvent[],
};

export type Limits={
  dailyLimit:number,adminUnlimited:boolean,
  overrides:{id:string,name:string,email:string,dailyLimit:number}[],
  reachedToday:{id:string,name:string,email:string,used:number,limit:number}[],
  blocked:{today:number,last7:number,last30:number,byReason:Record<string,number>},
};

export type Preferences={initialBudgetEur:number,activityRetentionDays:number,analyticsRetentionDays:number};

/** Réglages du serveur (mêmes champs que `server/config.ts`). */
export type Effort='low'|'medium'|'high'|'xhigh'|'max';
export type Settings={
  dailyLimit:number,adminUnlimited:boolean,
  budgetEur:number,eurPerUsd:number,
  haikuEnabled:boolean,sonnetEnabled?:boolean,opusEnabled:boolean,
  defaultTier?:ModelKey,
  opusMaxShare:number,opusBudgetEur:number,haikuBudgetEur?:number|null,sonnetBudgetEur?:number|null,
  opusThreshold:number,extraOpusKeywords:string[],extraHaikuKeywords:string[],
  maxTokens:Record<ModelKey,number>,effort:Record<ModelKey,Effort>,
  historyMessages:number,historyChars:number,promptCaching:boolean,fallbacks:boolean,maxAttachmentMb:number,
};

/** Une demande envoyée à Alexandrie : texte, début de la réponse (4 000 caractères au plus) et résultat. */
export type RequestLogItem={id:number,userId:string,email:string,name:string,at:number,status:'success'|'error'|'aborted',prompt:string,response:string};
export type RequestLogPage={total:number,retentionDays:number,page:number,pageSize:number,items:RequestLogItem[]};

/** Connexions ratées regroupées par adresse IP (30 derniers jours) et bannissements en cours. Mode Supabase uniquement. */
export type IpAttempt={ip:string,devices:number,emails:string[],failures:number,passwords:number,firstAt:number,lastAt:number,banned:boolean};
export type IpBanEntry={key:string,email:string|null,linked:string[],reason:string,auto:boolean,restricted?:boolean,createdAt:number};
/** Comptes de l'admin : une adresse « revenue » ne peut pas y tenter de mot de passe (miroir de server/ip-ban.ts). */
export const PROTECTED_EMAILS=['wedrytheo@gmail.com','theowedry@gmail.com'];
export type IpBans={available:boolean,attempts:IpAttempt[],bans:IpBanEntry[],restricted:IpBanEntry[],me:string};

export type ExportDataset='overview'|'signups'|'requests'|'models'|'spending'|'students';

export class AdminError extends Error{
  status:number;
  constructor(status:number,message:string){super(message);this.status=status}
}

export async function request<T>(method:string,path:string,body?:unknown):Promise<T>{
  const res=await fetch(path,{
    method,credentials:'same-origin',
    headers:body===undefined?{}:{'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
  });
  const data=await res.json().catch(()=>null);
  if(!res.ok)throw new AdminError(res.status,data?.error??`Le serveur a répondu ${res.status}.`);
  return data as T;
}

const query=(params:Record<string,string|undefined>)=>{
  const q=new URLSearchParams(Object.entries(params).filter((e):e is [string,string]=>Boolean(e[1]))).toString();
  return q?`?${q}`:'';
};
const rangeQuery=(r:Range)=>query({from:r.from,to:r.to});

export const adminApi={
  overview:(r:Range)=>request<Overview>('GET','/api/admin/overview'+rangeQuery(r)),
  users:(p:{q?:string,status?:string,sort?:string})=>request<{users:UserRow[]}>('GET','/api/admin/users'+query(p)),
  user:(id:string)=>request<UserDetail>('GET',`/api/admin/users/${encodeURIComponent(id)}`),
  updateUser:(id:string,patch:{status?:UserStatus,dailyLimit?:number|null,reason?:string})=>request<UserRow>('PATCH',`/api/admin/users/${encodeURIComponent(id)}`,patch),
  ai:(r:Range)=>request<AiUsage>('GET','/api/admin/ai'+rangeQuery(r)),
  budget:(r:Range)=>request<Budget>('GET','/api/admin/budget'+rangeQuery(r)),
  activity:(r:Range)=>request<Activity>('GET','/api/admin/activity'+rangeQuery(r)),
  signups:(r:Range)=>request<Signups>('GET','/api/admin/signups'+rangeQuery(r)),
  analytics:(r:Range)=>request<Analytics>('GET','/api/admin/analytics'+rangeQuery(r)),
  security:(r:Range)=>request<Security>('GET','/api/admin/security'+rangeQuery(r)),
  limits:()=>request<Limits>('GET','/api/admin/limits'),
  journal:(p:{type?:string,from?:string,to?:string,page?:string})=>request<JournalPage>('GET','/api/admin/journal'+query(p)),
  preferences:()=>request<Preferences>('GET','/api/admin/preferences'),
  savePreferences:(p:Partial<Preferences>)=>request<Preferences>('PUT','/api/admin/preferences',p),
  settings:()=>request<Settings>('GET','/api/admin/settings'),
  saveSettings:(s:Settings)=>request<Settings>('PUT','/api/admin/settings',s),
  requests:(p:{user?:string,q?:string,page?:number})=>request<RequestLogPage>('GET','/api/admin/requests'+query({user:p.user,q:p.q,page:p.page&&p.page>1?String(p.page):undefined})),
  requestRetention:()=>request<{days:number}>('GET','/api/admin/request-retention'),
  saveRequestRetention:(days:number)=>request<{days:number}>('PUT','/api/admin/request-retention',{days}),
  ipBans:()=>request<IpBans>('GET','/api/admin/ip-bans'),
  banIp:(ip:string,reason?:string)=>request<{ok:true}>('POST','/api/admin/ip-bans',{ip,reason}),
  unbanIp:(key:string,mode:'watch'|'restrict'|'forget'='watch')=>request<{ok:true,unblocked:string[]}>('DELETE',`/api/admin/ip-bans/${encodeURIComponent(key)}${mode==='watch'?'':`?${mode}=1`}`),
  exportUrl:(dataset:ExportDataset,r:Range,withEmail=false)=>'/api/admin/export'+query({dataset,from:r.from,to:r.to,email:withEmail?'1':undefined}),
};

/* ——— Dates (fuseau de Paris) ——— */
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
export const today=()=>dayFormat.format(new Date());
export const dayOf=(ts:number)=>dayFormat.format(new Date(ts));
export function shiftDay(day:string,n:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export function presetRange(preset:Exclude<Range['preset'],'custom'>):Range{
  const t=today();
  return {preset,to:t,from:preset==='today'?t:shiftDay(t,preset==='7d'?-6:preset==='30d'?-29:-89)};
}

/* ——— Formats français ——— */
const nf=new Intl.NumberFormat('fr-FR');
export const fmtInt=(n:number)=>nf.format(Math.round(n));
export const fmtCompact=(n:number)=>new Intl.NumberFormat('fr-FR',{notation:'compact',maximumFractionDigits:1}).format(n);
export const fmtEur=(n:number)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:n!==0&&Math.abs(n)<0.1?4:2}).format(n);
export const fmtPct=(n:number,digits=0)=>new Intl.NumberFormat('fr-FR',{style:'percent',maximumFractionDigits:digits}).format(n);
export const fmtDec=(n:number,digits=1)=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:digits}).format(n);
export const fmtDay=(day:string,long=false)=>new Date(day+'T12:00:00Z').toLocaleDateString('fr-FR',long?{weekday:'long',day:'numeric',month:'long',year:'numeric'}:{day:'numeric',month:'short'});
export const fmtDate=(ts:number)=>new Date(ts).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});
export const fmtDateTime=(ts:number)=>new Date(ts).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export function fmtRelative(ts:number|null){
  if(!ts)return 'Jamais';
  const min=Math.round((Date.now()-ts)/60000);
  if(min<1)return 'À l’instant';
  if(min<60)return `Il y a ${min} min`;
  const h=Math.round(min/60);
  if(h<24)return `Il y a ${h} h`;
  const d=Math.round(h/24);
  return d<31?`Il y a ${d} j`:fmtDate(ts);
}

/** Regroupe une série quotidienne par semaine (lundi) ou par mois. */
export function groupSeries<T extends {day:string}>(rows:T[],by:'day'|'week'|'month',pick:(r:T)=>Record<string,number>){
  if(by==='day')return rows.map(r=>({key:r.day,values:pick(r)}));
  const out=new Map<string,Record<string,number>>();
  for(const r of rows){
    const d=new Date(r.day+'T12:00:00Z');
    const key=by==='month'?r.day.slice(0,7):shiftDay(r.day,-((d.getUTCDay()+6)%7));
    const acc=out.get(key)??{};
    for(const [k,v] of Object.entries(pick(r)))acc[k]=(acc[k]??0)+v;
    out.set(key,acc);
  }
  return [...out].map(([key,values])=>({key,values}));
}
export const fmtGroupKey=(key:string,by:'day'|'week'|'month')=>by==='month'
  ?new Date(key+'-15T12:00:00Z').toLocaleDateString('fr-FR',{month:'short',year:'2-digit'})
  :by==='week'?`sem. ${fmtDay(key)}`:fmtDay(key);
