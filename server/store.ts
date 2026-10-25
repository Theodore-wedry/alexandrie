import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {DEFAULT_SETTINGS, sanitizeSettings, TIERS, type Settings, type Tier} from './config.ts';
import type {QxStored} from './quantx-model.ts';
import type {SharesData} from './shares.ts';

/**
 * Données du serveur, dans un simple fichier JSON (data/alexandrie.json, ignoré par git).
 * Suffisant pour une école : un seul processus, écritures regroupées et atomiques.
 */
export type Role='student'|'admin';
export type User={id:string,email:string,name:string,role:Role,passwordHash:string,salt:string,createdAt:number,
  /** Compte suspendu par l’admin : plus de connexion ni de requête. */
  suspended?:boolean,
  /** Limite quotidienne propre à cet étudiant (sinon, réglage général). */
  dailyLimit?:number,
  /** Offre du compte (gratuit par défaut) : écrite par le serveur, jamais par le navigateur. */
  plan?:'gratuit'|'rat'|'ramses'|'max'};
export type Session={userId:string,expires:number};
export type TierStats={requests:number,inputTokens:number,outputTokens:number,cacheWriteTokens:number,cacheReadTokens:number,costUsd:number};
export type DayStats={requests:number,costUsd:number,quota:Record<string,number>,tiers:Record<Tier,TierStats>,
  /** Requêtes du mode guidé (Alex 2) + revues de code du plan Gratuit, par compte. */
  openmind?:Record<string,number>};
/** Demande et début de réponse, consultables par l'administrateur pendant requestLogRetentionDays jours. */
export type RequestContent={id:number,userId:string,at:number,status:'success'|'error'|'aborted',prompt:string,response:string};
export type RequestLog={at:number,day:string,userId:string,tier:Tier,model:string,inputTokens:number,outputTokens:number,cacheWriteTokens:number,cacheReadTokens:number,costUsd:number,score:number,reasons:string[],status:'ok'|'error'|'stopped'};
export type Data={
  version:1,
  users:User[],
  sessions:Record<string,Session>,
  settings:Settings,
  days:Record<string,DayStats>,
  tiers:Record<Tier,TierStats>,
  totals:{requests:number,costUsd:number},
  /** Dernier niveau utilisé par conversation, pour les questions de suivi. */
  conversations:Record<string,{tier:Tier,at:number}>,
  log:RequestLog[],
  requestLogs?:RequestContent[],
  /** Conservation de l'historique des demandes, en jours (90 par défaut). */
  requestLogRetentionDays?:number,
  /** QuantX, par utilisateur (portefeuille démo, profil, stratégies…) : voir server/quantx-store.ts. */
  quantx?:Record<string,QxStored>,
  /** Actions Alexandrie : intentions sans engagement, invitations, historique du prix (server/shares.ts). */
  shares?:SharesData,
};

const LOG_LIMIT=5000;
export const emptyTier=():TierStats=>({requests:0,inputTokens:0,outputTokens:0,cacheWriteTokens:0,cacheReadTokens:0,costUsd:0});
const emptyTiers=()=>Object.fromEntries(TIERS.map(t=>[t,emptyTier()])) as Record<Tier,TierStats>;
export const emptyDay=():DayStats=>({requests:0,costUsd:0,quota:{},tiers:emptyTiers()});
const emptyData=():Data=>({version:1,users:[],sessions:{},settings:DEFAULT_SETTINGS,days:{},tiers:emptyTiers(),totals:{requests:0,costUsd:0},conversations:{},log:[]});

export type Store={data:Data,save:()=>void,flush:()=>void,day:(key:string)=>DayStats};

/** `file` à null : stockage en mémoire (tests). */
export function createStore(file:string|null):Store{
  let data=emptyData();
  if(file){
    try{
      const raw=JSON.parse(readFileSync(file,'utf8')) as Partial<Data>;
      data={...emptyData(),...raw,settings:sanitizeSettings(raw.settings??{}),tiers:{...emptyTiers(),...raw.tiers}};
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')throw new Error(`Fichier de données illisible : ${file}`);
    }
  }
  let pending=false;
  const flush=()=>{
    pending=false;
    if(!file)return;
    if(data.log.length>LOG_LIMIT)data.log=data.log.slice(-LOG_LIMIT);
    // Fichier temporaire propre à ce processus, puis renommage atomique. Une erreur d’écriture
    // est signalée sans faire tomber le serveur ; la prochaine sauvegarde réessaiera.
    const tmp=`${file}.${process.pid}.tmp`;
    try{
      mkdirSync(dirname(file),{recursive:true});
      writeFileSync(tmp,JSON.stringify(data),{mode:0o600});
      renameSync(tmp,file);
    }catch(error){console.error('[alexandrie] sauvegarde impossible :',error instanceof Error?error.message:error)}
  };
  return {
    get data(){return data},
    save(){if(!pending){pending=true;setImmediate(flush)}},
    flush,
    day(key){return data.days[key]??=emptyDay()},
  };
}

/** Jour courant à Paris (AAAA-MM-JJ) : la remise à zéro des quotas suit ce fuseau. */
export function parisDay(now=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

/** Prochain minuit à Paris, en tenant compte des changements d’heure. */
export function nextParisMidnight(now=new Date()){
  const today=parisDay(now);
  let t=now.getTime()+60_000;
  // On avance par paliers jusqu’au changement de date, puis on affine à la minute près.
  for(let step=3_600_000;step>=60_000;step/=60){
    while(parisDay(new Date(t+step))===today)t+=step;
  }
  while(parisDay(new Date(t))===today)t+=60_000;
  const d=new Date(t);d.setUTCSeconds(0,0);
  return d;
}
