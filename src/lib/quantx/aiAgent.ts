import {read, uid} from '../../storage';
import {createAccountStore, useStore} from '../store';
import {streamChat} from '../api';
import {settingsStore} from '../settings';
import {INDICATORS, OPERATORS, parseRules} from './strategies';
import {backtest} from './backtest';
import {describeRules, freshAgent, runAgent} from './agent-engine';
import {fmtDayTime, fmtMoney, fmtNum, fmtPct, fmtQty, fmtSignedEur} from './format';
import {getInstrument} from './marketData';
import {valuation} from './ledger';
import {portfolioStore} from './portfolio';
import type {AgentEvent, AgentState, Backtest, Reading, Strategy, StrategyRules} from './types';

/**
 * Service IA de QuantX.
 * - Vraie IA (serveur, réservée aux comptes ayant accès à QuantX) : « Demander à l’IA » et la traduction d’une stratégie en règles.
 * - Textes pré-rédigés : explications des actualités et raisons des ordres de l’agent (agent-engine.ts).
 * Si la traduction échoue ou sort du format attendu, une erreur claire est affichée et l’utilisateur saisit les règles à la main.
 */
function request(content:string,mode:'quantx-ask'|'quantx-rules',signal:AbortSignal){
  const s=settingsStore.get();
  return streamChat({conversationId:uid(),messages:[{role:'user',content}],effort:'moyen',model:s.model,personalization:{tone:s.tone},mode},signal);
}

/** Réponse de l’IA, morceau par morceau, à une question posée avec le contexte de l’écran. */
export async function* askAI(question:string,context:string,signal:AbortSignal){
  yield* request(`Contexte (données simulées affichées à l’écran) :\n${context}\n\nQuestion : ${question}`,'quantx-ask',signal);
}

/* ───────── Explications des dépêches (générées une fois, puis gardées) ───────── */

type Explanations={v:1,items:Record<string,string>};
const explanationsStore=createAccountStore<Explanations>({key:'alex-quantx-explanations'},key=>{const e=read<Explanations|null>(key,null);return e?.v===1&&e.items&&typeof e.items==='object'?e:{v:1,items:{}}});
export const cachedExplanation=(id:string):string|undefined=>explanationsStore.get().items[id];
/** Garde les 80 dernières explications : une dépêche n’est jamais expliquée deux fois par l’IA. */
export function saveExplanation(id:string,text:string){
  explanationsStore.set(e=>({v:1,items:Object.fromEntries([...Object.entries(e.items).filter(([k])=>k!==id),[id,text]].slice(-80))}));
}

/** Règles structurées à partir d’une stratégie écrite librement ; l’IA traduit, le schéma (sanitizeRules) valide. */
export async function translateStrategy(text:string,signal:AbortSignal):Promise<StrategyRules>{
  let out='';
  try{for await(const chunk of request(text,'quantx-rules',signal))out+=chunk}
  catch(e){
    if((e as Error).name==='AbortError')throw e;
    const m=(e as Error).message;
    throw new Error(`L’IA n’a pas pu traduire ta stratégie : ${m.charAt(0).toLocaleLowerCase('fr')}${m.slice(1)}`);
  }
  const rules=parseRules(out);
  if(!rules)throw new Error('La réponse de l’IA ne respecte pas le format des règles (actif reconnu et au moins une condition d’entrée). Reformule ta stratégie ou écris les règles à la main.');
  return rules;
}
/** Stratégie proposée par l’IA à partir d’une consigne (prudente, agressive, secteur…). */
export const generateStrategy=(brief:string,signal:AbortSignal)=>translateStrategy(`Propose une stratégie originale et cohérente pour cette consigne : ${brief}. Donne-lui un nom court et explicite, et explique tes choix dans notes.`,signal);

/**
 * Backtest sur les six derniers mois, par le moteur de l’agent (calculé dans le navigateur ; à déplacer côté serveur avec de vraies données).
 * Arrêté à la demi-heure : le résultat est gardé en cache, et les calculs passent un par un en rendant la main entre deux, pour que l’affichage reste fluide.
 */
const backtests=new Map<string,Backtest>();
let queue:Promise<unknown>=Promise.resolve();
export function backtestStrategy(rules:StrategyRules):Promise<Backtest>{
  const at=Math.floor(Date.now()/1_800_000)*1_800_000;
  const key=JSON.stringify([rules.assets,rules.entry,rules.exit,rules.stopLoss,rules.takeProfit,rules.positionSize,at]);
  const hit=backtests.get(key);
  if(hit)return Promise.resolve(hit);
  const run=queue.then(()=>new Promise<Backtest>((resolve,reject)=>setTimeout(()=>{
    try{const b=backtest(rules,at);if(backtests.size>=40)backtests.delete(backtests.keys().next().value!);backtests.set(key,b);resolve(b)}catch(e){reject(e)}
  },16)));
  queue=run.catch(()=>{});
  return run;
}

/* ───────── Stratégies enregistrées ───────── */

export const strategiesStore=createAccountStore<Strategy[]>({key:'alex-quantx-strategies'},key=>{const s=read<Strategy[]>(key,[]);return Array.isArray(s)?s:[]});
export const useStrategies=()=>useStore(strategiesStore);
export function saveStrategy(rules:StrategyRules,source:Strategy['source'],prompt?:string):Strategy{
  const s:Strategy={...rules,id:uid(),source,prompt,created:Date.now(),active:false};
  strategiesStore.set(list=>[s,...list].slice(0,50));
  return s;
}
/** Modifie une stratégie enregistrée sans changer son identifiant (l’agent qui la suit reprend les nouvelles règles). */
export function updateStrategy(id:string,rules:StrategyRules):Strategy|undefined{
  let out:Strategy|undefined;
  strategiesStore.set(list=>list.map(s=>s.id===id?(out={...s,...rules}):s));
  return out;
}
export const deleteStrategy=(id:string)=>strategiesStore.set(list=>list.filter(s=>s.id!==id));

/** Active ou met en pause une stratégie dans l’agent ; une stratégie de la bibliothèque est d’abord copiée dans « Mes stratégies ». */
export function setStrategyActive(strategy:Strategy,active:boolean):Strategy{
  if(strategy.source==='bibliothèque'){const copy=saveStrategy(strategy,'locale',strategy.prompt);strategiesStore.set(list=>list.map(s=>s.id===copy.id?{...s,active}:s));return {...copy,active}}
  strategiesStore.set(list=>list.map(s=>s.id===strategy.id?{...s,active}:s));
  return {...strategy,active};
}

/* ───────── Agent ───────── */

/** Version 1 : une seule stratégie, gardée dans l’agent. Elle rejoint « Mes stratégies » (active si l’agent tournait) et le journal est conservé. */
type AgentV1={v:1,status:'actif'|'pause'|'arrêté',strategy:Strategy|null,startedAt:number,startValue:number,lastBar:number,log:{id:string,at:number,ticker:string,side:'achat'|'vente',qty:number,price:number,currency:'EUR'|'USD',reason:string,pnlEur?:number}[]};
function migrate(a:AgentV1):AgentState{
  const st=a.strategy;
  if(st){
    const active=a.status==='actif';
    strategiesStore.set(list=>list.some(s=>s.id===st.id)?list.map(s=>s.id===st.id?{...s,active}:s):[{...st,source:st.source==='bibliothèque'?'locale':st.source,active},...list]);
  }
  return {v:2,status:a.status==='actif'?'actif':'pause',startedAt:a.startedAt,startValue:a.startValue,lastBar:a.lastBar,
    log:a.log.map(e=>({...e,strategyId:st?.id??'',strategyName:st?.name??'Stratégie',rules:st?describeRules(st):'',trigger:e.side==='achat'?'entrée':'sortie',readings:[]}))};
}
function loadAgent(key:string):AgentState{
  const a=read<AgentState|AgentV1|null>(key,null);
  if(a?.v===2&&Array.isArray(a.log)&&(a.status==='actif'||a.status==='pause'))return a;
  if(a?.v===1&&Array.isArray(a.log))return migrate(a);
  return freshAgent();
}
export const agentStore=createAccountStore<AgentState>({key:'alex-quantx-agent',delay:250},loadAgent);
export const useAgent=()=>useStore(agentStore);

/** Démarrage : l’agent analyse à partir de maintenant (rien n’est rejoué avant). La performance part de la valeur au premier démarrage. */
export function startAgent(){
  const now=Date.now();
  agentStore.set(a=>({...a,status:'actif',lastBar:now,...(a.startedAt?{}:{startedAt:now,startValue:valuation(portfolioStore.get(),now).value})}));
}
/** Arrêt : aucune bougie n’est analysée et la période d’arrêt ne sera pas rejouée ; les positions restent dans le portefeuille. */
export const stopAgent=()=>agentStore.set(a=>({...a,status:'pause'}));
/** Remise à zéro avec le portefeuille démo : agent arrêté, journal vidé. */
export const resetAgent=()=>agentStore.set(freshAgent());

/** Rejoue les bougies closes depuis le dernier passage (rattrapage à l’ouverture de QuantX, 30 jours au plus). */
export function tickAgent(){
  const a=agentStore.get();
  if(a.status!=='actif')return;
  const r=runAgent(a,portfolioStore.get(),strategiesStore.get(),Date.now());
  if(r.agent===a)return;
  if(r.pf!==portfolioStore.get())portfolioStore.set(r.pf);
  agentStore.set(r.agent);
}

/* ───────── Questions sur une décision ───────── */

const SIDE={achat:'achat',vente:'vente',attente:'aucun ordre (signal ignoré)'};
/** Données exactes d’une décision, transmises telles quelles à l’IA : elle explique, elle ne recalcule rien. */
export function decisionContext(e:AgentEvent){
  const i=getInstrument(e.ticker),cur=e.currency,num=(ind:Reading['indicator'],v:number|null)=>v===null?'n.d.':ind==='rsi'?fmtNum(v,1):fmtPct(v,1);
  return [
    `Décision de l’agent QuantX (simulation, argent fictif) sur la bougie d’une heure close le ${fmtDayTime(e.at)}.`,
    `Actif : ${i?.name??e.ticker} (${i?.label??e.ticker}). Action : ${SIDE[e.side]}. Déclencheur : ${e.trigger}.`,
    e.side!=='attente'?`Ordre : ${fmtQty(e.qty)} à ${fmtMoney(e.price,cur)}.`:`Cours : ${fmtMoney(e.price,cur)}.`,
    `Stratégie « ${e.strategyName} »${e.rules?` : ${e.rules}`:''}.`,
    ...e.readings.map(r=>`${INDICATORS[r.indicator].label} : ${num(r.indicator,r.value)} (bougie précédente : ${num(r.indicator,r.prev)}) ; règle « ${OPERATORS[r.op].label} ${r.indicator==='rsi'?fmtNum(r.threshold,0):`${fmtNum(r.threshold,1)} %`} ».`),
    e.levels?`Prix d’entrée ${fmtMoney(e.levels.entry,cur)}${e.levels.stop?`, stop-loss ${fmtMoney(e.levels.stop,cur)}`:''}${e.levels.take?`, take-profit ${fmtMoney(e.levels.take,cur)}`:''}.`:'',
    e.pnlEur!==undefined?`Résultat réalisé : ${fmtSignedEur(e.pnlEur)}, frais inclus.`:'',
    `Raison enregistrée par l’agent : ${e.reason}`,
  ].filter(Boolean).join('\n');
}
export const askDecision=(question:string,e:AgentEvent,signal:AbortSignal)=>askAI(`${question}\n(Explique la décision avec ces seules données ; n’invente aucun chiffre ni aucune règle.)`,decisionContext(e),signal);
