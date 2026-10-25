import {INSTRUMENTS, SIM} from './instruments.ts';
import {isEarlyClose, isHoliday} from '../calendar.ts';
import {liveBars, liveDaily, livePrice, liveQuote} from '../live.ts';
import type {Candle, History, Instrument, KeyFigures, MarketId, MarketPhase, MarketStatus, Quote, Range} from '../types.ts';

/**
 * Moteur de cours simulés, entièrement déterministe : un cours dépend seulement de l’actif et de l’instant.
 * Recharger la page redonne donc exactement les mêmes prix (portefeuille, agent et backtests restent cohérents).
 * Chaque séance relie la clôture de la veille à celle du jour par un pont brownien minute par minute ;
 * les rendements quotidiens mêlent un facteur de marché commun (les indices et leurs valeurs bougent ensemble),
 * une part propre à l’actif, des tendances de quelques semaines et, de temps en temps, une séance agitée.
 * Exception : BTC, ETH et SOL prennent leurs vrais cours Binance dès qu’ils sont chargés (live.ts).
 */
export const DAY=86_400_000;
export const MIN=60_000;
/** Les cours du catalogue sont les clôtures de ce jour (vendredi 16 octobre 2026). */
const ANCHOR=Date.UTC(2026,9,16)/DAY;

function hash(s:string){
  let h1=0xdeadbeef,h2=0x41c6ce57;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  return h1>>>0;
}
/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed:string){
  let a=hash(seed);
  return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
}
export const gauss=(r:()=>number)=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r());

/* ───────── Marchés : fuseau, séances (minutes locales, poids de volatilité), jours ouvrés ───────── */

type Session=[start:number,end:number,weight:number];
type Market={tz:string,label:string,weekends:boolean,sessions:Session[],vol:number,
  /** Bornes d’état (minutes locales) et état qui commence à chacune. */phases:[number,MarketPhase][]};
export const MARKETS:Record<MarketId,Market>={
  paris:{tz:'Europe/Paris',label:'Paris',weekends:false,sessions:[[540,1050,1]],vol:.0094,phases:[[0,'fermé'],[435,'pré-ouverture'],[540,'ouvert'],[1050,'fermé']]},
  us:{tz:'America/New_York',label:'New York',weekends:false,sessions:[[240,570,.18],[570,960,1],[960,1200,.18]],vol:.0098,phases:[[0,'fermé'],[240,'pré-ouverture'],[570,'ouvert'],[960,'après-bourse'],[1200,'fermé']]},
  crypto:{tz:'UTC',label:'Crypto',weekends:true,sessions:[[0,1440,1]],vol:.026,phases:[[0,'ouvert']]},
  fx:{tz:'UTC',label:'Change',weekends:false,sessions:[[0,1440,1]],vol:0,phases:[[0,'ouvert']]},
};

const fmts=new Map<string,Intl.DateTimeFormat>();
const offsets=new Map<string,number>();
/** Décalage du fuseau (ms), mis en cache par heure. */
function offset(tz:string,t:number){
  if(tz==='UTC')return 0;
  const key=`${tz}|${Math.floor(t/3_600_000)}`;
  let o=offsets.get(key);
  if(o===undefined){
    let f=fmts.get(tz);
    if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});fmts.set(tz,f)}
    const p=Object.fromEntries(f.formatToParts(t).map(x=>[x.type,x.value]));
    o=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-Math.floor(t/1000)*1000;
    if(offsets.size>4000)offsets.clear();
    offsets.set(key,o);
  }
  return o;
}
/** Jour local (numéro de jour depuis 1970) et minute locale (avec fraction). */
export function local(m:MarketId,t:number){const l=t+offset(MARKETS[m].tz,t),day=Math.floor(l/DAY);return {day,minute:(l-day*DAY)/MIN}}
/** Instant UTC d’une minute locale d’un jour local. */
export function utcOf(m:MarketId,day:number,minute:number){
  const tz=MARKETS[m].tz,guess=day*DAY+minute*MIN;
  return guess-offset(tz,guess-offset(tz,guess));
}
/** Jour de séance : tous les jours pour les cryptos ; sinon du lundi au vendredi, hors jours fériés d’Euronext ou du NYSE. */
export const isTrading=(m:MarketId,day:number)=>MARKETS[m].weekends||(((day+4)%7+6)%7<5&&!((m==='paris'||m==='us')&&isHoliday(m,day)));
/** Séances écourtées : Euronext ferme à 14 h 05 ; le NYSE à 13 h, après-bourse jusqu’à 17 h. */
const EARLY:Partial<Record<MarketId,Pick<Market,'sessions'|'phases'>>>={
  paris:{sessions:[[540,845,1]],phases:[[0,'fermé'],[435,'pré-ouverture'],[540,'ouvert'],[845,'fermé']]},
  us:{sessions:[[240,570,.18],[570,780,1],[780,1020,.18]],phases:[[0,'fermé'],[240,'pré-ouverture'],[570,'ouvert'],[780,'après-bourse'],[1020,'fermé']]},
};
const scheduleOf=(m:MarketId,day:number)=>(m==='paris'||m==='us')&&isEarlyClose(m,day)?EARLY[m]!:MARKETS[m];
const sessionsOf=(m:MarketId,day:number)=>scheduleOf(m,day).sessions;
const phasesOf=(m:MarketId,day:number)=>scheduleOf(m,day).phases;
export function prevTrading(m:MarketId,day:number){let d=day-1;while(!isTrading(m,d))d--;return d}
function lastTradingUpTo(m:MarketId,day:number){let d=day;while(!isTrading(m,d))d--;return d}
const firstMinute=(m:MarketId)=>MARKETS[m].sessions[0][0];
const lastMinute=(m:MarketId,day:number)=>sessionsOf(m,day).at(-1)![1];
/** Séance en cours ou, avant l’ouverture et les jours fériés, la dernière séance terminée. */
export function sessionDay(m:MarketId,t:number){
  const {day,minute}=local(m,t);
  return isTrading(m,day)&&minute>=firstMinute(m)?day:isTrading(m,day)?prevTrading(m,day):lastTradingUpTo(m,day);
}

/* ───────── Rendements et clôtures quotidiennes ───────── */

const byTicker=new Map<string,Instrument>(INSTRUMENTS.map(i=>[i.ticker,i]));
export function instrument(ticker:string){const i=byTicker.get(ticker);if(!i)throw new Error(`Actif inconnu : ${ticker}`);return i}

function dailyReturn(ticker:string,m:MarketId,day:number){
  const p=SIM[ticker],mv=MARKETS[m].vol;
  const factor=mv?gauss(rng(`${m}|${day}`))*mv:0;
  const idio=Math.sqrt(Math.max(p.vol**2-(p.beta*mv)**2,(p.vol*.3)**2));
  const r=rng(`${ticker}|${day}`);
  // Séance agitée (environ une sur trente) : résultats, banque centrale, annonce surprise.
  const shock=r()<.025?2:1;
  const h=hash(ticker);
  // Tendances de quelques semaines, et légère dérive haussière (prime de risque des actions).
  const trend=(Math.sin(day/(19+h%37)+h%11)+.6*Math.sin(day/(61+h%53)+h%5))*p.vol*.07+p.vol*.015;
  return (p.beta*factor+idio*gauss(r))*shock+trend;
}

const REVERT=.015;
type Closes={start:number,log:Float64Array};
const closesCache=new Map<string,Closes>();
/** Logarithme de la clôture d’un jour (le dernier cours connu pour un jour sans séance). */
function logClose(ticker:string,day:number):number{
  let c=closesCache.get(ticker);
  if(!c||day<c.start||day>=c.start+c.log.length){
    const today=Math.floor(Date.now()/DAY);
    const start=Math.min(day,ANCHOR,today)-800,end=Math.max(day,ANCHOR,today)+3;
    const m=instrument(ticker).market,log=new Float64Array(end-start+1),a=ANCHOR-start;
    const ref=Math.log(SIM[ticker].ref);
    log[a]=ref;
    // Léger rappel vers le cours de référence : les écarts sur un an restent dans des ordres de grandeur crédibles.
    for(let i=a+1;i<log.length;i++)log[i]=log[i-1]+(isTrading(m,start+i)?dailyReturn(ticker,m,start+i)-REVERT*(log[i-1]-ref):0);
    for(let i=a-1;i>=0;i--)log[i]=log[i+1]-(isTrading(m,start+i+1)?dailyReturn(ticker,m,start+i+1)+REVERT*(log[i+1]-ref):0);
    c={start,log};closesCache.set(ticker,c);
  }
  return c.log[day-c.start];
}
export const closeOf=(ticker:string,day:number)=>Math.exp(logClose(ticker,day));

/* ───────── Séance minute par minute (pont brownien entre deux clôtures) ───────── */

type Intraday={L:Float64Array,V:Float64Array};
const intradayCache=new Map<string,Intraday>();
function weightAt(m:MarketId,day:number,minute:number){for(const [s,e,w] of sessionsOf(m,day))if(minute>=s&&minute<e)return w;return 0}
function intraday(ticker:string,day:number):Intraday{
  const key=`${ticker}|${day}`;
  let it=intradayCache.get(key);
  if(it)return it;
  const m=instrument(ticker).market,p=SIM[ticker];
  const lp=logClose(ticker,prevTrading(m,day)),lc=logClose(ticker,day);
  const r=rng(`${ticker}|i|${day}`);
  const z=new Float64Array(1440),w=new Float64Array(1440);
  let W=0;
  for(let k=0;k<1440;k++){
    // Première minute : fixage d’ouverture, plus large.
    const wk=weightAt(m,day,k)*(k===firstMinute(m)&&m!=='crypto'&&m!=='fx'?6:1);
    if(wk){w[k]=wk;z[k]=gauss(r)*Math.sqrt(wk);W+=wk}
  }
  const S=new Float64Array(1441),C=new Float64Array(1441);
  for(let k=0;k<1440;k++){S[k+1]=S[k]+z[k];C[k+1]=C[k]+w[k]}
  const L=new Float64Array(1441),sigma=W?p.vol*.9/Math.sqrt(W):0;
  for(let k=0;k<=1440;k++){const f=W?C[k]/W:1;L[k]=lp+f*(lc-lp)+sigma*(S[k]-f*S[1440])}
  // Volume : plus fort à l’ouverture et à la clôture, et quand le cours bouge.
  const vr=rng(`${ticker}|v|${day}`),daily=p.volume*Math.exp(gauss(vr)*.28)*(1+Math.abs(lc-lp)/p.vol*.3);
  const V=new Float64Array(1441);
  let total=0;
  const raw=new Float64Array(1440);
  for(const [s,e] of sessionsOf(m,day))for(let k=s;k<e;k++){const edge=1+1.6*Math.exp(-(k-s)/25)+.9*Math.exp(-(e-k)/30);raw[k]=w[k]*edge*(.55+Math.abs(z[k])/Math.sqrt(w[k]||1)*.45);total+=raw[k]}
  for(let k=0;k<1440;k++)V[k+1]=V[k]+(total?raw[k]/total*daily:0);
  it={L,V};
  if(intradayCache.size>600)intradayCache.delete(intradayCache.keys().next().value!);
  intradayCache.set(key,it);
  return it;
}

/** Cours d’un actif à un instant donné. */
export function priceAt(ticker:string,t:number){
  // Cryptos : vrai cours Binance quand il est chargé (live.ts).
  const live=livePrice(ticker,t);if(live!==null)return live;
  const m=instrument(ticker).market,{day,minute}=local(m,t);
  if(!isTrading(m,day))return closeOf(ticker,day);
  const {L}=intraday(ticker,day),i=Math.min(1439,Math.floor(minute)),f=minute-i;
  return Math.exp(L[i]+(L[i+1]-L[i])*f);
}

/** Conversion en euros au cours EUR/USD de l’instant. */
export const toEur=(value:number,currency:'EUR'|'USD',t:number)=>currency==='EUR'?value:value/priceAt('EURUSD',t);

export function quoteAt(ticker:string,t:number):Quote{
  const live=liveQuote(ticker,t);if(live)return live;
  const m=instrument(ticker).market,sd=sessionDay(m,t),{day,minute}=local(m,t);
  const prevClose=closeOf(ticker,prevTrading(m,sd)),price=priceAt(ticker,t);
  const {L,V}=intraday(ticker,sd),s0=firstMinute(m);
  const end=Math.min(sd===day?Math.floor(minute):1440,lastMinute(m,sd));
  let hi=-Infinity,lo=Infinity;
  for(let k=s0+1;k<=Math.max(end,s0+1);k++){if(L[k]>hi)hi=L[k];if(L[k]<lo)lo=L[k]}
  const open=Math.exp(L[Math.min(s0+1,1440)]);
  return {ticker,price,prevClose,open,high:Math.max(Math.exp(hi),price,open),low:Math.min(Math.exp(lo),price,open),volume:V[Math.max(end,s0)],change:price-prevClose,changePct:(price/prevClose-1)*100,at:t};
}

/* ───────── Bougies ───────── */

/** Bougies de `barMin` minutes entre deux instants ; `partial` garde la bougie en cours de formation. */
export function bars(ticker:string,from:number,to:number,barMin:number,partial=false):Candle[]{
  const live=liveBars(ticker,from,to,barMin);if(live)return partial?live:live.filter(c=>c.t+barMin*60e3<=to);
  const m=instrument(ticker).market,out:Candle[]=[];
  const a=local(m,from).day,b=local(m,to).day;
  for(let day=a;day<=b;day++){
    if(!isTrading(m,day))continue;
    const {L,V}=intraday(ticker,day);
    for(const [s,e] of sessionsOf(m,day))for(let k=s;k<e;k+=barMin){
      const ke=Math.min(k+barMin,e),t=utcOf(m,day,k),te=utcOf(m,day,ke);
      if(te<=from)continue;
      if(te>to&&(!partial||t>to))return out;
      const last=te>to?Math.max(k+1,Math.min(ke,Math.floor(local(m,to).minute))):ke;
      let h=-Infinity,l=Infinity;
      for(let j=k;j<=last;j++){if(L[j]>h)h=L[j];if(L[j]<l)l=L[j]}
      out.push({t,o:Math.exp(L[k]),h:Math.exp(h),l:Math.exp(l),c:te>to?priceAt(ticker,to):Math.exp(L[last]),v:V[last]-V[k]});
    }
  }
  return out;
}

/** Bougies quotidiennes : `count` séances jusqu’à celle de l’instant `to` (en cours comprise). */
export function dailyBars(ticker:string,count:number,to:number):Candle[]{
  const live=liveDaily(ticker,count,to);if(live)return live;
  const m=instrument(ticker).market,days:number[]=[];
  for(let d=sessionDay(m,to);days.length<count;d=prevTrading(m,d))days.unshift(d);
  const current=days.at(-1)!,p=SIM[ticker];
  return days.map(day=>{
    const o=closeOf(ticker,prevTrading(m,day));
    // Séances récentes : extrêmes réels de la séance ; plus anciennes : extrêmes tirés au sort autour de l’ouverture et de la clôture.
    if(current-day<12){
      const q=day===current?quoteAt(ticker,to):null;
      const {L,V}=intraday(ticker,day);
      if(q)return {t:utcOf(m,day,firstMinute(m)),o,h:q.high,l:q.low,c:q.price,v:q.volume};
      let h=-Infinity,l=Infinity;
      for(let k=firstMinute(m);k<=lastMinute(m,day);k++){if(L[k]>h)h=L[k];if(L[k]<l)l=L[k]}
      return {t:utcOf(m,day,firstMinute(m)),o,h:Math.max(Math.exp(h),o),l:Math.min(Math.exp(l),o),c:closeOf(ticker,day),v:V[1440]};
    }
    const c=closeOf(ticker,day),r=rng(`${ticker}|hl|${day}`);
    const v=p.volume*Math.exp(gauss(r)*.28)*(1+Math.abs(Math.log(c/o))/p.vol*.3);
    return {t:utcOf(m,day,firstMinute(m)),o,h:Math.max(o,c)*Math.exp(Math.abs(gauss(r))*p.vol*.38),l:Math.min(o,c)*Math.exp(-Math.abs(gauss(r))*p.vol*.38),c,v};
  });
}

const LOOKBACK=200;
const INTRADAY_BAR:Record<MarketId,[day:number,week:number]>={paris:[5,30],us:[10,60],crypto:[15,120],fx:[15,120]};
const DAILY_COUNT:Record<'1M'|'6M'|'1A',[number,number]>={'1M':[22,30],'6M':[126,182],'1A':[252,365]};

/** Historique d’une période, avec ses bougies de calcul (moyennes mobiles 50/200, RSI). */
export function historyOf(ticker:string,range:Range,now:number):History{
  const m=instrument(ticker).market,crypto=m==='crypto';
  if(range==='1J'||range==='1S'){
    const barMin=INTRADAY_BAR[m][range==='1J'?0:1];
    let from:number;
    if(range==='1J')from=crypto?now-DAY:utcOf(m,sessionDay(m,now),firstMinute(m));
    else if(crypto)from=now-7*DAY;
    else{let d=sessionDay(m,now);for(let i=0;i<4;i++)d=prevTrading(m,d);from=utcOf(m,d,firstMinute(m))}
    const before=bars(ticker,from-Math.ceil(LOOKBACK*barMin/(crypto?1440:300)+4)*DAY,from,barMin).slice(-LOOKBACK);
    const main=bars(ticker,from,now,barMin,true);
    return {candles:[...before,...main],lookback:before.length,intraday:true};
  }
  const count=DAILY_COUNT[range][crypto?1:0];
  return {candles:dailyBars(ticker,count+LOOKBACK,now),lookback:LOOKBACK,intraday:false};
}

export function keyFiguresOf(ticker:string,now:number):KeyFigures{
  const crypto=instrument(ticker).market==='crypto';
  const d=dailyBars(ticker,crypto?365:252,now);
  return {high52:Math.max(...d.map(c=>c.h)),low52:Math.min(...d.map(c=>c.l)),avgVolume:d.slice(-30).reduce((n,c)=>n+c.v,0)/30,perf1y:(d.at(-1)!.c/d[0].o-1)*100};
}

/** État d’un marché et prochain changement d’état. */
export function statusOf(m:MarketId,now:number):MarketStatus{
  const mk=MARKETS[m],{day,minute}=local(m,now);
  const phases=phasesOf(m,day);
  const phaseAt=(min:number)=>{let p=phases[0][1];for(const [s,ph] of phases)if(min>=s)p=ph;return p};
  const phase=isTrading(m,day)?phaseAt(minute):'fermé';
  let next=0;
  if(isTrading(m,day)){const b=phases.find(([s])=>s>minute);if(b)next=utcOf(m,day,b[0])}
  if(!next&&mk.phases.length>1){let d=day+1;while(!isTrading(m,d))d++;next=utcOf(m,d,mk.phases[1][0])}
  return {market:m,label:mk.label,phase,next};
}
