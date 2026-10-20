import {read, uid} from '../../storage';
import {createAccountStore, useStore} from '../store';
import {streamChat} from '../api';
import {settingsStore} from '../settings';
import {backtest, parseRules} from './strategies';
import {freshAgent, runAgent} from './agent-engine';
import {valuation} from './ledger';
import {portfolioStore} from './portfolio';
import type {AgentState, Backtest, Strategy, StrategyRules} from './types';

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

/** Backtest sur les six derniers mois (calculé dans le navigateur ; à déplacer côté serveur avec de vraies données). */
export async function backtestStrategy(rules:StrategyRules):Promise<Backtest>{
  await new Promise(r=>setTimeout(r,60));
  return backtest(rules,Date.now());
}

/* ───────── Stratégies enregistrées ───────── */

export const strategiesStore=createAccountStore<Strategy[]>({key:'alex-quantx-strategies'},key=>{const s=read<Strategy[]>(key,[]);return Array.isArray(s)?s:[]});
export const useStrategies=()=>useStore(strategiesStore);
export function saveStrategy(rules:StrategyRules,source:Strategy['source'],prompt?:string):Strategy{
  const s:Strategy={...rules,id:uid(),source,prompt,created:Date.now()};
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

/* ───────── Agent ───────── */

const validAgent=(a:AgentState|null):a is AgentState=>!!a&&a.v===1&&Array.isArray(a.log)&&['actif','pause','arrêté'].includes(a.status);
export const agentStore=createAccountStore<AgentState>({key:'alex-quantx-agent',delay:250},key=>{const a=read<AgentState|null>(key,null);return validAgent(a)?a:freshAgent()});
export const useAgent=()=>useStore(agentStore);

export function startAgent(strategy:Strategy){
  const now=Date.now();
  agentStore.set(a=>({...a,status:'actif',strategy,startedAt:now,startValue:valuation(portfolioStore.get(),now).value,lastBar:now}));
}
export const pauseAgent=()=>agentStore.set(a=>({...a,status:'pause'}));
/** Reprise : la période de pause n’est pas rattrapée. */
export const resumeAgent=()=>agentStore.set(a=>({...a,status:'actif',lastBar:Date.now()}));
/** Arrêt : les positions ouvertes restent dans le portefeuille. */
export const stopAgent=()=>agentStore.set(a=>({...a,status:'arrêté'}));
/** Remise à zéro avec le portefeuille démo : agent arrêté, journal vidé. */
export const resetAgent=()=>agentStore.set(freshAgent());

/** Analyse les bougies closes depuis le dernier passage (rattrapage au retour sur la page, 48 h au plus). */
export function tickAgent(){
  const a=agentStore.get();
  if(a.status!=='actif')return;
  const r=runAgent(a,portfolioStore.get(),Date.now());
  if(r.events.length)portfolioStore.set(r.pf);
  if(r.agent!==a)agentStore.set(r.agent);
}
