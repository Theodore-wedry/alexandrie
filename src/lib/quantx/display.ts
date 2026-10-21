import {fmtCompact, fmtMoney, fmtNum, fmtQty} from './format';
import {instrument} from './mock/sim';

/** Libellés d’affichage des actifs : place de cotation, quantité détenue, prix et volume. */
const NYSE=new Set(['JPM','LLY']);
export function venueOf(ticker:string){
  const i=instrument(ticker);
  if(i.market==='crypto')return '';
  if(i.market==='paris')return 'Paris';
  if(i.kind==='indice'||i.kind==='macro')return '';
  return NYSE.has(ticker)?'NYSE':'Nasdaq';
}
/** « NVDA · Nasdaq », « AIR · Paris », « BTC ». */
export function tickerLine(ticker:string){const v=venueOf(ticker),l=instrument(ticker).label;return v?`${l} · ${v}`:l}
/** « 12 actions · NVDA », « 1 action · AIR », « 0,021 BTC ». */
export function holdingLine(ticker:string,qty:number){
  const i=instrument(ticker);
  if(i.kind==='crypto')return `${fmtQty(qty)} ${i.label}`;
  return `${fmtQty(qty)} ${i.sector==='ETF Monde'?'part':'action'}${qty>=2?'s':''} · ${i.label}`;
}
/** Prix affiché : points pour un indice, sans devise pour un taux de change, sinon dans la devise de cotation. */
export const priceOf=(ticker:string,price:number)=>{const i=instrument(ticker);return i.kind==='indice'||i.ticker==='EURUSD'?fmtNum(price,i.decimals):fmtMoney(price,i.currency,i.decimals)};
/** Volume : nombre de titres échangés (actions), montant échangé (cryptos). */
export function volumeOf(ticker:string,volume:number,price:number){
  const i=instrument(ticker);
  return i.kind==='crypto'?`${fmtCompact(volume*price)} $`:fmtCompact(volume);
}
/** Nom court pour les phrases (« 3 Nvidia »). */
export const shortName=(ticker:string)=>instrument(ticker).name.replace(/ (Platforms|Chase|Electric)$/,'');
