import {INSTRUMENTS} from './mock/instruments';
import {BROKERS} from './model';

/**
 * Logos ronds : fichiers officiels fournis (public/logos/assets) pour les actifs et les applis principales ;
 * les autres actions passent par le serveur (fournisseur de logos, mis en cache), sinon une initiale.
 */
const LOCAL:Record<string,string>={
  NVDA:'nvda',AAPL:'aapl',MSFT:'msft',TSLA:'tsla',META:'meta',GOOGL:'googl',BTC:'btc',ETH:'eth',SOL:'sol','AIR.PA':'air','SU.PA':'su',
  AMZN:'amzn',AVGO:'avgo',XAU:'xau','TTE.PA':'tte.png','SAN.PA':'san.png','BNP.PA':'bnp.png',LLY:'lly.png','MC.PA':'mc.png','OR.PA':'or.png',JPM:'jpm.png','CW8.PA':'cw8.png',
  traderepublic:'traderepublic',n26:'n26',revolut:'revolut',ibkr:'ibkr',coinbase:'coinbase',binance:'binance',
};
/** Sans extension : SVG fourni ; `.png` : icône officielle du site de l’entreprise. */
export const localLogo=(symbol:string)=>{const f=LOCAL[symbol];return f?`/logos/assets/${f.includes('.')?f:f+'.svg'}`:null};
/** Seules les actions et cryptos du catalogue sont demandées au serveur (indices et change : initiale). */
export function remoteLogo(symbol:string){
  const i=INSTRUMENTS.find(x=>x.ticker===symbol);
  return i&&(i.kind==='action'||i.kind==='crypto')?`/api/quantx/logo/${encodeURIComponent(symbol)}`:null;
}
/** Initiale affichée à défaut de logo : première lettre du nom de l’actif ou de l’appli. */
export function initialOf(symbol:string){
  const name=INSTRUMENTS.find(x=>x.ticker===symbol)?.name??BROKERS.find(b=>b.id===symbol)?.name??symbol;
  return name.replace(/^[^A-Za-zÀ-ÿ0-9]+/,'').charAt(0).toLocaleUpperCase('fr')||'?';
}
