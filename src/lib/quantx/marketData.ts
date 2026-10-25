import {createStore, useStore} from '../store';
import {candlesFor, type Timeframe} from './chart-math';
import {INSTRUMENTS} from './mock/instruments';
import {DAY, bars, dailyBars, instrument, local, quoteAt, sessionDay, statusOf, utcOf} from './mock/sim';
import {newsAt} from './news';
import {onLive, refreshLive} from './live';
import type {Candle, Instrument, MarketStatus, NewsItem, Quote} from './types';

/**
 * Service unique des données de marché de QuantX. Cryptos : vrais cours Binance (live.ts) ; actions et indices : simulation déterministe (mock/sim.ts).
 * Pour de vraies données, remplacer le corps de ces fonctions par des appels API (ou un flux WebSocket pour `startLive`) :
 * les écrans n’utilisent que ces signatures.
 */
export const instruments=():Instrument[]=>INSTRUMENTS;
export const getInstrument=(ticker:string):Instrument|undefined=>INSTRUMENTS.find(i=>i.ticker===ticker);
export const assetOf=instrument;
/** Actifs qu’on peut acheter en démo et afficher dans les listes (actions, ETF, cryptos). */
export const assets=()=>INSTRUMENTS.filter(i=>i.kind==='action'||i.kind==='crypto');
export const marketStatuses=(now=Date.now()):MarketStatus[]=>(['paris','us','crypto'] as const).map(m=>statusOf(m,now));
export const candles=(ticker:string,tf:Timeframe)=>candlesFor(ticker,tf,Date.now());

/** Recherche par nom ou ticker. */
export function searchAssets(q:string,limit=8){
  const s=q.trim().toLocaleLowerCase('fr');
  if(!s)return [];
  return INSTRUMENTS.filter(i=>i.ticker.toLowerCase().startsWith(s)||i.label.toLowerCase().startsWith(s)||i.name.toLocaleLowerCase('fr').includes(s)).slice(0,limit);
}

/* ───────── Cotations en direct ───────── */

const quotesStore=createStore<Record<string,Quote>>({});
let users=0,timer:ReturnType<typeof setInterval>|undefined;
let stopLive:(()=>void)|undefined;
function tick(){const now=Date.now();quotesStore.set(Object.fromEntries(INSTRUMENTS.map(i=>[i.ticker,quoteAt(i.ticker,now)])));void refreshLive().catch(()=>{})}
/** Démarre le flux de cotations (une mise à jour toutes les 2 s, vrais cours crypto toutes les 15 s) ; renvoie la fonction d’arrêt. Partagé entre composants. */
export function startLive(){
  if(users++===0){tick();timer=setInterval(tick,2000);stopLive=onLive(()=>{const now=Date.now();quotesStore.set(Object.fromEntries(INSTRUMENTS.map(i=>[i.ticker,quoteAt(i.ticker,now)])))})}
  return()=>{if(--users===0){clearInterval(timer);timer=undefined;stopLive?.()}};
}
export const useQuotes=()=>useStore(quotesStore);
export const currentQuotes=()=>quotesStore.get();

/* ───────── Accueil ───────── */

export const INDEX_CARDS=['CAC40','SX5E','SPX','NDX','BTC','EURUSD'];

/** Points d’une mini-courbe : la séance en cours (ou la dernière) en bougies de 15 min ; mis en cache 5 minutes. */
const sparks=new Map<string,{at:number,points:number[]}>();
export function sparkline(ticker:string,now=Date.now()){
  const hit=sparks.get(ticker);
  if(hit&&now-hit.at<300_000)return hit.points;
  const m=instrument(ticker).market;
  const from=m==='crypto'?now-DAY:utcOf(m,sessionDay(m,now),0);
  const points=[quoteAt(ticker,now).prevClose,...bars(ticker,from,now,15,true).map(c=>c.c)];
  sparks.set(ticker,{at:now,points});
  return points;
}

/** Classe d’actifs d’un secteur (« Ce qui monte le plus », carte du marché, répartition). */
const CLASS_OF:Record<string,string>={'Technologie':'Tech','Semi-conducteurs':'Tech','Distribution / Cloud':'Tech','Crypto-actifs':'Crypto','Aéronautique':'Industrie',
  'Équipements électriques':'Industrie','Banque':'Finance','Énergie':'Énergie','Santé':'Santé','Luxe':'Luxe','Cosmétiques':'Luxe','Automobile':'Auto','ETF Monde':'ETF Monde'};
export const classOf=(ticker:string)=>CLASS_OF[instrument(ticker).sector]??instrument(ticker).sector;

export type Period='Jour'|'Semaine'|'Mois';
const SESSIONS:Record<Period,number>={Jour:1,Semaine:5,Mois:21};
/** Variation d’un actif sur la période (séances de son marché ; 7 ou 30 jours pour la crypto). */
export function changeOver(ticker:string,period:Period,now=Date.now()){
  if(period==='Jour')return quoteAt(ticker,now).changePct;
  const crypto=instrument(ticker).market==='crypto',n=crypto?(period==='Semaine'?7:30):SESSIONS[period];
  const d=dailyBars(ticker,n+1,now);
  return (d[d.length-1].c/d[0].c-1)*100;
}
/** Moyenne des variations par classe d’actifs, classée de la plus forte hausse à la plus forte baisse. */
export function classRanking(period:Period,now=Date.now()){
  const groups=new Map<string,number[]>();
  for(const i of assets()){if(i.sector==='ETF Monde')continue;const c=classOf(i.ticker);groups.set(c,[...(groups.get(c)??[]),changeOver(i.ticker,period,now)])}
  return [...groups].map(([name,v])=>({name,chg:v.reduce((a,b)=>a+b,0)/v.length})).sort((a,b)=>b.chg-a.chg);
}

export type StockList='Populaires'|'Hausses'|'Baisses'|'Plus échangées'|'Ma watchlist';
/** Liste par défaut de l’Accueil : les actifs que tout le monde suit. */
export const POPULAR=['BTC','NVDA','TSLA','AAPL','ETH','MSFT','AMZN','META'];
/** Lignes du tableau Actions : volume converti en euros pour comparer Paris, New York et la crypto. */
export function stockRows(list:StockList,quotes:Record<string,Quote>,watchlist:string[],n=8){
  const eurusd=quotes.EURUSD?.price??1.08;
  const rows=assets().map(i=>quotes[i.ticker]).filter(Boolean).map(q=>({...q,volumeEur:q.volume*q.price/(instrument(q.ticker).currency==='USD'?eurusd:1)}));
  if(list==='Populaires')return POPULAR.map(t=>rows.find(r=>r.ticker===t)).filter((r):r is typeof rows[number]=>Boolean(r)).slice(0,n);
  if(list==='Hausses')return rows.filter(r=>r.changePct>0).sort((a,b)=>b.changePct-a.changePct).slice(0,n);
  if(list==='Baisses')return rows.filter(r=>r.changePct<0).sort((a,b)=>a.changePct-b.changePct).slice(0,n);
  if(list==='Plus échangées')return rows.sort((a,b)=>b.volumeEur-a.volumeEur).slice(0,n);
  return watchlist.map(t=>rows.find(r=>r.ticker===t)).filter((r):r is typeof rows[number]=>Boolean(r));
}

/** Carte du marché : actions classées par capitalisation ; les plus grosses occupent plus de place (17 cases = 5 lignes pleines de 12 colonnes). */
export function heatmap(quotes:Record<string,Quote>){
  const list=INSTRUMENTS.filter(i=>i.kind==='action'&&i.cap).sort((a,b)=>b.cap!-a.cap!).slice(0,17);
  const span=(rank:number):[number,number]=>rank===0?[4,3]:rank<3?[4,2]:rank<5?[2,2]:[2,1];
  return list.map((i,rank)=>({ticker:i.ticker,label:i.label,name:i.name,chg:quotes[i.ticker]?.changePct??0,span:span(rank)}));
}
/** Variation moyenne du jour par classe, pour la légende de la carte. */
export function sectorChanges(quotes:Record<string,Quote>){
  const groups=new Map<string,number[]>();
  for(const i of INSTRUMENTS)if(i.kind==='action'&&i.cap){const c=classOf(i.ticker);groups.set(c,[...(groups.get(c)??[]),quotes[i.ticker]?.changePct??0])}
  return [...groups].map(([name,v])=>({name,chg:v.reduce((a,b)=>a+b,0)/v.length}));
}

/** Dépêches simulées (marquées « Fictif » à l’écran), éventuellement limitées aux actifs détenus. */
export function news(limit=6,only?:string[]):NewsItem[]{
  const all=newsAt(Date.now(),only?60:limit);
  return (only?all.filter(n=>n.tickers.some(t=>only.includes(t))):all).slice(0,limit);
}

/**
 * Agenda : rendez-vous récurrents réels, à l’heure de New York convertie à l’affichage (inscriptions au chômage américaines
 * chaque jeudi à 8 h 30, rapport sur l’emploi le premier vendredi du mois, clôture de Wall Street le vendredi),
 * plus ceux de l’utilisateur (versement programmé, compte rendu du lundi).
 */
export function agenda(now:number,mine:{at:number,what:string}[]=[]){
  const today=local('us',now).day,out:{at:number,what:string}[]=[...mine];
  for(let d=today;d<today+10;d++){
    const wd=(d+4)%7,dom=new Date(d*DAY).getUTCDate();
    if(wd===4)out.push({at:utcOf('us',d,510),what:'Inscriptions au chômage aux États-Unis'});
    if(wd===5&&dom<=7)out.push({at:utcOf('us',d,510),what:'Rapport mensuel sur l’emploi américain'});
    if(wd===5)out.push({at:utcOf('us',d,960),what:'Clôture hebdomadaire de Wall Street'});
  }
  return out.filter(e=>e.at>now).sort((a,b)=>a.at-b.at).slice(0,5);
}

export type {Candle};
