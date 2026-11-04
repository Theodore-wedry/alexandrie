import {freshAgent, runAgent} from '../src/lib/quantx/agent-engine.ts';
import {backtest} from '../src/lib/quantx/backtest.ts';
import {fmtEur, fmtPct} from '../src/lib/quantx/format.ts';
import {apply, capitalAt, fresh, roundQty, unitPrice, valuation, valueAt} from '../src/lib/quantx/ledger.ts';
import {DAY, instrument, local, priceAt, toEur, utcOf} from '../src/lib/quantx/mock/sim.ts';
import {BROKERS, CAPITAL_DEFAULT, CAPITAL_MAX, CAPITAL_MIN, CAPITAL_STEP, EXPERIENCES, HORIZONS, INDICATOR_COLORS, bandOf, LEGACY_KINDS, RISK_PROFILES, SECTORS, START_BANDS, type AlertKind, type BrokerId, type ChartLayout, type ChartPoint, type Drawing, type HerzigScreen, type QxBracket,
  type PlanProposal, type QxAlert, type QxIndicator, type QxMessage, type QxPlan, type QxProfile, type QxReport, type QxState, type RiskProfile} from '../src/lib/quantx/model.ts';
import {TRADABLE, sanitizeRules} from '../src/lib/quantx/strategies.ts';
import type {AgentState, PortfolioState, Side, Strategy, StrategyStatus} from '../src/lib/quantx/types.ts';
import {simulatedBroker} from './brokers/simulated.ts';
import {runBoost, type BoostConfig} from '../src/lib/quantx/boost.ts';
import {cleanStudy, studyDef, studyName} from '../src/lib/quantx/studies.ts';
import {TIMEFRAMES} from '../src/lib/quantx/chart-math.ts';
import {INSTRUMENTS} from '../src/lib/quantx/mock/instruments.ts';

/**
 * Règles de QuantX côté serveur, en fonctions pures : validation de tout ce qui vient du navigateur ou de l’IA,
 * exécution des ordres DÉMO (prix calculés ici, jamais repris du navigateur), versements programmés, agent et comptes rendus.
 * Aucune fonction de ce fichier ne contacte un courtier : il n’existe aucun chemin vers un ordre réel.
 */
export class QuantXError extends Error{status:number;code:string;constructor(message:string,status=400,code='invalid'){super(message);this.status=status;this.code=code}}
const fail=(message:string):never=>{throw new QuantXError(message)};

/** Ce que le serveur garde par utilisateur. `version` : verrou optimiste du portefeuille (deux onglets ouverts). */
export type QxStored={version:number,profile:QxProfile|null,portfolio:PortfolioState|null,agent:AgentState,strategies:Strategy[],indicators:QxIndicator[],
  alerts:QxAlert[],brackets:QxBracket[],layouts:Record<string,ChartLayout>,accounts:{provider:BrokerId,connectedAt:number}[],plans:QxPlan[],reports:QxReport[],threads:Partial<Record<HerzigScreen,QxMessage[]>>,viaApp:boolean,
  /** Aides déjà vues (voir SEEN) : par exemple le bouton d’Herzig qui pulse sur Graphiques tant qu’il n’a pas été ouvert. */seen:string[]};
export const emptyStored=():QxStored=>({version:0,profile:null,portfolio:null,agent:freshAgent(),strategies:[],indicators:[],alerts:[],brackets:[],layouts:{},accounts:[],plans:[],reports:[],threads:{},viaApp:false,seen:[]});
/** Aides dont le serveur retient qu’elles ont été vues. */
export const SEEN=['herzig-graphiques'] as const;
export const markSeen=(s:QxStored,id:unknown):QxStored=>{
  if(!(SEEN as readonly unknown[]).includes(id))fail('Aide inconnue.');
  return (s.seen??[]).includes(id as string)?s:{...s,seen:[...(s.seen??[]),id as string]};
};

export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SCREENS:HerzigScreen[]=['herzig','graphiques','strategies'];
const obj=(v:unknown)=>(v&&typeof v==='object'?v:{}) as Record<string,unknown>;
const str=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const num=(v:unknown,min:number,max:number,fallback:number)=>{const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback};
const oneOf=<T extends string>(v:unknown,list:readonly T[],fallback:T)=>(list as readonly string[]).includes(v as string)?v as T:fallback;
export const id=(v:unknown,what='Identifiant')=>typeof v==='string'&&UUID.test(v)?v.toLowerCase():fail(`${what} invalide.`);
/** Tickers connus et négociables (actions, ETF, cryptos), sans doublon. */
export const tickers=(v:unknown,max:number)=>[...new Set((Array.isArray(v)?v:[]).map(t=>String(t).toUpperCase().trim()).map(t=>TRADABLE.find(x=>x===t||x===`${t}.PA`)??''))].filter(Boolean).slice(0,max);

/* ───────── Validation ───────── */

/** Capital de départ : 1 000 € à 100 000 €, arrondi au millier ; refusé au-delà (pas seulement borné). */
export function cleanCapital(v:unknown){
  const n=Number(typeof v==='string'?v.replace(/[\s\u00A0\u202F]/g,''):v);
  if(!Number.isFinite(n))fail('Indique le capital de départ.');
  if(n>CAPITAL_MAX)fail('Le capital de départ est de 100 000 € au maximum.');
  if(n<CAPITAL_MIN)fail('Le capital de départ est d’au moins 1 000 €.');
  return Math.round(n/CAPITAL_STEP)*CAPITAL_STEP;
}
/** Profil enregistré ; un compte démo encore vierge (aucun ordre, versement ni trade automatique) repart du capital choisi. */
export function applyProfile(s:QxStored,input:unknown,now:number):QxStored{
  const profile=cleanProfile(input,s.profile,now),pf=s.portfolio;
  const untouched=!pf||(!pf.trades.length&&!pf.positions.length&&!(pf.deposits??[]).length&&!pf.auto?.closed.length&&!pf.auto?.open.length);
  return {...s,profile,...(untouched&&(!pf||pf.initial!==profile.startCapital)?{portfolio:fresh(now,profile.startCapital)}:{})};
}
export function cleanProfile(input:unknown,prev:QxProfile|null,now:number):QxProfile{
  const o=obj(input);
  const firstName=str(o.firstName,60)||fail('Indique ton prénom.');
  const sectors=[...new Set((Array.isArray(o.sectors)?o.sectors:[]).filter(s=>(SECTORS as readonly string[]).includes(s as string)) as string[])];
  if(!sectors.length)fail('Choisis au moins un secteur.');
  if(o.ack!==true&&!prev?.ackAt)fail('Coche la case « version test » pour continuer.');
  const startCapital=o.startCapital===undefined||o.startCapital===null?prev?.startCapital??CAPITAL_DEFAULT:cleanCapital(o.startCapital);
  return {firstName,lastName:str(o.lastName,60),sectors,risk:oneOf(o.risk,RISK_PROFILES.map(r=>r.id),'equilibre'),
    startBand:o.startCapital!==undefined?bandOf(startCapital):oneOf(o.startBand,START_BANDS,prev?.startBand??START_BANDS[1]),startCapital,monthly:Math.round(num(o.monthly,0,100_000,0)),
    horizon:oneOf(o.horizon,HORIZONS,'5 ans'),experience:oneOf(o.experience,EXPERIENCES,'Un peu'),
    watchlist:prev?.watchlist??['NVDA','AAPL','BTC','ETH','AIR.PA'],ackAt:prev?.ackAt||now,created:prev?.created||now,updated:now};
}

/** Indicateur de « Mes indicateurs » : un type de la bibliothèque, paramètres bornés par cleanStudy. */
export function cleanIndicator(input:unknown,pathId:string,now:number):QxIndicator{
  const o=obj(input);
  const legacy=(LEGACY_KINDS as readonly string[]).includes(o.kind as string);
  const params=obj(o.params);
  // Anciens indicateurs : `period` seul ; un type de la bibliothèque sinon.
  const study=cleanStudy({type:o.kind,params:legacy?{period:o.period??params.period}:params,color:o.color})??fail('Type d’indicateur inconnu.');
  const def=studyDef(study.type)!,period=Math.round(num(study.params.period??o.period,2,200,21));
  const base={id:id(pathId),name:str(o.name,40)||studyName({type:study.type,params:study.params}),kind:study.type,period,
    color:/^#[0-9A-Fa-f]{6}$/.test(String(o.color))?String(o.color):INDICATOR_COLORS[0],created:num(o.created,1,now,now)};
  return legacy&&def.params.length===1?{...base,period:Math.min(200,Math.max(2,period))}:{...base,params:study.params};
}

/* ───────── Graphiques enregistrés (indicateurs et tracés par actif) ───────── */

const LAYOUT_TICKERS=30,LAYOUT_BYTES=500_000;
const point=(v:unknown):ChartPoint|null=>{const o=obj(v),t=Number(o.t),p=Number(o.p);return Number.isFinite(t)&&Number.isFinite(p)&&t>0&&p>0&&p<1e9?{t:Math.round(t),p:Number(p.toPrecision(10))}:null};
/** Un tracé valide, ou null : forme connue, points dans des bornes raisonnables, texte court. */
export function cleanDrawing(v:unknown):Drawing|null{
  const o=obj(v),kind=String(o.kind),did=str(o.id,40)||crypto.randomUUID();
  const a=point(o.a),b=point(o.b),c=point(o.c);
  if(['trend','ray','extended','arrow','fib','ruler','rect'].includes(kind))return a&&b?{id:did,kind:kind as 'trend',a,b}:null;
  if(kind==='channel')return a&&b&&c?{id:did,kind,a,b,c}:null;
  if(['hline','hray','vline'].includes(kind))return a?{id:did,kind:kind as 'hline',a}:null;
  if(kind==='text'){const text=str(o.text,60);return a&&text?{id:did,kind,a,text}:null}
  if(kind==='brush'){const pts=(Array.isArray(o.pts)?o.pts:[]).slice(0,300).map(point).filter((x):x is ChartPoint=>x!==null);return pts.length>1?{id:did,kind,pts}:null}
  return null;
}
export function cleanLayout(input:unknown,now:number):ChartLayout{
  const o=obj(input);
  const studies=(Array.isArray(o.studies)?o.studies:[]).slice(0,20).flatMap(x=>{const s=cleanStudy(x);return s?[{...s,id:str(obj(x).id,40)||crypto.randomUUID()}]:[]});
  const drawings=(Array.isArray(o.drawings)?o.drawings:[]).slice(0,80).map(cleanDrawing).filter((x):x is Drawing=>x!==null);
  return {studies,drawings,updated:now};
}
/** Ajoute (ou retire, si vide) le graphique d’un actif ; garde les plus récents sous les limites de nombre et de taille. */
export function putLayout(all:Record<string,ChartLayout>,ticker:string,layout:ChartLayout){
  if(!INSTRUMENTS.some(i=>i.ticker===ticker))fail('Actif inconnu.');
  const next={...all};delete next[ticker];
  if(layout.studies.length||layout.drawings.length)next[ticker]=layout;
  const keys=Object.keys(next).sort((a,b)=>next[b].updated-next[a].updated);
  for(const k of keys.slice(LAYOUT_TICKERS))delete next[k];
  while(Object.keys(next).length>1&&JSON.stringify(next).length>LAYOUT_BYTES){const old=Object.keys(next).sort((a,b)=>next[a].updated-next[b].updated)[0];if(old===ticker)break;delete next[old]}
  if(JSON.stringify(next).length>LAYOUT_BYTES)fail('Trop de tracés sur ce graphique : supprime-en quelques-uns.');
  return next;
}

export function cleanAlert(input:unknown,pathId:string,now:number):QxAlert{
  const o=obj(input);
  const ticker=tickers([o.ticker],1)[0]??fail('Actif inconnu.');
  const kind=oneOf<AlertKind>(o.kind,['rsi_below','rsi_above','price_below','price_above'],'rsi_below');
  const value=kind.startsWith('rsi')?num(o.value,1,99,30):num(o.value,0.0001,1e7,NaN);
  if(!Number.isFinite(value))fail('Seuil de prix invalide.');
  return {id:id(pathId),ticker,kind,value,timeframe:oneOf(o.timeframe,TIMEFRAMES,'1J'),created:num(o.created,1,now,now),
    ...(typeof o.triggeredAt==='number'&&o.triggeredAt>0?{triggeredAt:Math.min(o.triggeredAt,now)}:{})};
}

/** Stratégie reçue : règles revalidées, test sur 6 mois recalculé ici (le chiffre affiché ne vient jamais du navigateur). */
export function cleanStrategy(input:unknown,pathId:string,prev:Strategy|undefined,now:number):Strategy{
  const o=obj(input);
  const rules=sanitizeRules(o.rules??o)??fail('Stratégie incomplète : il faut au moins un actif et une condition d’entrée.');
  const status=oneOf<StrategyStatus>(o.status,['brouillon','active','pause'],prev?.status??'brouillon');
  const same=prev&&JSON.stringify(prevRules(prev))===JSON.stringify(rules);
  const {curve:_c,...test}=same&&prev.test?{...prev.test,curve:[]}:backtest(rules,now);
  return {...rules,id:id(pathId),source:'ia',prompt:str(o.prompt,600)||prev?.prompt,created:prev?.created??now,status,active:status==='active',test,
    activatedAt:status==='active'?(prev?.status==='active'?prev.activatedAt??now:now):prev?.activatedAt};
}
const prevRules=(s:Strategy)=>sanitizeRules(s);

/** Comptes gratuits : 2 stratégies au plus (supprimer en libère une). Les offres payantes et l’administrateur n’ont pas de limite. */
export const FREE_STRATEGIES=2;
/** Nom obligatoire (3 à 40 caractères, unique pour ce compte) et limite de l’offre Gratuit, vérifiés à l’enregistrement. */
export function guardStrategy(list:Strategy[],next:Strategy,limited:boolean){
  const prev=list.find(s=>s.id===next.id),name=next.name.trim();
  if(!prev||prev.name!==next.name){
    if(name.length<3||name.length>40)fail('Donne un nom à ta stratégie : entre 3 et 40 caractères.');
    if(list.some(s=>s.id!==next.id&&s.name.trim().toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr')))fail(`Tu as déjà une stratégie nommée « ${name} ». Choisis un autre nom.`);
  }
  if(limited&&!prev&&list.length>=FREE_STRATEGIES)
    throw new QuantXError(`Avec l’offre Gratuit, tu peux garder ${FREE_STRATEGIES} stratégies. Supprimes-en une, ou passe à une offre payante pour en créer autant que tu veux.`,402,'strategy_limit');
}

export function cleanThread(input:unknown):QxMessage[]{
  const list=Array.isArray(obj(input).messages)?obj(input).messages as unknown[]:[];
  return list.slice(-120).map(raw=>{const m=obj(raw);return {id:str(m.id,64)||crypto.randomUUID(),role:m.role==='assistant'?'assistant':'user',text:str(m.text,20_000),...(typeof m.at==='number'&&m.at>0?{at:m.at}:{})} as QxMessage}).filter(m=>m.text);
}

/**
 * Plan d’Herzig : la répartition est ramenée à 100 %, les achats limités aux actifs connus et aux liquidités démo disponibles.
 * Utilisé deux fois : quand l’IA propose (outil), et quand l’utilisateur clique sur « Valider et lancer ».
 */
export function cleanPlan(input:unknown,cash:number):PlanProposal{
  const o=obj(input);
  const slices=(Array.isArray(o.slices)?o.slices:[]).slice(0,6).map(raw=>{const s=obj(raw);return {label:str(s.label,40),pct:num(s.pct,0,100,0),tickers:tickers(s.tickers,6),why:str(s.why,160)}}).filter(s=>s.label&&s.pct>0);
  if(!slices.length)fail('Le plan n’a pas de répartition.');
  const total=slices.reduce((n,s)=>n+s.pct,0);
  let rounded=slices.map(s=>({...s,pct:Math.round(s.pct/total*100)}));
  rounded[0]={...rounded[0],pct:rounded[0].pct+100-rounded.reduce((n,s)=>n+s.pct,0)};
  rounded=rounded.filter(s=>s.pct>0);
  const initialEur=Math.round(num(o.initialEur,0,10_000_000,0));
  let budget=Math.min(cash,initialEur||cash);
  const buys=(Array.isArray(o.buys)?o.buys:[]).slice(0,12).flatMap(raw=>{
    const b=obj(raw),ticker=tickers([b.ticker],1)[0];
    const amountEur=Math.floor(Math.min(num(b.amountEur,0,1e7,0),budget)*100)/100;
    if(!ticker||amountEur<1)return [];
    budget-=amountEur;
    return [{ticker,amountEur,reason:str(b.reason,160)||'Prévu par le plan.'}];
  });
  return {title:str(o.title,80)||'Plan d’Herzig',risk:oneOf<RiskProfile>(o.risk,RISK_PROFILES.map(r=>r.id),'equilibre'),initialEur,
    monthlyEur:Math.round(num(o.monthlyEur,0,100_000,0)),day:Math.round(num(o.day,1,28,5)),horizonYears:Math.round(num(o.horizonYears,1,40,5)),
    guardrailPct:Math.round(num(o.guardrailPct,5,50,15)),slices:rounded,buys};
}

/* ───────── Dates (heure de Paris) ───────── */

const parisDay=(t:number)=>local('paris',t).day;
const weekdayOf=(day:number)=>(day+4)%7;
const isoDay=(day:number)=>new Date(day*DAY).toISOString().slice(0,10);
/** Prochain jour `dom` du mois à 9 h (Paris), strictement après `after`. */
export function nextMonthly(dom:number,after:number){
  const d=new Date(parisDay(after)*DAY);
  for(let m=0;m<3;m++){
    const day=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+m,dom)/DAY,at=utcOf('paris',day,540);
    if(at>after)return at;
  }
  return after+31*DAY;
}

/* ───────── Ordres démo ───────── */

/** Ordre manuel démo : quantité validée, prix et frais calculés par le serveur. */
export function manualOrder(pf:PortfolioState,input:unknown,now:number):PortfolioState{
  const o=obj(input);
  const ticker=tickers([o.ticker],1)[0]??fail('Actif inconnu.');
  const side=oneOf<Side>(o.side,['achat','vente'],'achat');
  const r=apply(pf,{ticker,side,qty:num(o.qty,0,1e9,0),at:now,source:'manuel'});
  if('error' in r)fail(r.error);
  return r.state;
}

/**
 * Stop loss / take profit d’une position manuelle : le stop sous le cours actuel, l’objectif au-dessus (prix dans la devise de l’actif).
 * Deux valeurs vides : on retire la protection. Le prix de référence est celui du serveur, jamais celui du navigateur.
 */
export function cleanBracket(input:unknown,pf:PortfolioState,now:number):{ticker:string,bracket:QxBracket|null}{
  const o=obj(input);
  const ticker=tickers([o.ticker],1)[0]??fail('Actif inconnu.');
  const price=priceAt(ticker,now),level=(v:unknown)=>v===null||v===undefined||v===''?undefined:num(v,0,1e9,NaN);
  const sl=level(o.sl),tp=level(o.tp);
  if(sl===undefined&&tp===undefined)return {ticker,bracket:null};
  if(!pf.positions.some(p=>p.ticker===ticker&&p.source==='manuel'))fail('Achète d’abord cet actif pour poser un stop loss ou un take profit.');
  if(sl!==undefined&&!(sl>0&&sl<price))fail('Le stop loss doit être sous le cours actuel.');
  if(tp!==undefined&&!(tp>price))fail('Le take profit doit être au-dessus du cours actuel.');
  return {ticker,bracket:{ticker,...(sl!==undefined?{sl}:{}),...(tp!==undefined?{tp}:{}),created:now,checkedAt:now}};
}
export const putBracket=(list:QxBracket[],ticker:string,b:QxBracket|null)=>[...list.filter(x=>x.ticker!==ticker),...(b?[b]:[])];

/** Pas de vérification des stops : cinq minutes, sur 30 jours au plus (rattrapage à l’ouverture). */
const BRACKET_STEP=300_000,BRACKET_SPAN=30*DAY;
/** Stops et objectifs atteints depuis la dernière vérification : la position manuelle est vendue en démo, au cours du moment. */
export function runBrackets(pf:PortfolioState,brackets:QxBracket[],now:number){
  let state=pf,changed=false;
  const left:QxBracket[]=[];
  for(const b of brackets){
    const pos=state.positions.find(p=>p.ticker===b.ticker&&p.source==='manuel');
    if(!pos){changed=true;continue}
    let hit:{at:number,why:string}|null=null;
    for(let t=Math.max(b.checkedAt,now-BRACKET_SPAN)+BRACKET_STEP;t<=now&&!hit;t+=BRACKET_STEP){
      const p=priceAt(b.ticker,t);
      if(b.sl!==undefined&&p<=b.sl)hit={at:t,why:'Stop loss atteint'};
      else if(b.tp!==undefined&&p>=b.tp)hit={at:t,why:'Take profit atteint'};
    }
    if(hit){
      const r=apply(state,{ticker:b.ticker,side:'vente',qty:pos.qty,at:hit.at,source:'manuel',reason:hit.why});
      if(!('error' in r)){state=r.state;changed=true;continue}
    }
    const checkedAt=now-(now-b.checkedAt)%BRACKET_STEP;
    if(checkedAt!==b.checkedAt)changed=true;
    left.push({...b,checkedAt});
  }
  return {pf:state,brackets:changed?left:brackets,changed};
}

/** Moyens de paiement de démonstration affichés dans l’interface : aucun paiement, aucun vrai numéro. Retrait : cartes seulement. */
export const PAY_METHODS={visa:'Visa •••• 222',mastercard:'Mastercard •••• 4821',applepay:'Apple Pay',googlepay:'Google Pay'} as const;
const CARDS=['visa','mastercard'] as const;
/**
 * Ajout ou retrait d’argent fictif : un versement positif ou négatif, retiré de la courbe de performance.
 * Cartes de démonstration réservées à l’administrateur ; les autres comptes saisissent un montant, solde total plafonné à 100 000 €.
 */
export const CASH_CAP=100_000;
export function cashMove(pf:PortfolioState,input:unknown,now:number,admin=false):PortfolioState{
  const o=obj(input);
  const out=oneOf(o.direction,['ajout','retrait'] as const,'ajout')==='retrait';
  const amount=Math.round(num(o.amount,0,100_000,0)*100)/100;
  if(amount<1)fail('Indique un montant d’au moins 1 €.');
  if(out&&amount>pf.cash+1e-9)fail(`Tu ne peux retirer que tes liquidités : ${fmtEur(pf.cash)}.`);
  let label:string;
  if(admin){
    const method=out?oneOf(o.method,CARDS,'visa'):oneOf(o.method,Object.keys(PAY_METHODS) as (keyof typeof PAY_METHODS)[],'visa');
    label=`${out?'Retrait':'Ajout'} · ${PAY_METHODS[method]}`;
  }else{
    const room=Math.max(0,CASH_CAP-valuation(pf,now).value);
    if(!out&&amount>room+1e-6)fail(room<1?'Ton solde démo a atteint le plafond de 100 000 €.':`Ton solde démo est plafonné à 100 000 € : tu peux encore ajouter ${fmtEur(Math.floor(room*100)/100)}.`);
    label=`${out?'Retrait':'Ajout'} d’argent démo`;
  }
  return {...pf,cash:Math.round((pf.cash+(out?-amount:amount))*100)/100,deposits:[...(pf.deposits??[]),{at:now,amount:out?-amount:amount,label}]};
}

/** Exécute en démo les achats d’un plan validé ; renvoie le portefeuille et les achats réellement passés. */
export function executePlan(pf:PortfolioState,plan:PlanProposal,now:number){
  let state=pf;
  const done:{ticker:string,qty:number,valueEur:number}[]=[],skipped:string[]=[];
  for(const b of plan.buys){
    const inst=instrument(b.ticker),unit=toEur(priceAt(b.ticker,now),inst.currency,now)*1.001;
    const qty=roundQty(b.ticker,Math.min(b.amountEur,state.cash)/unit);
    const r=qty>0?apply(state,{ticker:b.ticker,side:'achat',qty,at:now,source:'herzig',reason:b.reason}):{state,error:'trop faible'};
    if('error' in r){skipped.push(b.ticker);continue}
    state=r.state;done.push({ticker:b.ticker,qty:r.trade.qty,valueEur:r.trade.valueEur});
  }
  return {portfolio:state,done,skipped};
}

/* ───────── Synchronisation : versements, agent, comptes rendus ───────── */

/** Agent actif dès qu’une stratégie est active ; démarre (ou s’arrête) avec elles. */
export function syncAgent(agent:AgentState,pf:PortfolioState,strategies:Strategy[],now:number):AgentState{
  const on=strategies.some(s=>s.status==='active');
  if(on&&agent.status!=='actif')return {...agent,status:'actif',startedAt:agent.startedAt||now,startValue:agent.startValue||valueAt(pf,now),lastBar:now};
  if(!on&&agent.status==='actif')return {...agent,status:'pause'};
  return agent;
}

/** Compte rendu de la semaine écoulée (lundi 8 h, heure de Paris), rédigé par le code à partir des chiffres : aucun appel à l’IA. */
export function weeklyReport(pf:PortfolioState,now:number):QxReport|null{
  const today=parisDay(now),monday=today-(weekdayOf(today)+6)%7,at=utcOf('paris',monday,480);
  if(now<at)return null;
  const from=at-7*DAY;
  if(pf.startedAt>from||!pf.trades.length)return null;
  const v0=valueAt(pf,from),v1=valueAt(pf,at)-(capitalAt(pf,at)-capitalAt(pf,from));
  const perfPct=(v1/v0-1)*100;
  const seen=new Set<string>();
  const moves=pf.positions.filter(p=>!seen.has(p.ticker)&&seen.add(p.ticker)).map(p=>({t:p.ticker,chg:(unitPrice(pf,p,at)/unitPrice(pf,p,from)-1)*100})).sort((a,b)=>b.chg-a.chg);
  const orders=pf.trades.filter(t=>t.at>from&&t.at<=at).length;
  const parts=[`Semaine ${perfPct>=0?'en hausse':'en baisse'} de ${fmtPct(perfPct,1)} (${fmtEur(v1-v0)}).`];
  if(moves.length){
    const best=moves[0],worst=moves.at(-1)!;
    parts.push(`${perfPct>=0?'Portée par':'Le meilleur soutien :'} ${instrument(best.t).name} (${fmtPct(best.chg,1)}).`);
    if(worst.t!==best.t&&worst.chg<0)parts.push(`Point faible : ${instrument(worst.t).name} (${fmtPct(worst.chg,1)}).`);
  }
  parts.push(orders?`${orders} ordre${orders>1?'s':''} passé${orders>1?'s':''}, en démo.`:'Aucun ordre cette semaine.');
  parts.push(Math.abs(perfPct)>=5?'Mouvement marqué : regarde si la répartition te convient encore.':'Rien à changer : le plan suit son cours.');
  return {week:isoDay(monday),perfPct,text:parts.join(' '),created:now};
}

/**
 * À chaque lecture de l’état : versements programmés échus (12 au plus), agent rejoué jusqu’à maintenant, compte rendu du lundi.
 * Renvoie l’état à jour et `changed` s’il faut l’enregistrer.
 */
export function sync(stored:QxStored,now:number,boost:BoostConfig|null=null):{stored:QxStored,changed:boolean}{
  let pf=withBoost(stored.portfolio??fresh(now),boost),changed=!stored.portfolio;
  const plans=stored.plans.map(plan=>{
    if(plan.status!=='actif'||!plan.monthlyEur||!plan.nextContribution)return plan;
    let next=plan.nextContribution;
    for(let i=0;i<12&&next<=now;i++){
      pf={...pf,cash:pf.cash+plan.monthlyEur,deposits:[...(pf.deposits??[]),{at:next,amount:plan.monthlyEur,label:`Versement programmé · ${plan.title}`}]};
      next=nextMonthly(plan.day,next);changed=true;
    }
    if(next<=now)next=nextMonthly(plan.day,now);
    return next===plan.nextContribution?plan:{...plan,nextContribution:next};
  });
  const guarded=runBrackets(pf,stored.brackets??[],now);
  if(guarded.changed){pf=guarded.pf;changed=true}
  let agent=syncAgent(stored.agent,pf,stored.strategies,now);
  if(agent!==stored.agent)changed=true;
  const ran=runAgent(agent,pf,stored.strategies,now);
  if(ran.agent!==agent){agent=ran.agent;pf=ran.pf;changed=true}
  // Boost : trades automatiques des heures écoulées (ouvertures si actif, fermetures toujours).
  const boosted=runBoost(pf,boost!==null,{sectors:stored.profile?.sectors??[],watchlist:stored.profile?.watchlist??[]},now);
  if(boosted!==pf){pf=boosted;changed=true}
  let reports=stored.reports;
  const report=weeklyReport(pf,now);
  if(report&&!reports.some(r=>r.week===report.week)){reports=[report,...reports].slice(0,26);changed=true}
  // `boost` n’est jamais enregistré : il est reposé à chaque lecture d’après la configuration du serveur.
  return {stored:{...stored,portfolio:changed?withBoost(pf,null):stored.portfolio&&withBoost(stored.portfolio,null),agent,plans,reports,brackets:guarded.brackets},changed};
}
/** Données fictives posées (ou retirées) par le serveur : seule source de `portfolio.boost`. */
export function withBoost(pf:PortfolioState,boost:BoostConfig|null):PortfolioState{
  if(boost)return {...pf,boost};
  if(!pf.boost)return pf;
  const {boost:_b,...rest}=pf;return rest;
}

/** État envoyé au navigateur : soldes des comptes reliés lus auprès du connecteur (simulé), fils de discussion complets. */
export async function toState(stored:QxStored,now:number,boost:BoostConfig|null=null):Promise<QxState>{
  const accounts=await Promise.all(stored.accounts.map(async a=>{
    const meta=BROKERS.find(b=>b.id===a.provider)!,bal=await simulatedBroker.balances(a.provider);
    return {provider:a.provider,name:meta.name,kind:meta.kind,balanceEur:bal.totalEur,connectedAt:a.connectedAt,simulated:true as const};
  }));
  return {profile:stored.profile,portfolio:withBoost(stored.portfolio??fresh(now),boost),agent:stored.agent,strategies:stored.strategies,indicators:stored.indicators,alerts:stored.alerts,brackets:stored.brackets??[],layouts:stored.layouts??{},
    accounts,plans:stored.plans,reports:stored.reports,threads:{herzig:stored.threads.herzig??[],graphiques:stored.threads.graphiques??[],strategies:stored.threads.strategies??[]},viaApp:stored.viaApp,seen:stored.seen??[]};
}
