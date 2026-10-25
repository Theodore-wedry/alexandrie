import type {Timeframe} from '../../lib/quantx/chart-math';
import type {Drawing} from '../../lib/quantx/model';
import type {StudyInstance} from '../../lib/quantx/studies';
import type {Candle, Quote} from '../../lib/quantx/types';

/**
 * Contrat du moteur de graphique de QuantX. L’écran Graphiques ne parle qu’à ce contrat :
 * aujourd’hui TradingView Lightweight Charts (TradingChart.tsx) ; le jour où la licence Advanced Charts arrive,
 * seule l’implémentation change (voir QUANTX_TODO.md).
 */
export type ChartType='candles'|'hollow'|'bars'|'heikin'|'line'|'area'|'baseline';
export const CHART_TYPES:{id:ChartType,label:string}[]=[
  {id:'candles',label:'Bougies'},{id:'hollow',label:'Bougies creuses'},{id:'heikin',label:'Heikin Ashi'},{id:'bars',label:'Barres'},
  {id:'line',label:'Ligne'},{id:'area',label:'Aire'},{id:'baseline',label:'Ligne de base'},
];
export type Tool='cross'|'trend'|'ray'|'extended'|'arrow'|'hline'|'hray'|'vline'|'channel'|'rect'|'fib'|'brush'|'text'|'ruler'|'erase';
export type Signal={t:number,side:'achat'|'vente',label:string};
/** Position manuelle ouverte sur l’actif affiché (prix dans la devise de l’actif). */
export type ChartPosition={entry:number,qty:number,sl?:number,tp?:number,/** Gain ou perte estimé en euros si le cours vaut `price`. */pnlAt:(price:number)=>number};

export type ChartEngineProps={
  candles:Candle[],ticker:string,tf:Timeframe,type:ChartType,
  studies:StudyInstance[],signals:Signal[],
  tool:Tool,onToolDone:()=>void,drawings:Drawing[],onDrawings:(d:Drawing[])=>void,
  /** Réglages ou retrait d’un indicateur depuis la légende. */
  onStudyEdit?:(id:string)=>void,onStudyRemove?:(id:string)=>void,
  position?:ChartPosition|null,
  /** Nouveau stop loss / take profit posé à la souris (null : retiré). */
  onLevels?:(levels:{sl:number|null,tp:number|null})=>void,
  /** Niveau en cours de glisser (null à la fin), pour l’afficher en direct ailleurs. */
  onPreview?:(drag:{which:'sl'|'tp',price:number}|null)=>void,
  /** Cotation affichée en haut du graphique ; `live` : vrai cours (sinon cours simulé). */
  quote?:Quote|null,live?:boolean,
  /** Second graphique de la grille : affichage seul. */
  readOnly?:boolean,
};
