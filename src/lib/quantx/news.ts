import {NEWS_POOL} from './mock/news-data.ts';
import {MIN, local, rng} from './mock/sim.ts';
import type {NewsItem} from './types.ts';

/**
 * Service d’actualités. Simulation : une dépêche toutes les 10 à 35 minutes (plus espacées la nuit),
 * calculée à partir de l’heure seule, si bien que le fil est identique après un rechargement
 * et qu’une nouvelle dépêche « tombe » pendant que la page est ouverte.
 * À brancher plus tard sur une API d’actualités : seules ces fonctions changent.
 */
const START=Date.UTC(2026,9,1);
const published:number[]=[];
let cursor=START;
function schedule(until:number){
  while(cursor<=until){
    published.push(cursor);
    const n=published.length,r=rng(`news|${n}`),h=local('paris',cursor).minute/60;
    cursor+=(10+r()*25)*(h<7||h>=22?3:1)*MIN;
  }
}
function item(n:number,at:number):NewsItem{
  // 32 modèles parcourus dans un ordre mélangé : deux dépêches consécutives ne se ressemblent pas.
  const tpl=NEWS_POOL[(n*7)%NEWS_POOL.length];
  return {id:`n${n}`,at,...tpl};
}

/** Dernières dépêches publiées avant `now` (les plus récentes d’abord). */
export function newsAt(now:number,limit=24,ticker?:string):NewsItem[]{
  schedule(now);
  const out:NewsItem[]=[];
  for(let i=published.length-1;i>=0&&out.length<limit;i--){
    if(published[i]>now)continue;
    const it=item(i,published[i]);
    if(!ticker||it.tickers.includes(ticker))out.push(it);
    if(ticker&&published.length-i>400)break;
  }
  return out;
}

export async function getNews(opts:{limit?:number,ticker?:string}={}):Promise<NewsItem[]>{
  await new Promise(r=>setTimeout(r,320));
  return newsAt(Date.now(),opts.limit,opts.ticker);
}
