import {INSTRUMENTS} from './mock/instruments.ts';
import {fmtNum} from './format.ts';
import type {Condition, Indicator, Operator, Risk, Strategy, StrategyRules} from './types.ts';

/** Actifs qu’une stratégie peut traiter : actions et cryptos (pas les indices, ni le change). */
export const TRADABLE=INSTRUMENTS.filter(i=>i.kind==='action'||i.kind==='crypto').map(i=>i.ticker);
export const INDICATORS:Record<Indicator,{label:string,unit:string,help:string}>={
  rsi:{label:'RSI (14)',unit:'',help:'Force relative sur 14 bougies d’une heure, entre 0 et 100 : sous 30, l’actif est souvent jugé survendu ; au-dessus de 70, suracheté.'},
  price_vs_sma50:{label:'Cours / MM50',unit:'%',help:'Écart du cours à sa moyenne mobile sur 50 bougies d’une heure.'},
  price_vs_sma200:{label:'Cours / MM200',unit:'%',help:'Écart du cours à sa moyenne mobile sur 200 bougies d’une heure : au-dessus, tendance de fond haussière.'},
  sma50_vs_sma200:{label:'MM50 / MM200',unit:'%',help:'Écart entre les moyennes 50 et 200 : positif après un « croisement doré ».'},
  change_1d:{label:'Variation 1 jour',unit:'%',help:'Variation depuis la clôture précédente.'},
  change_5d:{label:'Variation 5 jours',unit:'%',help:'Variation sur les cinq dernières séances.'},
};
export const RISKS:Risk[]=['prudent','modéré','agressif'];

export const OPERATORS:Record<Operator,{label:string,short:string}>={
  '<':{label:'inférieur à',short:'<'},'>':{label:'supérieur à',short:'>'},
  crosses_below:{label:'passe sous',short:'passe sous'},crosses_above:{label:'passe au-dessus de',short:'passe au-dessus de'},
};
export const describeCondition=(c:Condition)=>`${INDICATORS[c.indicator].label} ${OPERATORS[c.op].short} ${fmtNum(c.value,c.indicator==='rsi'?0:1)}${INDICATORS[c.indicator].unit?' %':''}`;

/* ───────── Validation des règles (réponse de l’IA ou saisie) ───────── */

const clamp=(v:unknown,min:number,max:number,fallback:number)=>{const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback};
function conditions(v:unknown):Condition[]{
  if(!Array.isArray(v))return [];
  return v.flatMap(c=>{
    const ind=String(c?.indicator??'') as Indicator;
    if(!(ind in INDICATORS)||!(String(c?.op) in OPERATORS))return [];
    return [{indicator:ind,op:c.op,value:ind==='rsi'?clamp(c.value,1,99,50):clamp(c.value,-80,80,0)}];
  }).slice(0,4);
}
/** Règles propres ou null si l’objet est inutilisable (aucun actif ou aucune condition d’entrée). */
export function sanitizeRules(raw:unknown):StrategyRules|null{
  if(!raw||typeof raw!=='object')return null;
  const r=raw as Record<string,unknown>;
  const assets=[...new Set((Array.isArray(r.assets)?r.assets:[]).map(a=>String(a).toUpperCase().trim()).map(a=>TRADABLE.find(t=>t===a||t===`${a}.PA`)??''))].filter(Boolean).slice(0,6);
  const entry=conditions(r.entry);
  if(!assets.length||!entry.length)return null;
  const risk=RISKS.includes(r.risk as Risk)?r.risk as Risk:'modéré';
  return {
    name:String(r.name??'').trim().slice(0,60)||'Ma stratégie',
    summary:String(r.summary??'').trim().slice(0,240),
    assets,entry,exit:conditions(r.exit),
    stopLoss:clamp(r.stopLoss,0,50,5),takeProfit:clamp(r.takeProfit,0,200,10),positionSize:clamp(r.positionSize,1,50,10),
    risk,notes:String(r.notes??'').trim().slice(0,600),
  };
}
/** Premier objet JSON d’un texte (l’IA peut l’entourer d’un bloc de code malgré la consigne). */
export function parseRules(text:string):StrategyRules|null{
  const a=text.indexOf('{'),b=text.lastIndexOf('}');
  if(a<0||b<=a)return null;
  try{return sanitizeRules(JSON.parse(text.slice(a,b+1)))}catch{return null}
}

/** Point de départ d’une saisie manuelle : aucune condition, l’utilisateur complète. */
export const blankRules=(asset?:string|null):StrategyRules=>({name:'Ma stratégie',summary:'',assets:asset&&TRADABLE.includes(asset)?[asset]:[],entry:[],exit:[],stopLoss:4,takeProfit:8,positionSize:10,risk:'modéré',notes:''});

/* ───────── Bibliothèque ───────── */

const lib=(id:string,r:StrategyRules):Strategy=>({...r,id,source:'bibliothèque',created:0});
export const LIBRARY:Strategy[]=[
  lib('lib-rsi-tech',{name:'Rebond des géants tech',summary:'Achète les grandes valeurs technologiques après un repli, tant que la tendance de fond reste haussière.',
    assets:['AAPL','MSFT','NVDA','GOOGL'],entry:[{indicator:'rsi',op:'<',value:38},{indicator:'price_vs_sma200',op:'>',value:0}],exit:[{indicator:'rsi',op:'>',value:65}],
    stopLoss:6,takeProfit:12,positionSize:20,risk:'modéré',notes:''}),
  lib('lib-golden',{name:'Croisement doré CAC 40',summary:'Suit la tendance des poids lourds parisiens quand la MM50 passe au-dessus de la MM200.',
    assets:['MC.PA','AIR.PA','SU.PA','BNP.PA'],entry:[{indicator:'sma50_vs_sma200',op:'>',value:0},{indicator:'price_vs_sma50',op:'>',value:0}],exit:[{indicator:'price_vs_sma50',op:'<',value:-2}],
    stopLoss:8,takeProfit:0,positionSize:20,risk:'modéré',notes:''}),
  lib('lib-crypto-momentum',{name:'Momentum crypto',summary:'Prend le train des cryptos en forte hausse sur cinq jours, avec un stop large.',
    assets:['BTC','ETH','SOL'],entry:[{indicator:'change_5d',op:'>',value:4},{indicator:'price_vs_sma50',op:'>',value:0}],exit:[{indicator:'change_5d',op:'<',value:-3}],
    stopLoss:10,takeProfit:25,positionSize:15,risk:'agressif',notes:''}),
  lib('lib-dividendes',{name:'Défensif dividendes',summary:'Valeurs à dividende solide achetées sur repli modéré, sorties rapides.',
    assets:['TTE.PA','SAN.PA','OR.PA','BNP.PA'],entry:[{indicator:'rsi',op:'<',value:45},{indicator:'price_vs_sma200',op:'>',value:-3}],exit:[{indicator:'rsi',op:'>',value:62}],
    stopLoss:5,takeProfit:8,positionSize:15,risk:'prudent',notes:''}),
  lib('lib-luxe-moyenne',{name:'Retour à la moyenne luxe',summary:'Parie sur le rebond du luxe quand le cours s’écarte nettement de sa moyenne 50 jours.',
    assets:['MC.PA','OR.PA'],entry:[{indicator:'price_vs_sma50',op:'<',value:-4}],exit:[{indicator:'price_vs_sma50',op:'>',value:1}],
    stopLoss:7,takeProfit:10,positionSize:25,risk:'modéré',notes:''}),
  lib('lib-cassure',{name:'Cassure haussière Nasdaq',summary:'Achète les séances de forte hausse des valeurs de croissance en tendance.',
    assets:['NVDA','META','AMZN','TSLA'],entry:[{indicator:'change_1d',op:'>',value:2.5},{indicator:'sma50_vs_sma200',op:'>',value:0}],exit:[{indicator:'change_5d',op:'<',value:-4}],
    stopLoss:7,takeProfit:15,positionSize:15,risk:'agressif',notes:''}),
];
