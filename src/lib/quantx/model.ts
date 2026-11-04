import type {AgentState, PortfolioState, Strategy, StrategyRules} from './types.ts';
import type {StudyInstance} from './studies.ts';

/**
 * Données QuantX enregistrées par le serveur, par utilisateur (Supabase ou fichier JSON) : formes partagées
 * entre le navigateur et le serveur. Le portefeuille est toujours une démo : aucun ordre réel n’existe dans ce modèle.
 */
export type RiskProfile='prudent'|'equilibre'|'dynamique'|'audacieux';
export const RISK_PROFILES:{id:RiskProfile,label:string,desc:string,level:number}[]=[
  {id:'prudent',label:'Prudent',desc:'Je veux surtout ne pas perdre. Peu de risque, gains modérés.',level:1},
  {id:'equilibre',label:'Équilibré',desc:'Un peu de risque pour un peu plus de rendement.',level:2},
  {id:'dynamique',label:'Dynamique',desc:'J’accepte des baisses passagères pour viser plus haut.',level:3},
  {id:'audacieux',label:'Audacieux',desc:'Je cherche le maximum, même si ça secoue fort.',level:4},
];
export const SECTORS=['Tech','Crypto','Luxe','Énergie','Santé','Industrie','Banques','Immobilier','ETF Monde'] as const;
export const START_BANDS=['Moins de 1 000 €','1 000 – 5 000 €','5 000 – 20 000 €','Plus de 20 000 €'] as const;
/** Capital de départ du compte démo, choisi à l’inscription : de 1 000 € à 100 000 €, par paliers de 1 000 € (argent fictif). */
export const CAPITAL_MIN=1_000,CAPITAL_MAX=100_000,CAPITAL_STEP=1_000,CAPITAL_DEFAULT=10_000;
export const CAPITAL_SHORTCUTS=[5_000,10_000,50_000,100_000] as const;
/** Tranche d’anciens profils correspondant à un capital (gardée pour l’affichage et la compatibilité). */
export const bandOf=(capital:number)=>capital<5_000?START_BANDS[1]:capital<20_000?START_BANDS[2]:START_BANDS[3];
export const HORIZONS=['1 an','3 ans','5 ans','10 ans +'] as const;
export const EXPERIENCES=['Jamais','Un peu','Souvent'] as const;

export type QxProfile={firstName:string,lastName:string,sectors:string[],risk:RiskProfile,startBand:string,/** Capital de départ du compte démo (€). */startCapital:number,monthly:number,horizon:string,experience:string,
  watchlist:string[],/** Case « version test » cochée. */ackAt:number,created:number,updated:number};

/**
 * Indicateur de la liste « Mes indicateurs » : un type de la bibliothèque (studies.ts) et ses paramètres.
 * Les quatre types d’origine (ema, sma, high, low) gardent `period` seul ; les autres ont `params`.
 */
export type IndicatorKind=string;
export const LEGACY_KINDS=['ema','sma','high','low'] as const;
export type QxIndicator={id:string,name:string,kind:IndicatorKind,period:number,params?:Record<string,number>,color:string,created:number};

/** Tracés à la main, ancrés en temps (ms) et en prix (devise de l’actif) : valables dans toutes les unités de temps. */
export type ChartPoint={t:number,p:number};
export type Drawing=
  |{id:string,kind:'trend'|'ray'|'extended'|'arrow'|'fib'|'ruler'|'rect',a:ChartPoint,b:ChartPoint}
  |{id:string,kind:'channel',a:ChartPoint,b:ChartPoint,c:ChartPoint}
  |{id:string,kind:'hline'|'hray'|'vline',a:ChartPoint}
  |{id:string,kind:'brush',pts:ChartPoint[]}
  |{id:string,kind:'text',a:ChartPoint,text:string};
/** Graphique d’un actif, enregistré par le serveur pour chaque utilisateur : indicateurs affichés et tracés. */
export type ChartLayout={studies:StudyInstance[],drawings:Drawing[],updated:number};
export const INDICATOR_COLORS=['#F472B6','#F7B955','#5EC2F2','#B39DDB','#F4F4F5'] as const;

export type AlertKind='rsi_below'|'rsi_above'|'price_below'|'price_above';
export type QxAlert={id:string,ticker:string,kind:AlertKind,value:number,timeframe:string,created:number,triggeredAt?:number};

/** Applis qu’on peut relier (connexion simulée pour l’instant). */
export type BrokerId='traderepublic'|'n26'|'revolut'|'ibkr'|'coinbase'|'binance';
export const BROKERS:{id:BrokerId,name:string,kind:string}[]=[
  {id:'traderepublic',name:'Trade Republic',kind:'Actions et ETF'},
  {id:'n26',name:'N26',kind:'Compte courant'},
  {id:'revolut',name:'Revolut',kind:'Compte et actions'},
  {id:'ibkr',name:'Interactive Brokers',kind:'Actions US'},
  {id:'coinbase',name:'Coinbase',kind:'Crypto'},
  {id:'binance',name:'Binance',kind:'Crypto'},
];
/** `balanceEur` : solde de démonstration fourni par le connecteur simulé. */
export type QxAccount={provider:BrokerId,name:string,kind:string,balanceEur:number,connectedAt:number,simulated:true};

export type PlanSlice={label:string,pct:number,tickers:string[],why:string};
export type PlanBuy={ticker:string,amountEur:number,reason:string};
/** Plan proposé par Herzig (outil proposer_plan), validé par le serveur avant tout affichage ou exécution démo. */
export type PlanProposal={title:string,risk:RiskProfile,initialEur:number,monthlyEur:number,day:number,horizonYears:number,guardrailPct:number,
  slices:PlanSlice[],buys:PlanBuy[]};
export type QxPlan=PlanProposal&{id:string,status:'actif'|'pause',source:string,created:number,/** Prochain versement (ms), 0 sans versement. */nextContribution:number};

export type QxReport={week:string,perfPct:number,text:string,created:number};

export type HerzigScreen='herzig'|'graphiques'|'strategies';
export type QxMessage={id:string,role:'user'|'assistant',text:string,/** Instant d’envoi (ms). */at?:number};

/** Action d’Herzig, validée par le serveur, transmise dans sa réponse sous forme d’un bloc ```herzig {json}```. */
export type HerzigAction=
  |{type:'choices',data:{choix:string[]}}
  |{type:'plan',data:PlanProposal}
  |{type:'indicator_create',data:{name:string,kind:IndicatorKind,period:number,params?:Record<string,number>,color:string}}
  |{type:'study_add',data:Omit<StudyInstance,'id'>}
  |{type:'study_remove',data:{type:string}}
  |{type:'bracket',data:{ticker:string,sl:number|null,tp:number|null}}
  |{type:'alert',data:{ticker:string,kind:AlertKind,value:number}}
  |{type:'strategy',data:StrategyRules};

/** Stop loss / take profit d’une position achetée à la main (prix dans la devise de l’actif), surveillés par le serveur. */
export type QxBracket={ticker:string,sl?:number,tp?:number,created:number,/** Dernier instant vérifié. */checkedAt:number};

export type QxState={
  profile:QxProfile|null,
  portfolio:PortfolioState,
  agent:AgentState,
  strategies:Strategy[],
  indicators:QxIndicator[],
  alerts:QxAlert[],
  brackets:QxBracket[],
  /** Graphiques par actif (indicateurs et tracés). */
  layouts:Record<string,ChartLayout>,
  accounts:QxAccount[],
  plans:QxPlan[],
  reports:QxReport[],
  threads:Record<HerzigScreen,QxMessage[]>,
  /** « QuantX » choisi chez Herzig (compte démo au capital choisi) plutôt que des comptes reliés. */
  viaApp:boolean,
  /** Aides déjà vues, retenues par le serveur (ex. `herzig-graphiques`). */
  seen:string[],
};

/** Scénarios affichés sous un plan : hypothèses de rendement annuel fixées par le code, jamais une promesse. */
export const SCENARIO_RATES:Record<RiskProfile,[number,number,number]>={prudent:[-.01,.02,.04],equilibre:[-.02,.03,.06],dynamique:[-.04,.045,.08],audacieux:[-.07,.055,.11]};
export function scenarios(p:Pick<PlanProposal,'initialEur'|'monthlyEur'|'horizonYears'|'risk'>){
  const months=Math.max(1,Math.round(p.horizonYears*12));
  const grow=(rate:number)=>{let v=p.initialEur;const m=Math.pow(1+rate,1/12)-1;for(let i=0;i<months;i++)v=v*(1+m)+p.monthlyEur;return v};
  const [low,mid,high]=SCENARIO_RATES[p.risk];
  return {paid:p.initialEur+p.monthlyEur*months,low:grow(low),mid:grow(mid),high:grow(high),rates:[low,mid,high] as const};
}
