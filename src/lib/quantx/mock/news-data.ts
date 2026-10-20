import type {Impact} from '../types';

/**
 * Actualités simulées, rédigées pour être crédibles sans rapporter de faits réels : uniquement des thèmes neutres
 * (résultats, secteur, macro, produit), jamais d’événement grave prêté à une vraie entreprise.
 * Les sources sont des libellés génériques : aucune dépêche n’est attribuée à un vrai média.
 * `dir` : sens que le titre suppose pour le premier actif cité (1 hausse, -1 baisse, 0 neutre) ;
 * une dépêche n’est publiée que si le cours simulé va dans ce sens au même instant.
 */
export type NewsTemplate={title:string,source:string,tickers:string[],impact:Impact,dir:1|-1|0};

export const NEWS_POOL:NewsTemplate[]=[
  {title:'Nvidia : les commandes de puces pour centres de données dépassent les attentes',source:'Fil Marchés',tickers:['NVDA','NDX'],impact:'fort',dir:1},
  {title:'BCE : le statu quo sur les taux est attendu, le discours scruté',source:'Données macro',tickers:['BNP.PA','CAC40','EURUSD'],impact:'moyen',dir:0},
  {title:'LVMH : croissance organique de 4 % au trimestre, l’Asie se redresse',source:'Communiqué société',tickers:['MC.PA','OR.PA','CAC40'],impact:'fort',dir:1},
  {title:'Bitcoin : les fonds indiciels enregistrent une cinquième semaine d’entrées nettes',source:'Agence Éco',tickers:['BTC','ETH'],impact:'moyen',dir:1},
  {title:'Pétrole : le Brent recule après une hausse surprise des stocks américains',source:'Fil Marchés',tickers:['TTE.PA'],impact:'moyen',dir:-1},
  {title:'Airbus : cadence de livraisons relevée, objectif annuel confirmé',source:'Communiqué société',tickers:['AIR.PA','CAC40'],impact:'moyen',dir:1},
  {title:'Inflation américaine : l’indice des prix ressort légèrement sous le consensus',source:'Données macro',tickers:['SPX','NDX','XAU','EURUSD'],impact:'fort',dir:1},
  {title:'Apple : demande solide pour la nouvelle gamme d’iPhone selon les données de distribution',source:'Note de broker',tickers:['AAPL'],impact:'moyen',dir:1},
  {title:'Schneider Electric profite de l’essor des centres de données',source:'Analyse sectorielle',tickers:['SU.PA','NVDA'],impact:'faible',dir:1},
  {title:'Tesla : livraisons trimestrielles en léger retrait, les marges sous pression',source:'Fil Marchés',tickers:['TSLA'],impact:'fort',dir:-1},
  {title:'Sanofi : avis favorable pour un traitement en immunologie',source:'Communiqué société',tickers:['SAN.PA'],impact:'moyen',dir:1},
  {title:'Microsoft : le cloud Azure accélère grâce aux services d’IA',source:'Note de broker',tickers:['MSFT','NDX'],impact:'moyen',dir:1},
  {title:'Ether : mise à jour du réseau prévue, frais de transaction au plus bas',source:'Agence Éco',tickers:['ETH','SOL'],impact:'faible',dir:0},
  {title:'Zone euro : l’activité dans les services repasse en zone d’expansion',source:'Données macro',tickers:['CAC40','SX5E','EURUSD'],impact:'moyen',dir:1},
  {title:'Amazon : AWS signe plusieurs contrats pluriannuels avec de grands comptes',source:'Fil Marchés',tickers:['AMZN'],impact:'faible',dir:1},
  {title:'Or : nouveau record en séance porté par les achats des banques centrales',source:'Agence Éco',tickers:['XAU'],impact:'moyen',dir:1},
  {title:'BNP Paribas : programme de rachat d’actions confirmé',source:'Communiqué société',tickers:['BNP.PA'],impact:'faible',dir:1},
  {title:'Meta : les revenus publicitaires progressent plus vite que prévu',source:'Note de broker',tickers:['META','GOOGL'],impact:'fort',dir:1},
  {title:'Solana : l’activité du réseau atteint un sommet mensuel',source:'Agence Éco',tickers:['SOL'],impact:'faible',dir:1},
  {title:'L’Oréal : la division luxe tire la croissance, prudence sur la Chine',source:'Communiqué société',tickers:['OR.PA','MC.PA'],impact:'moyen',dir:0},
  {title:'Alphabet : la recherche résiste face aux assistants d’IA, selon une étude',source:'Analyse sectorielle',tickers:['GOOGL'],impact:'moyen',dir:1},
  {title:'Dollar : le billet vert se raffermit après des chiffres de l’emploi solides',source:'Données macro',tickers:['EURUSD','XAU'],impact:'moyen',dir:-1},
  {title:'TotalEnergies : nouveaux parcs solaires mis en service en Europe',source:'Communiqué société',tickers:['TTE.PA'],impact:'faible',dir:0},
  {title:'Semi-conducteurs : un rapport pointe des tensions sur les capacités de gravure',source:'Analyse sectorielle',tickers:['NVDA','SU.PA','NDX'],impact:'moyen',dir:-1},
  {title:'Wall Street : rotation des valeurs technologiques vers les valeurs défensives',source:'Fil Marchés',tickers:['NDX','SPX','AAPL','MSFT'],impact:'moyen',dir:-1},
  {title:'Crypto : un cadre réglementaire européen précisé pour les plateformes',source:'Données macro',tickers:['BTC','ETH','SOL'],impact:'moyen',dir:0},
  {title:'CAC 40 : les valeurs du luxe pèsent sur l’indice en début de séance',source:'Fil Marchés',tickers:['CAC40','MC.PA','OR.PA'],impact:'faible',dir:-1},
  {title:'Airbus : une compagnie asiatique commande une centaine de monocouloirs',source:'Communiqué société',tickers:['AIR.PA'],impact:'moyen',dir:1},
  {title:'DAX : les industriels allemands soutenus par l’espoir d’une relance budgétaire',source:'Agence Éco',tickers:['DAX','SX5E'],impact:'faible',dir:1},
  {title:'Fed : un responsable évoque une baisse de taux « d’ici la fin de l’année »',source:'Données macro',tickers:['SPX','NDX','BTC','EURUSD'],impact:'fort',dir:1},
  {title:'Nvidia : un concurrent présente une puce d’inférence moins coûteuse',source:'Analyse sectorielle',tickers:['NVDA'],impact:'moyen',dir:-1},
];
