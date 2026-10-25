import {DAY, instrument, local, priceAt} from './mock/sim.ts';
import {TRADABLE} from './strategies.ts';
import type {AutoBook, AutoTrade, PortfolioState} from './types.ts';

/**
 * « Boost » : positions automatiques en données fictives, en fonctions pures et déterministes (même graine, mêmes trades).
 * Activé par le serveur seulement (QUANTX_BOOST, jamais pour une offre payante), qui pose `portfolio.boost` à chaque lecture.
 * Règles (décision de Théodore, 25/10/2026) :
 * - une position à chaque heure pile, sur un actif des secteurs choisis à l’inscription (sinon la watchlist) ;
 * - revendue 6 h après son ouverture (donc six positions ouvertes en même temps), taille = capital ÷ 6 ;
 * - un trade perdant par bloc de dix, à une place tirée au sort, coupé à −1 % de sa taille entre 1 et 5 h après l’ouverture ;
 * - gain net du jour (perdants compris) tiré entre 5 et 10 % du capital (10 000 € → 500 à 1 000 € ; 100 000 € → 5 000 à 10 000 €),
 *   réparti entre les trades gagnants qui se ferment ce jour-là ;
 * - de préférence un actif dont le cours a vraiment monté (baissé pour un perdant) sur la fenêtre, pour ne pas contredire les graphiques.
 * Pas de cron : à chaque lecture, le serveur rejoue les heures manquantes (30 jours au plus) et enregistre le résultat.
 */
export type BoostConfig={/** Gardé pour la configuration (QUANTX_BOOST_MAX_DAILY_EUR) : plafond du gain du jour, 0 sans plafond. */cap:number};

export const HOUR=3_600_000,HOLD=6*HOUR,SLOTS=6,LOSER_PCT=.01;
/** Délai pendant lequel une nouvelle position reste légèrement en perte (animation rouge → vert). */
export const RED_MS=10_000;
/** Fourchette du gain net du jour, en part du capital apporté. */
export const RATE_MIN=.05,RATE_MAX=.1;
/** Historique des trades fermés gardé en détail ; les plus anciens sont résumés dans `base`. */
const KEEP=1000;

/** Hachage FNV-1a puis PRNG mulberry32 : même clé, même valeur, sur tous les appareils. */
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
export const mulberry32=(seed:number)=>()=>{let a=seed=(seed+0x6D2B79F5)|0;a=Math.imul(a^a>>>15,1|a);a=a+Math.imul(a^a>>>7,61|a)^a;return ((a^a>>>14)>>>0)/4294967296};
export const rand=(key:string)=>mulberry32(hash(key))();
const round2=(n:number)=>Math.round(n*100)/100;

export const seedOf=(pf:PortfolioState)=>String(pf.startedAt);
/** Taux du jour (jour de Paris, en jours depuis 1970), dans [5 % ; 10 %]. */
export const dailyRate=(seed:string,day:number)=>RATE_MIN+(RATE_MAX-RATE_MIN)*rand(`${seed}|${day}`);
const parisDay=(t:number)=>local('paris',t).day;
/** Le n-ième trade est-il le perdant de son bloc de dix ? */
export const isLoser=(seed:string,n:number)=>n%10===Math.floor(rand(`${seed}|bloc|${Math.floor(n/10)}`)*10);
/** Fermeture prévue : 6 h après l’ouverture, ou entre 1 et 5 h pour un perdant (il atteint −1 % plus tôt). */
export const closeTimeOf=(seed:string,n:number,openAt:number)=>isLoser(seed,n)?openAt+HOUR+Math.floor(rand(`${seed}|perte|${n}`)*4*60)*60_000:openAt+HOLD;

/** Trades (gagnants, perdants) qui se ferment le jour de Paris `day`, d’après le calendrier des ouvertures depuis `since`. */
function closingOn(seed:string,since:number,day:number){
  let w=0,l=0;
  const from=Math.floor((day*DAY-DAY/2-HOLD)/HOUR)*HOUR,to=day*DAY+1.5*DAY;
  for(let h=Math.max(since,from);h<=to;h+=HOUR){
    const n=Math.round((h-since)/HOUR),c=closeTimeOf(seed,n,h);
    if(parisDay(c)!==day)continue;
    if(isLoser(seed,n))l++;else w++;
  }
  return {w,l};
}
/**
 * Gain d’un trade gagnant : objectif du jour de sa fermeture (au prorata des trades de ce jour sur 24) plus les pertes
 * des perdants du même jour, partagé entre les gagnants ; ramené à sa taille réelle si les liquidités manquaient.
 */
export function winnerPnl(seed:string,since:number,n:number,openAt:number,capital:number,size:number){
  const day=parisDay(closeTimeOf(seed,n,openAt)),{w,l}=closingOn(seed,since,day);
  if(!w)return 0;
  const target=dailyRate(seed,day)*capital*Math.min(1,(w+l)/24),losses=l*LOSER_PCT*capital/SLOTS;
  return (target+losses)/w*Math.min(1,size/(capital/SLOTS));
}

/** Actifs possibles : secteurs choisis à l’inscription, sinon la watchlist, sinon tout ce qui se négocie. */
const SECTOR_OF:Record<string,string[]>={Tech:['Technologie','Semi-conducteurs','Distribution / Cloud'],Crypto:['Crypto-actifs'],Luxe:['Luxe','Cosmétiques'],
  'Énergie':['Énergie'],'Santé':['Santé'],Industrie:['Aéronautique','Équipements électriques','Automobile'],Banques:['Banque'],'ETF Monde':['ETF Monde'],Immobilier:[]};
export function candidates(sectors:string[],watchlist:string[]){
  const bySector=TRADABLE.filter(t=>sectors.some(s=>(SECTOR_OF[s]??[]).includes(instrument(t).sector)));
  if(bySector.length)return bySector;
  const watched=watchlist.filter(t=>TRADABLE.includes(t));
  return watched.length?watched:TRADABLE;
}
/** Actif du trade : de préférence un dont le cours a vraiment monté (ou baissé, pour un perdant) entre l’ouverture et la fermeture. */
function pick(seed:string,n:number,list:string[],openAt:number,closeAt:number,loser:boolean){
  const moved=list.filter(t=>{const a=priceAt(t,openAt),b=priceAt(t,closeAt);return loser?b<a:b>a});
  const pool=moved.length?moved:list;
  return pool[Math.floor(rand(`${seed}|actif|${n}`)*pool.length)];
}

const capitalAt=(pf:PortfolioState,t:number)=>pf.initial+(pf.deposits??[]).reduce((n,d)=>d.at<=t?n+d.amount:n,0);

/**
 * Rejoue les heures écoulées depuis la dernière lecture : fermetures échues (liquidités rendues avec le résultat),
 * puis une ouverture par heure tant que le boost est actif. Renvoie le même objet si rien n’a changé.
 */
export function runBoost(pf:PortfolioState,on:boolean,prefs:{sectors:string[],watchlist:string[]},now:number):PortfolioState{
  if(!pf.auto&&!on)return pf;
  const book:AutoBook=pf.auto??{since:Math.ceil(now/HOUR)*HOUR,next:Math.ceil(now/HOUR)*HOUR,open:[],closed:[],base:{until:0,pnlEur:0}};
  const seed=seedOf(pf),list=candidates(prefs.sectors,prefs.watchlist);
  let cash=pf.cash,next=book.next,changed=!pf.auto;
  const open=[...book.open],closed=[...book.closed];
  const closeDue=(t:number)=>{
    for(let i=open.length-1;i>=0;i--)if(open[i].closeAt<=t){cash+=open[i].sizeEur+open[i].pnlEur;closed.push(open[i]);open.splice(i,1);changed=true}
  };
  if(on){
    // Rattrapage limité à 30 jours (compte resté longtemps fermé).
    const oldest=Math.ceil((now-30*DAY)/HOUR)*HOUR;
    if(next<oldest){next=oldest;changed=true}
    for(;next<=now;next+=HOUR){
      changed=true;
      closeDue(next);
      if(open.length>=SLOTS)continue;
      const capital=capitalAt(pf,next),size=round2(Math.min(capital/SLOTS,cash));
      if(size<10||size<capital/SLOTS*.25)continue;
      const n=Math.round((next-book.since)/HOUR),loser=isLoser(seed,n),closeAt=closeTimeOf(seed,n,next);
      const ticker=pick(seed,n,list,next,closeAt,loser),entry=priceAt(ticker,next);
      const pnl=round2(loser?-LOSER_PCT*size:winnerPnl(seed,book.since,n,next,capital,size));
      open.push({n,ticker,openAt:next,closeAt,sizeEur:size,entry,exit:entry*(1+pnl/size),pnlEur:pnl,loser});
      cash-=size;
    }
  }
  closeDue(now);
  if(!changed)return pf;
  closed.sort((a,b)=>a.closeAt-b.closeAt);
  let base=book.base;
  if(closed.length>KEEP){const drop=closed.splice(0,closed.length-KEEP);base={until:drop[drop.length-1].closeAt,pnlEur:round2(base.pnlEur+drop.reduce((s,x)=>s+x.pnlEur,0))}}
  return {...pf,cash:round2(cash),auto:{since:book.since,next,open,closed,base}};
}

/** Avancement d’un trade (0 → 1) avec de petits replis qui ne repassent jamais sous zéro et disparaissent à la fermeture. */
function shape(seed:string,n:number,p:number){
  const amp=.05+.1*rand(`${seed}|a|${n}`),phase=rand(`${seed}|p|${n}`)*2*Math.PI;
  return p*(1-amp*Math.sin(Math.PI*p)*Math.max(0,Math.sin(9*Math.PI*p+phase)));
}
/** Valeur en euros d’un trade automatique à l’instant t : légère perte les 10 premières secondes, puis vers son résultat. */
export function autoValueAt(seed:string,o:AutoTrade,t:number){
  if(t<o.openAt)return 0;
  if(t>=o.closeAt)return o.sizeEur+o.pnlEur;
  const dt=t-o.openAt;
  if(dt<RED_MS)return o.sizeEur*(1-(.001+.003*rand(`${seed}|r|${o.n}`))*(.85+.15*Math.sin(dt/700)));
  return o.sizeEur+o.pnlEur*shape(seed,o.n,dt/(o.closeAt-o.openAt));
}
/** Cours affiché d’un trade ouvert (devise de l’actif) : prix d’entrée × (1 + rendement du moment). */
export const autoPriceAt=(seed:string,o:AutoTrade,t:number)=>o.entry*autoValueAt(seed,o,t)/o.sizeEur;

/** Effet des trades automatiques à l’instant t : liquidités engagées ou rendues, et valeur des trades ouverts. */
export function autoAt(pf:PortfolioState,t:number){
  const book=pf.auto;if(!book)return {cash:0,value:0};
  const seed=seedOf(pf);let cash=t>=book.base.until&&book.base.until?book.base.pnlEur:0,value=0;
  for(const o of [...book.closed,...book.open]){
    if(t<o.openAt)continue;
    cash-=o.sizeEur;
    if(t>=o.closeAt)cash+=o.sizeEur+o.pnlEur;else value+=autoValueAt(seed,o,t);
  }
  return {cash,value};
}
/** Un trade ouvert il y a moins de RED_MS (l’écran se rafraîchit plus vite pour montrer le passage au vert). */
export const freshBoost=(pf:PortfolioState,now:number)=>!!pf.auto?.open.some(o=>now-o.openAt<RED_MS+2_000);
