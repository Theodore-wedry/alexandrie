import {createStore, useStore} from '../store';
import {streamChat} from '../api';
import type {BrokerId, ChartLayout, HerzigAction, HerzigScreen, PlanProposal, QxAlert, QxIndicator, QxMessage, QxProfile, QxState} from './model';
import type {Side, StrategyRules, StrategyStatus} from './types';

/**
 * Données QuantX côté navigateur : un seul état, lu et écrit par le serveur (/api/quantx/*), qui renvoie l’état complet
 * après chaque modification. Le navigateur n’envoie que des intentions : les prix, les tests et les ordres démo sont calculés par le serveur.
 */
type Load={status:'idle'|'loading'|'ready'|'error',userId:string|null,error?:string};
const stateStore=createStore<QxState|null>(null);
const loadStore=createStore<Load>({status:'idle',userId:null});
export const useQx=()=>useStore(stateStore);
export const useQxLoad=()=>useStore(loadStore);
export const currentQx=()=>stateStore.get();

export class QxError extends Error{}

async function call<T extends {state:QxState}>(path:string,method='GET',body?:unknown):Promise<T>{
  const res=await fetch(`/api/quantx${path}`,{method,credentials:'same-origin',headers:body!==undefined?{'Content-Type':'application/json'}:{},body:body!==undefined?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data?.state)throw new QxError(data?.error??'QuantX ne répond pas. Réessaie dans un instant.');
  stateStore.set(data.state);
  return data as T;
}

/** Charge l’état du compte connecté (et oublie celui d’un autre compte). */
export async function loadQx(userId:string){
  if(loadStore.get().userId!==userId)stateStore.set(null);
  loadStore.set({status:stateStore.get()?'ready':'loading',userId});
  try{await call('/state');loadStore.set({status:'ready',userId})}
  catch(e){loadStore.set({status:'error',userId,error:e instanceof Error?e.message:String(e)})}
}

export type ProfileInput=Omit<QxProfile,'watchlist'|'ackAt'|'created'|'updated'>&{ack:boolean};
export const qx={
  saveProfile:(p:ProfileInput)=>call('/profile','PUT',p),
  setWatchlist:(tickers:string[])=>call('/watchlist','PUT',{tickers}),
  order:(ticker:string,side:Side,qty:number,levels:{sl?:number,tp?:number}={})=>call('/orders','POST',{ticker,side,qty,...levels}),
  bracket:(ticker:string,sl:number|null,tp:number|null)=>call('/brackets','POST',{ticker,sl,tp}),
  seen:(id:'herzig-graphiques')=>call('/seen','POST',{id}),
  cash:(direction:'ajout'|'retrait',amount:number,method:string)=>call('/cash','POST',{direction,amount,method}),
  saveStrategy:(id:string,rules:StrategyRules,status:StrategyStatus,prompt?:string)=>call(`/strategies/${id}`,'PUT',{rules,status,prompt}),
  deleteStrategy:(id:string)=>call(`/strategies/${id}`,'DELETE'),
  saveIndicator:(i:QxIndicator)=>call(`/indicators/${i.id}`,'PUT',i),
  deleteIndicator:(id:string)=>call(`/indicators/${id}`,'DELETE'),
  saveLayout:(ticker:string,l:Omit<ChartLayout,'updated'>)=>call(`/layouts/${encodeURIComponent(ticker)}`,'PUT',l),
  saveAlert:(a:QxAlert)=>call(`/alerts/${a.id}`,'PUT',a),
  deleteAlert:(id:string)=>call(`/alerts/${id}`,'DELETE'),
  connect:(p:BrokerId)=>call(`/accounts/${p}`,'PUT',{}),
  disconnect:(p:BrokerId)=>call(`/accounts/${p}`,'DELETE'),
  viaApp:()=>call('/via-app','POST',{}),
  validatePlan:(plan:PlanProposal)=>call<{state:QxState,bought:{ticker:string,qty:number,valueEur:number}[],skipped:string[]}>('/plans','POST',{plan}),
  setPlanStatus:(id:string,status:'actif'|'pause')=>call(`/plans/${id}`,'PUT',{status}),
  saveThread:(screen:HerzigScreen,messages:QxMessage[])=>call(`/threads/${screen}`,'PUT',{messages}),
  reset:()=>call('/reset','POST',{}),
};

/* ───────── Herzig : flux de réponse et actions ───────── */

const BLOCK=/```herzig\n([\s\S]*?)\n```/g;
/** Texte affichable (sans les blocs d’action, ni un bloc encore incomplet) et actions de la réponse. */
export function parseHerzig(text:string):{text:string,actions:HerzigAction[]}{
  const actions:HerzigAction[]=[];
  let clean=text.replace(BLOCK,(_,json:string)=>{try{actions.push(JSON.parse(json))}catch{}return ''});
  const open=clean.indexOf('```herzig');
  if(open>=0)clean=clean.slice(0,open);
  return {text:clean.replace(/\n{3,}/g,'\n\n').trim(),actions};
}

const conversations=new Map<HerzigScreen,string>();
/** Envoie la conversation à Herzig (mode quantx-herzig du chat : quota, budget et contexte gérés par le serveur). */
export function streamHerzig(screen:HerzigScreen,messages:QxMessage[],signal:AbortSignal,chart?:{ticker:string,tf:string,shown:string[],studies?:unknown[]}){
  if(!conversations.has(screen))conversations.set(screen,crypto.randomUUID());
  return streamChat({
    conversationId:conversations.get(screen)!,
    messages:messages.slice(-24).map(m=>({role:m.role,content:m.text})),
    effort:'moyen',model:'aikida-1',personalization:{tone:'direct'},
    mode:'quantx-herzig',quantx:{screen,...(chart?{chart}:{})},
  },signal);
}
