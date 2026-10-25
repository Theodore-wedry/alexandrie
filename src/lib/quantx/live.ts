import type {Candle, Quote} from './types.ts';

/**
 * Vrais cours des cryptos (BTC, ETH, SOL) : bougies publiques de Binance (paire en dollars USDT), sans clé.
 * Point d’accès `data-api.binance.vision` : données de marché seules, sans blocage géographique (les fonctions Vercel tournent aux États-Unis).
 * Le simulateur (mock/sim.ts) lit d’abord ce cache : tant qu’il est vide (tests, Binance injoignable), il garde ses cours simulés.
 * Les actions et indices restent simulés. Lecture seule : aucun ordre n’est jamais envoyé à Binance.
 */
export const LIVE_PAIRS:Record<string,string>={BTC:'BTCUSDT',ETH:'ETHUSDT',SOL:'SOLUSDT'};
export const isLive=(ticker:string)=>ticker in LIVE_PAIRS;
const HOSTS=['https://data-api.binance.vision','https://api.binance.com'];
export type Interval='1m'|'5m'|'15m'|'30m'|'1h'|'2h'|'4h'|'1d';
export const INTERVAL_MS:Record<Interval,number>={'1m':60e3,'5m':3e5,'15m':9e5,'30m':18e5,'1h':36e5,'2h':72e5,'4h':144e5,'1d':864e5};
const ORDER=Object.keys(INTERVAL_MS) as Interval[];
/** Bougies gardées en mémoire ; renouvelées après `TTL` (le minute toutes les 15 s). */
const TTL:Record<Interval,number>={'1m':15e3,'5m':30e3,'15m':60e3,'30m':60e3,'1h':120e3,'2h':120e3,'4h':300e3,'1d':300e3};

type Series={candles:Candle[],at:number};
const cache=new Map<string,Series>();
const pending=new Map<string,Promise<void>>();
let version=0;
const listeners=new Set<()=>void>();
/** Numéro qui change à chaque nouvelle bougie reçue (pour redessiner). */
export const liveVersion=()=>version;
export const onLive=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f)}};

/** Charge (ou rafraîchit) une série ; une erreur réseau laisse l’ancienne série, ou le simulateur. */
export async function loadLive(ticker:string,interval:Interval,fetchImpl:typeof fetch=fetch,now=Date.now()){
  const pair=LIVE_PAIRS[ticker];if(!pair)return;
  const key=`${ticker}|${interval}`,hit=cache.get(key);
  if(hit&&now-hit.at<TTL[interval])return;
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
    for(const host of HOSTS){
      try{
        const r=await fetchImpl(`${host}/api/v3/klines?symbol=${pair}&interval=${interval}&limit=1000`,{signal:AbortSignal.timeout(6000)});
        if(!r.ok)continue;
        const rows=await r.json() as [number,string,string,string,string,string][];
        if(!Array.isArray(rows)||!rows.length)continue;
        cache.set(key,{candles:rows.map(x=>({t:x[0],o:+x[1],h:+x[2],l:+x[3],c:+x[4],v:+x[5]})),at:Date.now()});
        version++;for(const f of listeners)f();
        return;
      }catch{/* hôte suivant */}
    }
  })().finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}
/** Séries de base de toutes les cryptos : minute (cours du moment), 15 min, heure, jour (historique). */
export const refreshLive=(intervals:Interval[]=['1m','15m','1h','1d'],fetchImpl:typeof fetch=fetch)=>
  Promise.all(Object.keys(LIVE_PAIRS).flatMap(t=>intervals.map(i=>loadLive(t,i,fetchImpl)))).then(()=>undefined);

const series=(ticker:string,i:Interval)=>cache.get(`${ticker}|${i}`)?.candles??null;
/** Bougie qui contient l’instant t (recherche dichotomique), ou null hors de la série. */
function find(c:Candle[],ms:number,t:number){
  if(!c.length||t<c[0].t||t>=c[c.length-1].t+ms)return null;
  let lo=0,hi=c.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(c[m].t<=t)lo=m;else hi=m-1}
  return {k:c[lo],last:lo===c.length-1};
}

/** Vrai cours à l’instant t, d’après la série la plus fine qui le couvre ; null si cet actif n’a pas de vrais cours chargés. */
export function livePrice(ticker:string,t:number):number|null{
  if(!isLive(ticker))return null;
  let latest:Candle|null=null;
  for(const i of ORDER){
    const c=series(ticker,i);if(!c)continue;
    const hit=find(c,INTERVAL_MS[i],t);
    if(hit)return hit.last?hit.k.c:hit.k.o+(hit.k.c-hit.k.o)*Math.min(1,(t-hit.k.t)/INTERVAL_MS[i]);
    const end=c[c.length-1];if(!latest||end.t>latest.t)latest=end;
  }
  // Après la dernière bougie reçue : dernier cours connu ; avant toute série : première ouverture connue.
  if(!latest)return null;
  if(t>=latest.t)return latest.c;
  const daily=series(ticker,'1d');
  return daily?.[0]?.o??latest.o;
}

/**
 * Bougies réelles de `barMin` minutes entre deux instants, regroupées depuis la série la plus fine qui couvre le début ;
 * à défaut, depuis celle qui remonte le plus loin (historique plus court, jamais mêlé de cours simulés). null sans vrais cours.
 */
export function liveBars(ticker:string,from:number,to:number,barMin:number):Candle[]|null{
  if(!isLive(ticker))return null;
  const ms=barMin*60e3;
  let best:{i:Interval,c:Candle[]}|null=null;
  for(const i of ORDER){
    const step=INTERVAL_MS[i];if(step>ms||ms%step)continue;
    const c=series(ticker,i);if(!c)continue;
    if(c[0].t<=from+ms){best={i,c};break}
    if(!best||c[0].t<best.c[0].t)best={i,c};
  }
  if(!best)return null;
  const step=INTERVAL_MS[best.i],out:Candle[]=[];
  for(const k of best.c){
    if(k.t+step<=from||k.t>to)continue;
    const slot=Math.floor(k.t/ms)*ms,b=out[out.length-1];
    if(b&&b.t===slot){b.h=Math.max(b.h,k.h);b.l=Math.min(b.l,k.l);b.c=k.c;b.v+=k.v}
    else out.push({...k,t:slot});
  }
  return out.length?out:null;
}
/** `count` bougies quotidiennes réelles jusqu’à `to` (jour UTC, comme Binance). */
export function liveDaily(ticker:string,count:number,to:number):Candle[]|null{
  const d=series(ticker,'1d');if(!isLive(ticker)||!d)return null;
  const upto=d.filter(k=>k.t<=to);
  return upto.length?upto.slice(-count).map(k=>({...k})):null;
}
/** Cotation réelle : variation depuis la clôture de la veille (jour UTC). */
export function liveQuote(ticker:string,t:number):Quote|null{
  const d=series(ticker,'1d'),price=livePrice(ticker,t);
  if(!d||d.length<2||price===null)return null;
  const hit=find(d,INTERVAL_MS['1d'],t);if(!hit)return null;
  const i=d.indexOf(hit.k),prevClose=d[i-1]?.c??hit.k.o,k=hit.k;
  return {ticker,price,prevClose,open:k.o,high:Math.max(k.h,price),low:Math.min(k.l,price),volume:k.v,change:price-prevClose,changePct:(price/prevClose-1)*100,at:t};
}
/** Pour les tests : vide le cache. */
export const resetLive=()=>{cache.clear();version++};
