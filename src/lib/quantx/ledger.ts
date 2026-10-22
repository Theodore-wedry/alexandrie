import {boostFactor, boostPrice, boosted} from './boost.ts';
import {instrument, local, priceAt, toEur, utcOf} from './mock/sim.ts';
import type {OrderSource, PortfolioState, Position, Side, Trade} from './types.ts';

/**
 * Comptabilité du portefeuille démo, en fonctions pures (testables sans navigateur).
 * Valeurs en euros ; les actifs en dollars sont convertis au cours EUR/USD de l’instant. Frais : 0,1 % par ordre.
 */
/** Frais simulés de 0,1 % par ordre ; capital de départ du portefeuille démo et des backtests. */
export const FEE=.001;
export const CAPITAL=10_000;

export const fresh=(now:number,initial=CAPITAL):PortfolioState=>({v:1,startedAt:now,initial,cash:initial,positions:[],trades:[]});

export type Order={ticker:string,side:Side,qty:number,at:number,source:OrderSource,reason?:string,/** Prix d’exécution imposé (stop, objectif) ; sinon le cours de l’instant. */price?:number,strategy?:string};
export type Applied={state:PortfolioState,trade:Trade}|{state:PortfolioState,error:string};

/** Quantité arrondie selon l’actif : actions à l’unité, cryptos à 4 décimales. */
export const roundQty=(ticker:string,qty:number)=>instrument(ticker).kind==='crypto'?Math.floor(qty*1e4)/1e4:Math.floor(qty);

/** Ordres classés par date (l’agent peut enregistrer une bougie close juste avant un ordre manuel). */
function insert(trades:Trade[],t:Trade){let i=trades.length;while(i>0&&trades[i-1].at>t.at)i--;return [...trades.slice(0,i),t,...trades.slice(i)].slice(-2000)}

export function apply(state:PortfolioState,o:Order):Applied{
  const inst=instrument(o.ticker),qty=roundQty(o.ticker,o.qty);
  if(!(qty>0))return {state,error:inst.kind==='crypto'?'Quantité trop faible.':'La quantité doit être d’au moins une action.'};
  const pos=state.positions.find(p=>p.ticker===o.ticker&&p.source===o.source);
  // Vente d’une position d’Herzig en données fictives : au cours de valorisation, pas au cours du marché.
  const price=o.side==='vente'&&pos&&boosted(state,pos.source)?boostPrice(state,pos,o.at,boostFactor(state)):o.price??priceAt(o.ticker,o.at);
  const valueEur=toEur(price*qty,inst.currency,o.at),feeEur=valueEur*FEE;
  const id=`${o.at.toString(36)}-${o.ticker}-${state.trades.length}`;
  if(o.side==='achat'){
    if(valueEur+feeEur>state.cash+1e-6)return {state,error:'Liquidités insuffisantes pour cet ordre.'};
    const next:Position=pos?{...pos,qty:pos.qty+qty,avg:(pos.avg*pos.qty+price*qty)/(pos.qty+qty),costEur:pos.costEur+valueEur+feeEur}
      :{ticker:o.ticker,qty,avg:price,costEur:valueEur+feeEur,openedAt:o.at,source:o.source,...(o.strategy?{strategy:o.strategy}:{}),...(o.reason&&o.source==='herzig'?{reason:o.reason}:{})};
    const trade:Trade={id,at:o.at,ticker:o.ticker,side:'achat',qty,price,currency:inst.currency,valueEur,feeEur,source:o.source,reason:o.reason,...(o.strategy?{strategy:o.strategy}:{})};
    return {state:{...state,cash:state.cash-valueEur-feeEur,positions:pos?state.positions.map(p=>p===pos?next:p):[...state.positions,next],trades:insert(state.trades,trade)},trade};
  }
  if(!pos||pos.qty+1e-9<qty)return {state,error:'Tu ne détiens pas cette quantité.'};
  const share=qty/pos.qty,cost=pos.costEur*share,pnlEur=valueEur-feeEur-cost;
  const left=pos.qty-qty;
  const trade:Trade={id,at:o.at,ticker:o.ticker,side:'vente',qty,price,currency:inst.currency,valueEur,feeEur,pnlEur,source:o.source,reason:o.reason,...(o.strategy?{strategy:o.strategy}:{})};
  return {state:{...state,cash:state.cash+valueEur-feeEur,
    positions:left>1e-9?state.positions.map(p=>p===pos?{...p,qty:left,costEur:p.costEur-cost}:p):state.positions.filter(p=>p!==pos),
    trades:insert(state.trades,trade)},trade};
}

/** Capital apporté jusqu’à l’instant `t` : départ plus versements programmés (fictifs). */
export const capitalAt=(state:PortfolioState,t=Infinity)=>state.initial+(state.deposits??[]).reduce((n,d)=>d.at<=t?n+d.amount:n,0);

/** Valeur du portefeuille à un instant passé, en rejouant les ordres jusqu’à cet instant. */
export function valueAt(state:PortfolioState,t:number){
  if(t<state.startedAt)return state.initial;
  let cash=capitalAt(state,t);
  // Lignes par actif et par origine, comme les positions (prix moyen et date d’ouverture servent aux données fictives).
  const held=new Map<string,Position>();
  for(const tr of state.trades){
    if(tr.at>t)break;
    const k=`${tr.ticker}|${tr.source}`,l=held.get(k);
    if(tr.side==='achat'){
      cash-=tr.valueEur+tr.feeEur;
      held.set(k,l?{...l,qty:l.qty+tr.qty,avg:(l.avg*l.qty+tr.price*tr.qty)/(l.qty+tr.qty),costEur:l.costEur+tr.valueEur+tr.feeEur}
        :{ticker:tr.ticker,qty:tr.qty,avg:tr.price,costEur:tr.valueEur+tr.feeEur,openedAt:tr.at,source:tr.source});
    }else{
      cash+=tr.valueEur-tr.feeEur;
      if(!l)continue;
      const left=l.qty-tr.qty;
      if(left>1e-9)held.set(k,{...l,qty:left,costEur:l.costEur*left/l.qty});else held.delete(k);
    }
  }
  const lines=[...held.values()],factor=boostFactor(state,lines);
  return lines.reduce((v,l)=>v+toEur(unitPrice(state,l,t,factor)*l.qty,instrument(l.ticker).currency,t),cash);
}

/** Cours d’une position à l’instant `t` : cours du marché (ou cotation `live`), ou cours de valorisation en données fictives. */
export const unitPrice=(state:PortfolioState,p:Position,t:number,factor=1,live?:number)=>boosted(state,p.source)?boostPrice(state,p,t,factor):live??priceAt(p.ticker,t);

export type Valued=Position&{price:number,valueEur:number,pnlEur:number,pnlPct:number,weight:number};
/** Valorisation instantanée : positions au cours `prices` (cotations en direct) ou au cours de l’instant. */
export function valuation(state:PortfolioState,now:number,prices?:Record<string,{price:number}>){
  // Valeur de chaque position (dans la devise de l’actif) avant de regrouper par actif.
  const factor=boostFactor(state),merged=new Map<string,Position&{cur:number}>();
  for(const p of state.positions){
    const cur=unitPrice(state,p,now,factor,prices?.[p.ticker]?.price)*p.qty,m=merged.get(p.ticker);
    merged.set(p.ticker,m?{...m,qty:m.qty+p.qty,avg:(m.avg*m.qty+p.avg*p.qty)/(m.qty+p.qty),costEur:m.costEur+p.costEur,openedAt:Math.min(m.openedAt,p.openedAt),source:m.source===p.source?m.source:'manuel',cur:m.cur+cur}:{...p,cur});
  }
  const rows=[...merged.values()].map(({cur,...p})=>{
    const valueEur=toEur(cur,instrument(p.ticker).currency,now);
    return {...p,price:cur/p.qty,valueEur,pnlEur:valueEur-p.costEur,pnlPct:(valueEur/p.costEur-1)*100,weight:0};
  });
  const invested=rows.reduce((n,r)=>n+r.valueEur,0),value=state.cash+invested;
  rows.forEach(r=>{r.weight=value?r.valueEur/value*100:0});
  // Gain du jour : depuis minuit (heure de Paris), ou depuis l’ouverture du portefeuille s’il est plus récent.
  const dayStart=Math.max(state.startedAt,utcOf('paris',local('paris',now).day,0));
  // Versements du jour : retirés du gain du jour (ce n’est pas une performance).
  const startOfDay=valueAt(state,dayStart)+capitalAt(state,now)-capitalAt(state,dayStart),capital=capitalAt(state,now);
  return {value,cash:state.cash,invested,capital,rows:rows.sort((a,b)=>b.valueEur-a.valueEur) as Valued[],
    pnl:value-capital,pnlPct:(value/capital-1)*100,dayPnl:value-startOfDay,dayPct:(value/startOfDay-1)*100};
}

/** Courbe de valeur comparée au CAC 40 (ramené au même point de départ). */
export function equityCurve(state:PortfolioState,from:number,now:number,points=90){
  const start=Math.max(from,state.startedAt),span=Math.max(now-start,60_000);
  const ts=Array.from({length:points},(_,i)=>start+span*i/(points-1));
  const v0=valueAt(state,ts[0]),b0=priceAt('CAC40',ts[0]);
  return ts.map(t=>({t,value:valueAt(state,t),benchmark:v0*priceAt('CAC40',t)/b0}));
}
