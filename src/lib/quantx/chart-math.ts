import {DAY, bars, dailyBars, instrument, local} from './mock/sim.ts';
import {rsi, sma} from './indicators.ts';
import type {Candle} from './types.ts';

/**
 * Bougies par unité de temps et calculs d’indicateurs du graphique, en fonctions pures :
 * le navigateur s’en sert pour dessiner, le serveur pour donner à Herzig les mêmes valeurs que l’écran.
 */
export const TIMEFRAMES=['1m','5m','15m','30m','1H','2H','4H','1J','1S'] as const;
export type Timeframe=typeof TIMEFRAMES[number];
const MINUTES:Partial<Record<Timeframe,number>>={'1m':1,'5m':5,'15m':15,'30m':30,'1H':60,'2H':120,'4H':240};
/** Nombre de bougies chargées : de quoi afficher l’écran et calculer une MM200. */
const COUNT=420;

export function candlesFor(ticker:string,tf:Timeframe,now:number):Candle[]{
  const barMin=MINUTES[tf];
  if(barMin){
    const m=instrument(ticker).market,perDay=m==='crypto'?1440:m==='us'?400:510;
    const days=Math.ceil(COUNT*barMin/perDay)+(m==='crypto'?1:4);
    return bars(ticker,now-days*DAY,now,barMin,true).slice(-COUNT);
  }
  if(tf==='1J')return dailyBars(ticker,COUNT,now);
  // Semaines : séances regroupées du lundi au dimanche (heure du marché).
  const daily=dailyBars(ticker,COUNT*5,now),m=instrument(ticker).market,out:Candle[]=[];
  let key=-1;
  for(const c of daily){
    const d=local(m,c.t).day,monday=d-((d+4)%7+6)%7;
    if(monday!==key){key=monday;out.push({...c})}
    else{const w=out[out.length-1];w.h=Math.max(w.h,c.h);w.l=Math.min(w.l,c.l);w.c=c.c;w.v+=c.v}
  }
  return out.slice(-COUNT);
}

export function ema(values:number[],n:number):(number|null)[]{
  const k=2/(n+1),out:(number|null)[]=[];let e:number|null=null,sum=0;
  values.forEach((v,i)=>{
    if(i<n-1){sum+=v;out.push(null);return}
    if(e===null){e=(sum+v)/n}else e=v*k+e*(1-k);
    out.push(e);
  });
  return out;
}
/** Plus haut ou plus bas des `n` dernières bougies. */
export function extreme(c:Candle[],n:number,kind:'high'|'low'):(number|null)[]{
  return c.map((_,i)=>{
    if(i<n-1)return null;
    let x=kind==='high'?-Infinity:Infinity;
    for(let j=i-n+1;j<=i;j++)x=kind==='high'?Math.max(x,c[j].h):Math.min(x,c[j].l);
    return x;
  });
}
export function bollinger(values:number[],n=20,k=2){
  const mid=sma(values,n);
  const dev=values.map((_,i)=>{if(mid[i]===null)return null;let s=0;for(let j=i-n+1;j<=i;j++)s+=(values[j]-mid[i]!)**2;return Math.sqrt(s/n)});
  return {mid,up:mid.map((m,i)=>m===null?null:m+k*dev[i]!),down:mid.map((m,i)=>m===null?null:m-k*dev[i]!)};
}
export function macd(values:number[],fast=12,slow=26,signal=9){
  const f=ema(values,fast),s=ema(values,slow);
  const line=values.map((_,i)=>f[i]!==null&&s[i]!==null?f[i]!-s[i]!:null);
  const start=line.findIndex(v=>v!==null);
  const sig=start<0?line.map(()=>null):[...line.slice(0,start).map(()=>null),...ema(line.slice(start) as number[],signal)];
  return {line,signal:sig,hist:line.map((l,i)=>l!==null&&sig[i]!==null?l-sig[i]!:null)};
}
export const customSeries=(c:Candle[],kind:'ema'|'sma'|'high'|'low',period:number)=>
  kind==='ema'?ema(c.map(x=>x.c),period):kind==='sma'?sma(c.map(x=>x.c),period):extreme(c,period,kind);

/** Dernières valeurs lues par Herzig (et affichées dans la légende). */
export function readings(c:Candle[]){
  const close=c.map(x=>x.c),last=close.length-1,bb=bollinger(close);
  return {close:close[last],ma50:sma(close,50)[last],ma200:sma(close,200)[last],rsi:rsi(close)[last],bbUp:bb.up[last],bbDown:bb.down[last],
    high20:extreme(c,20,'high')[last],low20:extreme(c,20,'low')[last],macd:macd(close).hist[last],change:last>0?(close[last]/close[last-1]-1)*100:0};
}
