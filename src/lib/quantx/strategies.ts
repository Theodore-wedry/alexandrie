import {allMet, seriesOf} from './indicators.ts';
import {dailyBars, instrument, toEur} from './mock/sim.ts';
import {INSTRUMENTS} from './mock/instruments.ts';
import {fmtNum} from './format.ts';
import type {Backtest, BacktestPoint, Condition, Indicator, Risk, Strategy, StrategyRules} from './types.ts';

/** Actifs qu’une stratégie peut traiter : actions et cryptos (pas les indices, ni le change). */
export const TRADABLE=INSTRUMENTS.filter(i=>i.kind==='action'||i.kind==='crypto').map(i=>i.ticker);
export const INDICATORS:Record<Indicator,{label:string,unit:string,help:string}>={
  rsi:{label:'RSI (14)',unit:'',help:'Force relative entre 0 et 100 : sous 30, l’actif est souvent jugé survendu ; au-dessus de 70, suracheté.'},
  price_vs_sma50:{label:'Cours / MM50',unit:'%',help:'Écart du cours à sa moyenne mobile 50 périodes.'},
  price_vs_sma200:{label:'Cours / MM200',unit:'%',help:'Écart du cours à sa moyenne mobile 200 périodes : au-dessus, tendance de fond haussière.'},
  sma50_vs_sma200:{label:'MM50 / MM200',unit:'%',help:'Écart entre les moyennes 50 et 200 : positif après un « croisement doré ».'},
  change_1d:{label:'Variation 1 jour',unit:'%',help:'Variation depuis la clôture précédente.'},
  change_5d:{label:'Variation 5 jours',unit:'%',help:'Variation sur les cinq dernières séances.'},
};
export const RISKS:Risk[]=['prudent','modéré','agressif'];
export const FEE=.001;
export const CAPITAL=10_000;

export const describeCondition=(c:Condition)=>`${INDICATORS[c.indicator].label} ${c.op==='<'?'<':'>'} ${fmtNum(c.value,c.indicator==='rsi'?0:1)}${INDICATORS[c.indicator].unit?' %':''}`;

/* ───────── Validation des règles (réponse de l’IA ou saisie) ───────── */

const clamp=(v:unknown,min:number,max:number,fallback:number)=>{const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback};
function conditions(v:unknown):Condition[]{
  if(!Array.isArray(v))return [];
  return v.flatMap(c=>{
    const ind=String(c?.indicator??'') as Indicator;
    if(!(ind in INDICATORS)||(c?.op!=='<'&&c?.op!=='>'))return [];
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

/* ───────── Traduction locale, sans IA (secours si le service ne répond pas) ───────── */

const ALIASES:[RegExp,string[]][]=[
  [/apple|aapl/i,['AAPL']],[/microsoft|msft/i,['MSFT']],[/nvidia|nvda/i,['NVDA']],[/amazon|amzn/i,['AMZN']],[/alphabet|google|googl/i,['GOOGL']],
  [/\bmeta\b|facebook/i,['META']],[/tesla|tsla/i,['TSLA']],[/lvmh/i,['MC.PA']],[/l[’']?or[ée]al/i,['OR.PA']],[/airbus/i,['AIR.PA']],
  [/total/i,['TTE.PA']],[/bnp/i,['BNP.PA']],[/sanofi/i,['SAN.PA']],[/schneider/i,['SU.PA']],[/bitcoin|\bbtc\b/i,['BTC']],[/ether|\beth\b/i,['ETH']],[/solana|\bsol\b/i,['SOL']],
  [/crypto/i,['BTC','ETH','SOL']],[/tech|technolog|nasdaq|\bia\b|intelligence artificielle/i,['NVDA','MSFT','AAPL','GOOGL']],[/luxe/i,['MC.PA','OR.PA']],
  [/banque|bancaire/i,['BNP.PA']],[/[ée]nergie|p[ée]trole/i,['TTE.PA']],[/sant[ée]|pharma/i,['SAN.PA']],[/cac|fran[cç]ais|paris|europ/i,['MC.PA','AIR.PA','SU.PA','TTE.PA']],
];
const num=(s:string)=>Number(s.replace(',','.'));
export function localRules(text:string):StrategyRules{
  const t=text.toLowerCase();
  const assets=[...new Set(ALIASES.flatMap(([re,list])=>re.test(t)?list:[]))].slice(0,6);
  const entry:Condition[]=[],exit:Condition[]=[];
  const under=t.match(/rsi[^0-9]{0,25}(?:sous|<|inf[ée]rieur|en dessous|moins de)[^0-9]{0,10}(\d{1,2})/);
  // « RSI au-dessus de 70 », ou « …sous 30, revends au-dessus de 70 » quand la phrase parle du RSI.
  const over=t.match(/rsi[^0-9]{0,25}(?:au-dessus|>|sup[ée]rieur|d[ée]passe|plus de)[^0-9]{0,10}(\d{1,2})/)
    ??(/rsi/.test(t)?t.match(/(?:revend|vend|sor|sortie|cl[ôo]tur)[^0-9]{0,25}(?:au-dessus|>|sup[ée]rieur|d[ée]passe|plus de)[^0-9]{0,10}(\d{1,2})\b(?!\s?%)/):null);
  if(under)entry.push({indicator:'rsi',op:'<',value:num(under[1])});
  if(over)exit.push({indicator:'rsi',op:'>',value:num(over[1])});
  if(/croisement|golden|dor[ée]|mm ?50.{0,20}mm ?200|moyenne.{0,20}50.{0,30}200/.test(t))entry.push({indicator:'sma50_vs_sma200',op:'>',value:0});
  if(/tendance|au-dessus de (la )?(mm|moyenne)/.test(t)&&!entry.some(c=>c.indicator==='sma50_vs_sma200'))entry.push({indicator:'price_vs_sma200',op:'>',value:0});
  const drop=t.match(/(?:baisse|chute|recul)[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s?%/);
  if(drop)entry.push({indicator:'change_1d',op:'<',value:-num(drop[1])});
  const rise=t.match(/(?:hausse|monte|progresse|momentum)[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s?%/);
  if(rise&&!drop)entry.push({indicator:'change_5d',op:'>',value:num(rise[1])});
  if(!entry.length)entry.push({indicator:'rsi',op:'<',value:35},{indicator:'price_vs_sma200',op:'>',value:0});
  if(!exit.length)exit.push({indicator:'rsi',op:'>',value:65});
  const sl=t.match(/stop(?:[- ]?loss)?[^0-9]{0,15}(\d+(?:[.,]\d+)?)\s?%/),tp=t.match(/(?:take[- ]?profit|objectif|prise de b[ée]n[ée]fices?|gain de)[^0-9]{0,15}(\d+(?:[.,]\d+)?)\s?%/);
  const size=t.match(/(\d+(?:[.,]\d+)?)\s?%\s?(?:du capital|du portefeuille|par position|par ligne)/);
  const risk:Risk=/agressi|risqu|dynamique/.test(t)?'agressif':/prudent|s[ée]curi|d[ée]fensi|faible risque/.test(t)?'prudent':'modéré';
  return {
    name:'Stratégie personnelle',summary:'Règles déduites de ta description par le traducteur local.',
    assets:assets.length?assets:['AAPL','MSFT','NVDA'],entry:entry.slice(0,4),exit:exit.slice(0,4),
    stopLoss:sl?Math.min(50,num(sl[1])):risk==='prudent'?4:risk==='agressif'?10:6,
    takeProfit:tp?Math.min(200,num(tp[1])):risk==='prudent'?8:risk==='agressif'?25:12,
    positionSize:size?Math.min(50,Math.max(1,num(size[1]))):risk==='prudent'?10:risk==='agressif'?25:15,
    risk,notes:assets.length?'':'Aucun actif reconnu dans ta description : des grandes valeurs technologiques ont été choisies par défaut.',
  };
}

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

/* ───────── Backtest sur 6 mois (bougies quotidiennes, frais de 0,1 % par ordre) ───────── */

const LOOK=200;
export function benchmarkFor(assets:string[]){
  const count=(m:string)=>assets.filter(a=>instrument(a).market===m).length;
  const c=count('crypto'),p=count('paris'),u=count('us');
  return c>=p&&c>=u?'BTC':p>=u?'CAC40':'SPX';
}
export function backtest(rules:StrategyRules,now:number):Backtest{
  type Row={ticker:string,t:number,o:number,h:number,l:number,c:number,i:number};
  const series=new Map<string,ReturnType<typeof seriesOf>>();
  const rows:Row[]=[];
  for(const ticker of rules.assets){
    const crypto=instrument(ticker).market==='crypto',n=crypto?182:126;
    const d=dailyBars(ticker,n+LOOK,now);
    series.set(ticker,seriesOf(d.map(b=>b.c)));
    d.forEach((b,i)=>{if(i>=d.length-n)rows.push({ticker,t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,i})});
  }
  rows.sort((a,b)=>a.t-b.t);
  const bench=benchmarkFor(rules.assets),bd=dailyBars(bench,instrument(bench).market==='crypto'?183:127,now);
  const start=rows[0]?.t??now,b0=[...bd].reverse().find(b=>b.t<=start)??bd[0];
  let cash=CAPITAL,peak=CAPITAL,maxDd=0,closed=0,wins=0;
  const open=new Map<string,{qty:number,entry:number,costEur:number}>(),last=new Map<string,number>();
  const cur=(t:string)=>instrument(t).currency;
  const equity=(t:number)=>cash+[...open].reduce((n,[k,p])=>n+p.qty*toEur(last.get(k)!,cur(k),t),0);
  const curve:BacktestPoint[]=[];
  const sell=(ticker:string,price:number,t:number)=>{
    const p=open.get(ticker)!,gross=p.qty*toEur(price,cur(ticker),t),net=gross*(1-FEE);
    cash+=net;closed++;if(net>p.costEur)wins++;open.delete(ticker);
  };
  rows.forEach((r,k)=>{
    const s=series.get(r.ticker)!,p=open.get(r.ticker);
    last.set(r.ticker,r.c);
    if(p){
      const stop=rules.stopLoss?p.entry*(1-rules.stopLoss/100):0,take=rules.takeProfit?p.entry*(1+rules.takeProfit/100):Infinity;
      if(stop&&r.l<=stop)sell(r.ticker,Math.min(stop,r.o),r.t);
      else if(r.h>=take)sell(r.ticker,Math.max(take,r.o),r.t);
      else if(allMet(s,r.i,rules.exit))sell(r.ticker,r.c,r.t);
    }else if(allMet(s,r.i,rules.entry)){
      const budget=Math.min(cash,equity(r.t)*rules.positionSize/100);
      if(budget>20){const px=toEur(r.c,cur(r.ticker),r.t);open.set(r.ticker,{qty:budget*(1-FEE)/px,entry:r.c,costEur:budget});cash-=budget}
    }
    const next=rows[k+1];
    if(!next||Math.floor(next.t/86_400_000)!==Math.floor(r.t/86_400_000)){
      const v=equity(r.t),bb=[...bd].reverse().find(b=>b.t<=r.t)??b0;
      peak=Math.max(peak,v);maxDd=Math.max(maxDd,(1-v/peak)*100);
      curve.push({t:r.t,value:v,benchmark:CAPITAL*bb.c/b0.c});
    }
  });
  const end=curve.at(-1);
  return {returnPct:end?(end.value/CAPITAL-1)*100:0,benchmarkPct:end?(end.benchmark/CAPITAL-1)*100:0,benchmark:instrument(bench).label,trades:closed,winRate:closed?wins/closed*100:0,maxDrawdown:maxDd,curve};
}
