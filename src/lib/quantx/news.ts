import {NEWS_POOL} from './mock/news-data.ts';
import {MIN, local, quoteAt, rng} from './mock/sim.ts';
import type {NewsItem} from './types.ts';

/**
 * Service d’actualités. Simulation : une dépêche toutes les 10 à 35 minutes (plus espacées la nuit),
 * calculée à partir de l’heure et des cours simulés seuls, si bien que le fil est identique après un rechargement
 * et qu’une nouvelle dépêche « tombe » pendant que la page est ouverte.
 * Chaque dépêche est choisie pour aller dans le sens du cours simulé de son premier actif au même instant.
 * À brancher plus tard sur une API d’actualités : seules ces fonctions changent.
 */
const START=Date.UTC(2026,9,1);
/** En deçà (en %), la séance est jugée sans tendance : seules les dépêches neutres conviennent. */
const FLAT=.15;
const published:{at:number,tpl:number}[]=[];
let cursor=START;

/** Dépêches récentes qu’un nouveau modèle ne doit pas répéter. */
const RECENT=6;
/** Premier modèle compatible avec le cours, parcouru dans un ordre mélangé, absent des dernières dépêches. */
function pick(n:number,at:number,recent:number[]){
  for(let k=0;k<NEWS_POOL.length;k++){
    const i=((n+k)*7)%NEWS_POOL.length,t=NEWS_POOL[i];
    if(recent.includes(i))continue;
    const chg=quoteAt(t.tickers[0],at).changePct,dir=chg>FLAT?1:chg<-FLAT?-1:0;
    if(t.dir===0||t.dir===dir)return i;
  }
  return NEWS_POOL.findIndex((t,i)=>t.dir===0&&!recent.includes(i));
}
function schedule(until:number){
  while(cursor<=until){
    const n=published.length;
    published.push({at:cursor,tpl:pick(n,cursor,published.slice(-RECENT).map(p=>p.tpl))});
    const r=rng(`news|${n+1}`),h=local('paris',cursor).minute/60;
    cursor+=(10+r()*25)*(h<7||h>=22?3:1)*MIN;
  }
}
function item(n:number):NewsItem{
  const {at,tpl}=published[n],t=NEWS_POOL[tpl];
  return {id:`n${n}-${tpl}`,at,title:t.title,source:t.source,tickers:t.tickers,impact:t.impact,why:t.why,moves:Object.fromEntries(t.tickers.map(k=>[k,quoteAt(k,at).changePct]))};
}

/** Dernières dépêches publiées avant `now` (les plus récentes d’abord). */
export function newsAt(now:number,limit=24,ticker?:string):NewsItem[]{
  schedule(now);
  const out:NewsItem[]=[];
  for(let i=published.length-1;i>=0&&out.length<limit;i--){
    if(published[i].at>now)continue;
    if(ticker&&!NEWS_POOL[published[i].tpl].tickers.includes(ticker)){if(published.length-i>400)break;continue}
    out.push(item(i));
  }
  return out;
}

export async function getNews(opts:{limit?:number,ticker?:string}={}):Promise<NewsItem[]>{
  await new Promise(r=>setTimeout(r,320));
  return newsAt(Date.now(),opts.limit,opts.ticker);
}

/** Fil de l’onglet News donné par le serveur : vraies actualités (Marketaux) ou `simulation` (pas de clé, API indisponible). */
export type NewsFeed={source:'marketaux'|'simulation',items:NewsItem[],note?:string};
export async function fetchNewsFeed():Promise<NewsFeed>{
  const r=await fetch('/api/quantx/news',{credentials:'same-origin'});
  if(!r.ok)throw new Error(`HTTP ${r.status}`);
  return await r.json() as NewsFeed;
}
