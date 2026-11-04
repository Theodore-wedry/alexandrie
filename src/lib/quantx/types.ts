/** Types partagés de QuantX. Les services (marketData, news, aiAgent, portfolio) n’échangent que ces formes :
 * remplacer une simulation par une vraie API ne change pas les composants. */
export type MarketId='paris'|'us'|'crypto'|'fx';
export type AssetKind='indice'|'action'|'crypto'|'macro';
export type Currency='EUR'|'USD';

export type Instrument={
  ticker:string,
  /** Libellé court affiché (CAC 40, BTC…). */
  label:string,
  name:string,
  kind:AssetKind,
  market:MarketId,
  currency:Currency,
  sector:string,
  description:string,
  /** Capitalisation (milliards, dans la devise), PER, rendement du dividende (%). */
  cap?:number,pe?:number,dividend?:number,
  /** Nombre de décimales de la cotation. */
  decimals:number,
};

export type Quote={ticker:string,price:number,prevClose:number,open:number,high:number,low:number,volume:number,change:number,changePct:number,at:number};
export type Candle={t:number,o:number,h:number,l:number,c:number,v:number};
export type Range='1J'|'1S'|'1M'|'6M'|'1A';
/** Bougies à afficher, précédées de `lookback` bougies servant seulement au calcul des moyennes mobiles et du RSI. */
export type History={candles:Candle[],lookback:number,intraday:boolean};
export type KeyFigures={high52:number,low52:number,avgVolume:number,perf1y:number};

export type MarketPhase='ouvert'|'pré-ouverture'|'après-bourse'|'fermé';
export type MarketStatus={market:MarketId,label:string,phase:MarketPhase,/** Prochain changement d’état (ms). */next:number};

export type Impact='faible'|'moyen'|'fort';
/** `moves` : variation du jour (%) de chaque actif cité, à l’instant de la publication. */
export type NewsItem={id:string,title:string,source:string,at:number,tickers:string[],impact:Impact,moves:Record<string,number>,why:string,
  /** Vraie dépêche (Marketaux) : lien vers l’article ; `why` est alors l’extrait donné par la source. */url?:string,real?:boolean};

export type Indicator='rsi'|'price_vs_sma50'|'price_vs_sma200'|'sma50_vs_sma200'|'change_1d'|'change_5d';
/** `<` / `>` : l’indicateur est sous / au-dessus du seuil. `crosses_below` / `crosses_above` : il vient de franchir le seuil (au-dessus au point précédent, en dessous maintenant, et inversement). */
export type Operator='<'|'>'|'crosses_below'|'crosses_above';
export type Condition={indicator:Indicator,op:Operator,value:number};
export type Risk='prudent'|'modéré'|'agressif';
export type StrategyRules={name:string,summary:string,assets:string[],entry:Condition[],exit:Condition[],stopLoss:number,takeProfit:number,positionSize:number,risk:Risk,notes:string};
/** `active` : l’agent applique la stratégie (nouvelles entrées) ; en pause, il gère seulement les positions qu’elle a déjà ouvertes. */
export type StrategyStatus='brouillon'|'active'|'pause';
/** Résultat d’un test sur 6 mois, sans la courbe (gardé avec la stratégie). */
export type BacktestSummary=Omit<Backtest,'curve'>;
export type Strategy=StrategyRules&{id:string,source:'bibliothèque'|'ia'|'locale',prompt?:string,created:number,active?:boolean,
  /** QuantX : brouillon (jamais lancée), active (l’agent l’applique) ou en pause. `active` en découle. */status?:StrategyStatus,
  test?:BacktestSummary,activatedAt?:number};
export type BacktestPoint={t:number,value:number,benchmark:number};
export type Backtest={returnPct:number,benchmarkPct:number,benchmark:string,trades:number,winRate:number,maxDrawdown:number,curve:BacktestPoint[]};

export type Side='achat'|'vente';
/** Origine d’un ordre démo : l’agent (stratégies), un ordre manuel, ou Herzig (plan validé par l’utilisateur). */
export type OrderSource='agent'|'manuel'|'herzig';
export type Trade={id:string,at:number,ticker:string,side:Side,qty:number,price:number,currency:Currency,valueEur:number,feeEur:number,
  /** Gain ou perte réalisé (ventes seulement), frais inclus. */pnlEur?:number,source:OrderSource,reason?:string,/** Stratégie de l’agent à l’origine de l’ordre. */strategy?:string};
export type Position={ticker:string,qty:number,/** Prix moyen d’achat, dans la devise de l’actif. */avg:number,/** Coût total en euros, frais inclus. */costEur:number,openedAt:number,source:OrderSource,
  /** Stratégie de l’agent qui a ouvert la position : c’est elle qui décide de la sortie. */strategy?:string,
  /** Pourquoi la position a été ouverte (plan d’Herzig). */reason?:string};
/** Versement programmé ajouté au portefeuille démo (argent fictif) : il compte dans le capital investi, pas dans la performance. */
export type Deposit={at:number,amount:number,label:string};
/** Trade automatique du boost (données fictives, voir boost.ts) : tout est fixé à l’ouverture, d’après la graine du compte. */
export type AutoTrade={n:number,ticker:string,openAt:number,closeAt:number,sizeEur:number,/** Prix d’entrée et de sortie prévus, devise de l’actif. */entry:number,exit:number,pnlEur:number,loser:boolean};
/** `next` : prochaine heure à jouer ; `base` : résultat cumulé des trades fermés retirés du détail (avant `until`). */
export type AutoBook={since:number,next:number,open:AutoTrade[],closed:AutoTrade[],base:{until:number,pnlEur:number}};
export type PortfolioState={v:1,startedAt:number,initial:number,cash:number,positions:Position[],trades:Trade[],deposits?:Deposit[],
  /** Posé par le serveur seulement (QUANTX_BOOST), jamais enregistré : voir boost.ts. */boost?:{cap:number},
  /** Trades automatiques du boost, enregistrés par le serveur. */auto?:AutoBook};

export type AgentStatus='actif'|'pause';
/** Ce qui a déclenché une décision ; « signal ignoré » : signal d’entrée sans ordre (liquidités, actif déjà détenu). */
export type Trigger='entrée'|'sortie'|'stop-loss'|'take-profit'|'signal ignoré';
/** Valeur d’une condition sur la bougie de la décision (et sur la précédente, pour les croisements). */
export type Reading={indicator:Indicator,op:Operator,threshold:number,value:number|null,prev:number|null};
export type AgentEvent={id:string,at:number,ticker:string,side:Side|'attente',qty:number,price:number,currency:Currency,reason:string,pnlEur?:number,
  strategyId:string,strategyName:string,/** Règles telles qu’appliquées au moment de la décision. */rules:string,trigger:Trigger,readings:Reading[],
  /** Prix d’entrée, stop et objectif de la position concernée (devise de l’actif). */levels?:{entry:number,stop?:number,take?:number}};
export type AgentState={v:2,status:AgentStatus,startedAt:number,
  /** Valeur du portefeuille au premier démarrage : base de la performance de l’agent. */startValue:number,
  /** Dernier instant analysé (ms) : à l’ouverture de QuantX, l’agent rejoue les bougies closes depuis. */lastBar:number,
  log:AgentEvent[]};
