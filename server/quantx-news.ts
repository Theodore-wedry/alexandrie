import {INSTRUMENTS} from '../src/lib/quantx/mock/instruments.ts';
import {quoteAt} from '../src/lib/quantx/mock/sim.ts';
import type {NewsItem} from '../src/lib/quantx/types.ts';

/**
 * Vraies actualités de l’onglet News : API Marketaux, appelée par le serveur seulement, avec la clé MARKETAUX_API_KEY
 * lue dans l’environnement (jamais dans le code ni dans le navigateur). Une seule requête toutes les 5 minutes pour tous
 * les comptes, résultats gardés en mémoire ; seuls les articles en français qui citent un actif du catalogue sont gardés.
 * Sans clé, ou si l’API ne répond pas et que rien n’est en mémoire : `simulation`, et le navigateur garde ses dépêches simulées.
 */
const URL_ALL='https://api.marketaux.com/v1/news/all';
export const NEWS_TTL=5*60_000;
const KEEP=60;
const KNOWN=new Set(INSTRUMENTS.map(i=>i.ticker));
const CRYPTO=new Set(INSTRUMENTS.filter(i=>i.kind==='crypto').map(i=>i.ticker));

type Entity={symbol?:string,country?:string|null,type?:string|null,exchange?:string|null,sentiment_score?:number|null};
type Article={uuid?:string,title?:string,description?:string|null,snippet?:string|null,url?:string,source?:string,published_at?:string,entities?:Entity[]};
export type NewsFeed={source:'marketaux'|'simulation',items:NewsItem[],/** Message à afficher si les vraies actualités sont indisponibles. */note?:string};

/** Actif du catalogue cité par Marketaux : BTCUSD → BTC, MC.PA ou MC (place française) → MC.PA, NVDA (place américaine) → NVDA. */
export function tickerOf(e:Entity):string|null{
  const s=String(e.symbol??'').toUpperCase().trim();
  if(!s)return null;
  if(e.type==='cryptocurrency'||e.exchange==='CC'){const c=s.replace(/[-:]?USDT?$/,'').replace(/^CC:/,'');return CRYPTO.has(c)?c:null}
  if(KNOWN.has(s)&&!CRYPTO.has(s))return s;
  const base=s.split('.')[0],country=String(e.country??'').toLowerCase();
  if(country==='fr'&&KNOWN.has(`${base}.PA`))return `${base}.PA`;
  if((country==='us'||!country)&&KNOWN.has(base)&&!base.includes('.')&&!CRYPTO.has(base))return base;
  return null;
}

/** Texte brut, sans balises ni espaces en trop, coupé proprement. */
const clean=(s:unknown,max:number)=>{
  const t=String(s??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
  return t.length>max?`${t.slice(0,max).replace(/\s+\S*$/,'')}…`:t;
};

/** Article Marketaux → dépêche QuantX ; null s’il ne cite aucun actif du catalogue ou s’il est incomplet. */
export function toNewsItem(a:Article,now:number):NewsItem|null{
  const at=Date.parse(a.published_at??''),title=clean(a.title,220),url=String(a.url??'');
  if(!a.uuid||!title||!Number.isFinite(at)||!/^https:\/\//.test(url))return null;
  const tickers=[...new Set((a.entities??[]).map(tickerOf).filter((t):t is string=>!!t))].slice(0,4);
  if(!tickers.length)return null;
  return {id:`mx-${a.uuid}`,at:Math.min(at,now),title,source:clean(a.source,60)||'Marketaux',tickers,impact:'moyen',
    moves:Object.fromEntries(tickers.map(t=>[t,quoteAt(t,now).changePct])),why:clean(a.description||a.snippet,320),url,real:true};
}

export function createNewsService(o:{key:()=>string,fetchImpl?:typeof fetch,now?:()=>number}){
  const now=o.now??Date.now;
  let items:NewsItem[]=[],fetchedAt=0,failedAt=0,pending:Promise<void>|null=null;
  async function refresh(key:string){
    const q=new URLSearchParams({api_token:key,language:'fr',must_have_entities:'true'});
    try{
      const res=await (o.fetchImpl??fetch)(`${URL_ALL}?${q}`,{signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw new Error(`HTTP ${res.status}`);
      const body=await res.json() as {data?:Article[]};
      const t=now(),fresh=(body.data??[]).map(a=>toNewsItem(a,t)).filter((n):n is NewsItem=>!!n);
      const seen=new Set(fresh.map(n=>n.id));
      items=[...fresh,...items.filter(n=>!seen.has(n.id))].sort((a,b)=>b.at-a.at).slice(0,KEEP);
      fetchedAt=t;failedAt=0;
    }catch{failedAt=now()}
  }
  return async function feed():Promise<NewsFeed>{
    const key=o.key().trim();
    if(!key)return {source:'simulation',items:[]};
    const t=now();
    // Échec récent : on attend aussi 5 minutes avant de réessayer, pour ne pas épuiser le quota.
    if(t-fetchedAt>=NEWS_TTL&&t-failedAt>=NEWS_TTL){pending??=refresh(key).finally(()=>{pending=null});await pending}
    if(items.length)return {source:'marketaux',items};
    return {source:'simulation',items:[],note:failedAt?'Les actualités réelles sont indisponibles pour le moment : dépêches simulées.':'Aucune actualité récente sur les actifs de QuantX : dépêches simulées.'};
  };
}
