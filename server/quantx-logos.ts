import {INSTRUMENTS} from '../src/lib/quantx/mock/instruments.ts';
import type {QuantXStore} from './quantx-store.ts';

/**
 * Logos des actifs sans fichier fourni (public/logos/assets) : demandés au fournisseur Logo.dev par le serveur,
 * avec la clé LOGO_DEV_KEY lue dans l’environnement (jamais dans le code ni dans le navigateur), puis gardés en cache
 * (mémoire + base). Sans clé, ou si le fournisseur ne répond pas : null, et l’interface affiche l’initiale de l’actif.
 * Seuls les actifs du catalogue sont acceptés : le serveur ne sert pas de relais vers des adresses arbitraires.
 */
const DOMAINS:Record<string,string>={
  AMZN:'amazon.com',AVGO:'broadcom.com',JPM:'jpmorganchase.com',LLY:'lilly.com',
  'MC.PA':'lvmh.com','OR.PA':'loreal.com','TTE.PA':'totalenergies.com','BNP.PA':'bnpparibas.com','SAN.PA':'sanofi.com','CW8.PA':'amundietf.fr',
};
const ALLOWED=new Set(INSTRUMENTS.filter(i=>i.kind==='action'||i.kind==='crypto').map(i=>i.ticker));
const TYPES=['image/png','image/jpeg','image/webp','image/svg+xml'];

export type Logo={type:string,body:Buffer};

export function createLogoService(o:{key:()=>string,cache:QuantXStore['logo'],fetchImpl?:typeof fetch}){
  const memory=new Map<string,Logo|null>();
  const misses=new Map<string,number>();
  return async function logo(raw:string):Promise<Logo|null>{
    const symbol=raw.toUpperCase();
    if(!ALLOWED.has(symbol))return null;
    if(memory.has(symbol))return memory.get(symbol)!;
    const cached=await o.cache.get(symbol).catch(()=>null);
    if(cached){const l={type:cached.type,body:Buffer.from(cached.data,'base64')};memory.set(symbol,l);return l}
    const key=o.key().trim();
    // Échec récent : pas de nouvel appel avant une heure.
    if(!key||(misses.get(symbol)??0)>Date.now()-3_600_000)return null;
    const target=DOMAINS[symbol]?`https://img.logo.dev/${DOMAINS[symbol]}`:`https://img.logo.dev/ticker/${encodeURIComponent(symbol.replace(/\.PA$/,''))}`;
    try{
      const res=await (o.fetchImpl??fetch)(`${target}?token=${encodeURIComponent(key)}&size=128&format=png&retina=true&fallback=404`,{signal:AbortSignal.timeout(6000)});
      const type=(res.headers.get('content-type')??'').split(';')[0].trim();
      if(!res.ok||!TYPES.includes(type))throw new Error(`HTTP ${res.status}`);
      const body=Buffer.from(await res.arrayBuffer());
      if(body.length>250_000)throw new Error('image trop lourde');
      const l={type,body};
      memory.set(symbol,l);
      await o.cache.put(symbol,type,body.toString('base64')).catch(()=>undefined);
      return l;
    }catch{misses.set(symbol,Date.now());return null}
  };
}
