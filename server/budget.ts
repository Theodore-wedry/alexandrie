import {MODEL_IDS, priceFor, type Settings, type Tier} from './config.ts';
import type {Data} from './store.ts';

/** Ce que l’API renvoie dans `usage` (champs utiles au calcul du coût). */
export type UsageLike={
  input_tokens:number,
  output_tokens:number,
  cache_creation_input_tokens?:number|null,
  cache_read_input_tokens?:number|null,
  iterations?:Array<{type:string,model?:string|null,input_tokens:number,output_tokens?:number,cache_creation_input_tokens?:number|null,cache_read_input_tokens?:number|null}>|null,
};

function partCost(model:string,u:{input_tokens:number,output_tokens?:number,cache_creation_input_tokens?:number|null,cache_read_input_tokens?:number|null}){
  const write=u.cache_creation_input_tokens??0,read=u.cache_read_input_tokens??0;
  const p=priceFor(model,u.input_tokens+write+read);
  return (u.input_tokens*p.input+write*p.cacheWrite+read*p.cacheRead+(u.output_tokens??0)*p.output)/1e6;
}

/**
 * Coût réel d’une réponse en USD, au tarif officiel du modèle qui l’a produite.
 * Si un repli de sécurité a fait intervenir un autre modèle, chaque étape est comptée à son propre tarif.
 */
export function costUsd(requestedModel:string,usage:UsageLike){
  const steps=usage.iterations?.filter(i=>i.type==='message'||i.type==='fallback_message');
  if(steps?.length)return steps.reduce((sum,i)=>sum+partCost(i.model||requestedModel,i),0);
  return partCost(requestedModel,usage);
}

/** Estimation prudente des jetons d’entrée : ~3 caractères par jeton, plus les fichiers joints. */
export function estimateInputTokens(chars:number,attachments:{kind:string,bytes:number}[]){
  let tokens=Math.ceil(chars/3)+400;
  for(const a of attachments){
    if(a.kind==='image')tokens+=1600;
    else if(a.kind==='pdf')tokens+=Math.ceil(a.bytes/20);
    else tokens+=Math.ceil(a.bytes/3);
  }
  return tokens;
}

/** Pire cas : toutes les entrées facturées plein tarif et la sortie au maximum autorisé. */
export function worstCaseUsd(tier:Tier,inputTokens:number,settings:Settings){
  const p=priceFor(MODEL_IDS[tier],inputTokens);
  return (inputTokens*p.input+settings.maxTokens[tier]*p.output)/1e6;
}

export type BudgetState={spentUsd:number,reservedUsd:number,tierSpentUsd:Record<Tier,number>,tierReservedUsd:Record<Tier,number>,opusRequests:number,totalRequests:number};

export function budgetState(data:Data,reserved:{all:number}&Record<Tier,number>):BudgetState{
  return {
    spentUsd:data.totals.costUsd,reservedUsd:reserved.all,
    tierSpentUsd:{haiku:data.tiers.haiku.costUsd,sonnet:data.tiers.sonnet.costUsd,opus:data.tiers.opus.costUsd},
    tierReservedUsd:{haiku:reserved.haiku,sonnet:reserved.sonnet,opus:reserved.opus},
    opusRequests:data.tiers.opus.requests,totalRequests:data.totals.requests,
  };
}

export type Decision={ok:true,tier:Tier,estimateUsd:number,notes:string[]}|{ok:false,reason:'budget'};

const eur=(usd:number,s:Settings)=>usd*s.eurPerUsd;
const COST_ORDER:Tier[]=['haiku','sonnet','opus'];
const LABEL:Record<Tier,string>={haiku:'Haiku',sonnet:'Sonnet',opus:'Opus'};

function enabled(t:Tier,s:Settings){return t==='haiku'?s.haikuEnabled:t==='sonnet'?s.sonnetEnabled:s.opusEnabled}
function tierCap(t:Tier,s:Settings){return t==='opus'?s.opusBudgetEur:t==='haiku'?s.haikuBudgetEur:s.sonnetBudgetEur}

/**
 * Applique les garde-fous au niveau proposé par le classement. Ordre d’essai : le niveau proposé,
 * puis le niveau par défaut, puis les niveaux moins chers, et en dernier recours les autres modèles actifs.
 * Chaque niveau doit être actif, rester sous son plafond propre (et, pour Opus, sous sa part de ~10 %),
 * et le budget global restant doit couvrir le pire cas. Si aucun ne passe, la requête est refusée.
 */
export function decide(candidate:Tier,inputTokens:number,settings:Settings,state:BudgetState):Decision{
  const notes:string[]=[];
  const rank=COST_ORDER.indexOf(candidate);
  const order=[...new Set<Tier>([candidate,settings.defaultTier,...COST_ORDER.slice(0,rank).reverse(),...COST_ORDER])];
  for(const tier of order){
    const usd=worstCaseUsd(tier,inputTokens,settings);
    const cap=tierCap(tier,settings);
    if(!enabled(tier,settings)){notes.push(`${LABEL[tier]} désactivé`);continue}
    if(tier==='opus'){
      // Part d’Opus calculée sur au moins 10 requêtes, pour que les premières ne l’ouvrent pas à 100 %.
      const share=(state.opusRequests+1)/Math.max(state.totalRequests+1,10);
      if(share>settings.opusMaxShare){notes.push(`part d’Opus atteinte (${Math.round(settings.opusMaxShare*100)} %)`);continue}
    }
    if(cap!==null&&eur(state.tierSpentUsd[tier]+state.tierReservedUsd[tier]+usd,settings)>cap){notes.push(`budget ${LABEL[tier]} atteint`);continue}
    if(eur(state.spentUsd+state.reservedUsd+usd,settings)>settings.budgetEur){notes.push(`budget global trop bas pour ${LABEL[tier]}`);continue}
    if(tier!==candidate)notes.push(`${LABEL[candidate]} → ${LABEL[tier]}`);
    return {ok:true,tier,estimateUsd:usd,notes};
  }
  return {ok:false,reason:'budget'};
}
