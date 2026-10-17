import {read} from '../storage';
import {createAccountStore, useStore} from './store';

/**
 * Compteurs d’utilisation. Simulés dans le navigateur pour l’instant :
 * le serveur devra être la source de vérité (il décompte à chaque appel API et
 * renvoie ce même objet), le front se contentant de l’afficher.
 */
export type UsageCounters={
  day:string,
  messages:number,
  month:string,
  openmindProjects:number,
  luxTasks:number,
};

const pad=(n:number)=>String(n).padStart(2,'0');
const dayKey=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const monthKey=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}`;

/** Remet à zéro les compteurs dont la période est écoulée. */
function current(c:UsageCounters,now=new Date()):UsageCounters{
  const day=dayKey(now),month=monthKey(now);
  if(c.day===day&&c.month===month)return c;
  return {
    day,month,
    messages:c.day===day?c.messages:0,
    openmindProjects:c.month===month?c.openmindProjects:0,
    luxTasks:c.month===month?c.luxTasks:0,
  };
}

const empty:UsageCounters={day:'',messages:0,month:'',openmindProjects:0,luxTasks:0};
export const usageStore=createAccountStore<UsageCounters>({key:'alex-usage'},key=>current({...empty,...read<Partial<UsageCounters>>(key,{})}));

export const getUsage=()=>current(usageStore.get());
export const useUsage=()=>current(useStore(usageStore));
export const recordMessage=()=>usageStore.set(c=>{const u=current(c);return {...u,messages:u.messages+1}});

export function nextDailyReset(now=new Date()){const d=new Date(now);d.setHours(24,0,0,0);return d}
export function nextMonthlyReset(now=new Date()){return new Date(now.getFullYear(),now.getMonth()+1,1)}

const time=(d:Date)=>d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
/** « demain à 00:00 », « le 1er novembre »… */
export function formatReset(date:Date,now=new Date()){
  const days=Math.round((new Date(date).setHours(0,0,0,0)-new Date(now).setHours(0,0,0,0))/86400000);
  if(days<=0)return `aujourd’hui à ${time(date)}`;
  if(days===1)return `demain à ${time(date)}`;
  const day=date.getDate();
  return `le ${day===1?'1er':day} ${date.toLocaleDateString('fr-FR',{month:'long'})}`;
}
/** « dans 5 h 12 », « dans 8 min » */
export function formatCountdown(date:Date,now=new Date()){
  const minutes=Math.max(1,Math.ceil((date.getTime()-now.getTime())/60000));
  const h=Math.floor(minutes/60),m=minutes%60;
  return h?`dans ${h} h ${pad(m)}`:`dans ${m} min`;
}
