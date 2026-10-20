import {read} from '../../storage';
import {createAccountStore, createStore, useStore} from '../store';
import {DEFAULT_WATCHLIST, INSTRUMENTS, TAPE} from './mock/instruments';
import {historyOf, instrument, keyFiguresOf, quoteAt, statusOf} from './mock/sim';
import type {History, Instrument, KeyFigures, MarketStatus, Quote, Range} from './types';

/**
 * Service de données de marché. Simulation : cours calculés dans le navigateur (mock/sim.ts).
 * Pour de vraies données, remplacer le corps de ces fonctions par des appels API (ou un flux WebSocket pour `startLive`) :
 * les composants n’utilisent que ces signatures.
 */
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));

export const instruments=():Instrument[]=>INSTRUMENTS;
export const getInstrument=(ticker:string):Instrument|undefined=>INSTRUMENTS.find(i=>i.ticker===ticker);
export const assetOf=instrument;

export async function getHistory(ticker:string,range:Range):Promise<History>{await wait(160);return historyOf(ticker,range,Date.now())}
export async function getKeyFigures(ticker:string):Promise<KeyFigures>{await wait(120);return keyFiguresOf(ticker,Date.now())}
/** Bandeau défilant : indices, change, or et cryptos. */
export const tapeTickers=()=>TAPE;

/** Watchlist de l’utilisateur, gardée dans ce navigateur pour le compte connecté. */
export const watchlistStore=createAccountStore<string[]>({key:'alex-quantx-watchlist'},key=>{const w=read<string[]|null>(key,null);return Array.isArray(w)?w.filter(t=>INSTRUMENTS.some(i=>i.ticker===t)):DEFAULT_WATCHLIST});
export const useWatchlist=()=>useStore(watchlistStore);
export const toggleWatch=(ticker:string)=>watchlistStore.set(w=>w.includes(ticker)?w.filter(t=>t!==ticker):[...w,ticker]);

export const marketStatuses=(now=Date.now()):MarketStatus[]=>(['paris','us','crypto'] as const).map(m=>statusOf(m,now));

/* ───────── Cotations en direct ───────── */

const quotesStore=createStore<Record<string,Quote>>({});
let users=0,timer:ReturnType<typeof setInterval>|undefined;
function tick(){const now=Date.now();quotesStore.set(Object.fromEntries(INSTRUMENTS.map(i=>[i.ticker,quoteAt(i.ticker,now)])))}
/** Démarre le flux de cotations (une mise à jour toutes les 2 s) ; renvoie la fonction d’arrêt. Partagé entre composants. */
export function startLive(){
  if(users++===0){tick();timer=setInterval(tick,2000)}
  return()=>{if(--users===0){clearInterval(timer);timer=undefined}};
}
export const useQuotes=()=>useStore(quotesStore);
export const currentQuotes=()=>quotesStore.get();

/** Plus fortes hausses et baisses du jour parmi les actions et cryptos. */
export function movers(quotes:Record<string,Quote>,n=5){
  const list=INSTRUMENTS.filter(i=>i.kind==='action'||i.kind==='crypto').map(i=>quotes[i.ticker]).filter(Boolean).sort((a,b)=>b.changePct-a.changePct);
  return {up:list.slice(0,n).filter(q=>q.changePct>0),down:list.slice(-n).reverse().filter(q=>q.changePct<0)};
}
