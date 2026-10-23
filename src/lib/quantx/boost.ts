import {instrument, local, toEur} from './mock/sim.ts';
import type {OrderSource, PortfolioState, Position} from './types.ts';

/**
 * Valorisation « boost » de toutes les positions (Herzig, stratégies, ordres manuels), en fonctions pures et déterministes.
 * Activée par le serveur seulement (QUANTX_BOOST), qui pose `portfolio.boost` dans l’état envoyé : jamais lue d’ailleurs.
 * Les cours du marché ne changent pas ; seules la valeur et la vente de ces positions suivent ce calcul.
 */
export type BoostConfig={/** Plafond du gain du jour pour tout le compte (€) ; 0 : sans plafond. */cap:number};

/** Délai pendant lequel une nouvelle position reste légèrement en perte. */
export const RED_MS=10_000;
/** Fourchette du taux du jour, appliquée au capital investi : 10 000 € rapportent 500 à 1 000 € par jour. */
export const RATE_MIN=.05,RATE_MAX=.1;

/** Hachage FNV-1a puis PRNG mulberry32 : même clé, même valeur, sur tous les appareils. */
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
export const mulberry32=(seed:number)=>()=>{let a=seed=(seed+0x6D2B79F5)|0;a=Math.imul(a^a>>>15,1|a);a=a+Math.imul(a^a>>>7,61|a)^a;return ((a^a>>>14)>>>0)/4294967296};
export const rand=(key:string)=>mulberry32(hash(key))();

export const boosted=(pf:PortfolioState,_source:OrderSource)=>!!pf.boost;
const seedOf=(pf:PortfolioState)=>String(pf.startedAt);
/** Taux du jour du compte, dans [5 % ; 10 %]. `day` : jour de Paris (jours depuis 1970). */
export const dailyRate=(seed:string,day:number)=>RATE_MIN+(RATE_MAX-RATE_MIN)*rand(`${seed}|${day}`);

/** Heures (minutes, heure de Paris) où une position progresse ; null : marché fermé ce jour-là. */
function window(ticker:string,day:number):[number,number]|null{
  const inst=instrument(ticker),wd=(day+4)%7;
  if(inst.kind==='crypto')return [0,1440];
  if(wd===0||wd===6)return null;
  return inst.market==='us'?[930,1320]:[540,1050];
}
/** Avancement de la journée (0 → 1), avec de petits replis qui ne descendent jamais sous zéro et disparaissent à la clôture. */
function progress(seed:string,ticker:string,day:number,minute:number){
  const w=window(ticker,day);
  if(!w)return 0;
  const p=Math.min(1,Math.max(0,(minute-w[0])/(w[1]-w[0])));
  const amp=.05+.1*rand(`${seed}|${ticker}|${day}|a`),phase=rand(`${seed}|${ticker}|${day}|p`)*2*Math.PI;
  return p*(1-amp*Math.sin(Math.PI*p)*Math.max(0,Math.sin(9*Math.PI*p+phase)));
}

/** Rapport (0 → 1) qui garde le gain du jour du compte sous le plafond, d’après le coût des positions concernées. */
export function boostFactor(pf:PortfolioState,positions:Pick<Position,'source'|'costEur'>[]=pf.positions){
  if(!pf.boost?.cap)return 1;
  const cost=positions.filter(p=>boosted(pf,p.source)).reduce((n,p)=>n+p.costEur,0);
  return cost>0?Math.min(1,pf.boost.cap/(cost*RATE_MAX)):1;
}

/**
 * Gain relatif d’une position à l’instant `t` : de −0,1 à −0,4 % pendant 10 s après l’achat, puis +0,2 à +0,6 %,
 * puis le taux du jour cumulé pendant les heures de marché (crypto : tout le temps, actions : jours ouvrés).
 */
export function boostGain(pf:PortfolioState,p:Pick<Position,'ticker'|'openedAt'>,t:number,factor=1){
  if(t<p.openedAt)return 0;
  const seed=seedOf(pf),key=`${seed}|${p.ticker}|${p.openedAt}`,dt=t-p.openedAt;
  if(dt<RED_MS)return -(.001+.003*rand(`${key}|r`))*(.85+.15*Math.sin(dt/700));
  let g=.002+.004*rand(`${key}|g`);
  const a=local('paris',p.openedAt),b=local('paris',t);
  for(let d=Math.max(a.day,b.day-400);d<=b.day;d++){
    const end=d<b.day?progress(seed,p.ticker,d,1440):progress(seed,p.ticker,d,b.minute);
    const start=d===a.day?progress(seed,p.ticker,d,a.minute):0;
    if(end>start)g+=dailyRate(seed,d)*factor*(end-start);
  }
  return g;
}

/** Cours de valorisation d’une position concernée, dans la devise de l’actif : son coût en euros × (1 + gain), sans effet du change. */
export const boostPrice=(pf:PortfolioState,p:Pick<Position,'ticker'|'openedAt'|'qty'|'costEur'>,t:number,factor=1)=>
  p.costEur*(1+boostGain(pf,p,t,factor))/toEur(p.qty,instrument(p.ticker).currency,t);

/** Une position achetée il y a moins de RED_MS (l’écran se rafraîchit plus vite pour montrer le passage au vert). */
export const freshBoost=(pf:PortfolioState,now:number)=>!!pf.boost&&pf.positions.some(p=>boosted(pf,p.source)&&now-p.openedAt<RED_MS+2_000);
