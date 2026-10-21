import type {Instrument} from '../types';

/**
 * Catalogue simulé : vrais tickers, cotations plausibles (clôture du vendredi 16 octobre 2026, date d’ancrage de la simulation).
 * `vol` : volatilité quotidienne, `beta` : sensibilité au facteur de marché, `volume` : volume moyen d’une séance.
 */
type Sim={ref:number,vol:number,beta:number,volume:number};
type Entry=Instrument&Sim;

const E=(i:Entry)=>i;
const ENTRIES:Entry[]=[
  E({ticker:'CAC40',label:'CAC 40',name:'CAC 40',kind:'indice',market:'paris',currency:'EUR',sector:'Indice',decimals:2,ref:8162.4,vol:.0094,beta:1,volume:92e6,
    description:'Les 40 plus grandes capitalisations cotées à Paris, pondérées par le flottant.'}),
  E({ticker:'SX5E',label:'Euro Stoxx 50',name:'Euro Stoxx 50',kind:'indice',market:'paris',currency:'EUR',sector:'Indice',decimals:2,ref:5634.8,vol:.0092,beta:.95,volume:0,
    description:'Les 50 premières valeurs de la zone euro.'}),
  E({ticker:'DAX',label:'DAX',name:'DAX 40',kind:'indice',market:'paris',currency:'EUR',sector:'Indice',decimals:2,ref:24215.6,vol:.0098,beta:.9,volume:0,
    description:'Les 40 principales valeurs de la Bourse de Francfort.'}),
  E({ticker:'SPX',label:'S&P 500',name:'S&P 500',kind:'indice',market:'us',currency:'USD',sector:'Indice',decimals:2,ref:6648.3,vol:.0098,beta:1,volume:0,
    description:'Les 500 plus grandes entreprises cotées aux États-Unis.'}),
  E({ticker:'NDX',label:'Nasdaq 100',name:'Nasdaq 100',kind:'indice',market:'us',currency:'USD',sector:'Indice',decimals:2,ref:24612.7,vol:.0124,beta:1.25,volume:0,
    description:'Les 100 premières valeurs non financières du Nasdaq, à dominante technologique.'}),
  E({ticker:'EURUSD',label:'EUR/USD',name:'Euro / Dollar',kind:'macro',market:'fx',currency:'USD',sector:'Change',decimals:4,ref:1.0846,vol:.0042,beta:0,volume:0,
    description:'Nombre de dollars pour un euro. Sert aussi à convertir en euros les actifs cotés en dollars.'}),
  E({ticker:'XAU',label:'Or',name:'Or (once)',kind:'macro',market:'fx',currency:'USD',sector:'Matières premières',decimals:2,ref:4186.5,vol:.011,beta:0,volume:0,
    description:'Prix d’une once d’or en dollars, valeur refuge suivie de près en période d’incertitude.'}),
  E({ticker:'BTC',label:'BTC',name:'Bitcoin',kind:'crypto',market:'crypto',currency:'USD',sector:'Crypto-actifs',decimals:0,ref:108450,vol:.026,beta:1,volume:38e3,cap:2150,
    description:'Première crypto-monnaie par capitalisation, à l’offre plafonnée à 21 millions d’unités.'}),
  E({ticker:'ETH',label:'ETH',name:'Ether',kind:'crypto',market:'crypto',currency:'USD',sector:'Crypto-actifs',decimals:2,ref:3912.4,vol:.034,beta:1.2,volume:620e3,cap:472,
    description:'Monnaie du réseau Ethereum, socle de la finance décentralisée et des contrats programmables.'}),
  E({ticker:'SOL',label:'SOL',name:'Solana',kind:'crypto',market:'crypto',currency:'USD',sector:'Crypto-actifs',decimals:2,ref:192.36,vol:.045,beta:1.4,volume:7.4e6,cap:104,
    description:'Réseau rapide et peu coûteux, très utilisé pour les paiements et les applications grand public.'}),
  E({ticker:'AAPL',label:'AAPL',name:'Apple',kind:'action',market:'us',currency:'USD',sector:'Technologie',decimals:2,ref:247.82,vol:.016,beta:1.05,volume:52e6,cap:3690,pe:33.4,dividend:.4,
    description:'iPhone, Mac et services (App Store, iCloud, Apple Pay) : un écosystème qui fidélise plus d’un milliard d’utilisateurs.'}),
  E({ticker:'MSFT',label:'MSFT',name:'Microsoft',kind:'action',market:'us',currency:'USD',sector:'Technologie',decimals:2,ref:512.64,vol:.014,beta:1,volume:21e6,cap:3810,pe:36.8,dividend:.7,
    description:'Cloud Azure, logiciels Office et Windows, et partenaire majeur de l’IA générative en entreprise.'}),
  E({ticker:'NVDA',label:'NVDA',name:'Nvidia',kind:'action',market:'us',currency:'USD',sector:'Semi-conducteurs',decimals:2,ref:184.21,vol:.027,beta:1.6,volume:178e6,cap:4480,pe:47.2,dividend:.02,
    description:'Leader des processeurs graphiques qui équipent les centres de données dédiés à l’intelligence artificielle.'}),
  E({ticker:'AMZN',label:'AMZN',name:'Amazon',kind:'action',market:'us',currency:'USD',sector:'Distribution / Cloud',decimals:2,ref:224.15,vol:.019,beta:1.15,volume:44e6,cap:2390,pe:34.1,
    description:'Commerce en ligne, publicité et AWS, premier fournisseur mondial de cloud.'}),
  E({ticker:'GOOGL',label:'GOOGL',name:'Alphabet',kind:'action',market:'us',currency:'USD',sector:'Technologie',decimals:2,ref:246.73,vol:.018,beta:1.05,volume:31e6,cap:2980,pe:25.6,dividend:.3,
    description:'Maison mère de Google : recherche, YouTube, Android et Google Cloud.'}),
  E({ticker:'META',label:'META',name:'Meta Platforms',kind:'action',market:'us',currency:'USD',sector:'Technologie',decimals:2,ref:718.4,vol:.021,beta:1.2,volume:12e6,cap:1810,pe:27.9,dividend:.3,
    description:'Facebook, Instagram et WhatsApp : plus de 3 milliards d’utilisateurs quotidiens, financés par la publicité.'}),
  E({ticker:'TSLA',label:'TSLA',name:'Tesla',kind:'action',market:'us',currency:'USD',sector:'Automobile',decimals:2,ref:431.58,vol:.034,beta:1.7,volume:96e6,cap:1390,pe:182,
    description:'Véhicules électriques, stockage d’énergie et conduite autonome. Titre réputé très volatil.'}),
  E({ticker:'AVGO',label:'AVGO',name:'Broadcom',kind:'action',market:'us',currency:'USD',sector:'Semi-conducteurs',decimals:2,ref:352.4,vol:.025,beta:1.4,volume:22e6,cap:1660,pe:38.5,dividend:.7,
    description:'Puces de réseau et logiciels d’infrastructure, fournisseur clé des centres de données.'}),
  E({ticker:'JPM',label:'JPM',name:'JPMorgan Chase',kind:'action',market:'us',currency:'USD',sector:'Banque',decimals:2,ref:302.1,vol:.013,beta:1.05,volume:9e6,cap:830,pe:15.2,dividend:1.9,
    description:'Première banque américaine : banque de détail, banque d’investissement et gestion d’actifs.'}),
  E({ticker:'LLY',label:'LLY',name:'Eli Lilly',kind:'action',market:'us',currency:'USD',sector:'Santé',decimals:2,ref:812.5,vol:.017,beta:.6,volume:3.6e6,cap:770,pe:52.3,dividend:.7,
    description:'Laboratoire américain porté par ses traitements contre le diabète et l’obésité.'}),
  E({ticker:'CW8.PA',label:'CW8',name:'ETF MSCI World',kind:'action',market:'paris',currency:'EUR',sector:'ETF Monde',decimals:2,ref:612.8,vol:.008,beta:.85,volume:24e3,
    description:'Fonds indiciel qui réplique environ 1 400 grandes entreprises de 23 pays développés : une base diversifiée.'}),
  E({ticker:'MC.PA',label:'MC',name:'LVMH',kind:'action',market:'paris',currency:'EUR',sector:'Luxe',decimals:2,ref:612.3,vol:.017,beta:1.15,volume:520e3,cap:306,pe:24.1,dividend:2.1,
    description:'Numéro un mondial du luxe : Louis Vuitton, Dior, Moët Hennessy, Sephora.'}),
  E({ticker:'OR.PA',label:'OR',name:'L’Oréal',kind:'action',market:'paris',currency:'EUR',sector:'Cosmétiques',decimals:2,ref:378.45,vol:.013,beta:.8,volume:410e3,cap:202,pe:30.2,dividend:1.9,
    description:'Leader mondial de la beauté, présent dans 150 pays avec une quarantaine de marques.'}),
  E({ticker:'AIR.PA',label:'AIR',name:'Airbus',kind:'action',market:'paris',currency:'EUR',sector:'Aéronautique',decimals:2,ref:206.84,vol:.016,beta:1.1,volume:1.1e6,cap:164,pe:28.7,dividend:1.4,
    description:'Premier constructeur mondial d’avions commerciaux, également présent dans la défense et l’espace.'}),
  E({ticker:'TTE.PA',label:'TTE',name:'TotalEnergies',kind:'action',market:'paris',currency:'EUR',sector:'Énergie',decimals:2,ref:54.92,vol:.014,beta:.75,volume:5.2e6,cap:126,pe:8.4,dividend:5.9,
    description:'Pétrole, gaz et électricité bas carbone : une major qui investit dans le solaire et l’éolien.'}),
  E({ticker:'BNP.PA',label:'BNP',name:'BNP Paribas',kind:'action',market:'paris',currency:'EUR',sector:'Banque',decimals:2,ref:77.86,vol:.017,beta:1.2,volume:3.4e6,cap:88,pe:7.6,dividend:6.2,
    description:'Première banque de la zone euro par la taille du bilan.'}),
  E({ticker:'SAN.PA',label:'SAN',name:'Sanofi',kind:'action',market:'paris',currency:'EUR',sector:'Santé',decimals:2,ref:82.14,vol:.012,beta:.55,volume:2.1e6,cap:101,pe:12.9,dividend:4.6,
    description:'Laboratoire pharmaceutique : immunologie, vaccins et maladies rares.'}),
  E({ticker:'SU.PA',label:'SU',name:'Schneider Electric',kind:'action',market:'paris',currency:'EUR',sector:'Équipements électriques',decimals:2,ref:236.5,vol:.016,beta:1.1,volume:980e3,cap:133,pe:29.4,dividend:1.7,
    description:'Gestion de l’énergie et automatismes, très exposé à l’essor des centres de données.'}),
];

export const INSTRUMENTS:Instrument[]=ENTRIES.map(({ref:_r,vol:_v,beta:_b,volume:_vo,...i})=>i);
export const SIM:Record<string,Sim>=Object.fromEntries(ENTRIES.map(e=>[e.ticker,{ref:e.ref,vol:e.vol,beta:e.beta,volume:e.volume}]));
/** Bandeau défilant : indices, change, or et cryptos. */
export const TAPE=['CAC40','SX5E','DAX','SPX','NDX','EURUSD','XAU','BTC','ETH','SOL'];
export const DEFAULT_WATCHLIST=['NVDA','AAPL','MC.PA','AIR.PA','TTE.PA','BTC','ETH'];
