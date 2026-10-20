import {simulate} from './agent-engine.ts';
import {CAPITAL, FEE, fresh, valueAt} from './ledger.ts';
import {DAY, instrument, priceAt, toEur} from './mock/sim.ts';
import type {Backtest, BacktestPoint, StrategyRules} from './types.ts';

/**
 * Backtest sur 6 mois : le moteur de l’agent (agent-engine.ts) rejoue la stratégie sur des bougies d’une heure,
 * avec un portefeuille neuf de 10 000 € et 0,1 % de frais par ordre. Une stratégie testée se comporte donc exactement
 * comme quand l’agent l’exécute. Référence : le même capital réparti à parts égales entre ses actifs dès le départ (buy & hold).
 */
export const SPAN=182*DAY;

export function backtest(rules:StrategyRules,now:number):Backtest{
  const start=now-SPAN;
  const {pf}=simulate([{...rules,id:'backtest',source:'locale',created:0,active:true}],fresh(start),start,now);
  const cur=(t:string)=>instrument(t).currency;
  const hold=new Map(rules.assets.map(t=>[t,CAPITAL/rules.assets.length*(1-FEE)/toEur(priceAt(t,start),cur(t),start)]));
  const curve:BacktestPoint[]=[];
  let peak=CAPITAL,maxDd=0;
  for(let t=start;;t=Math.min(t+DAY,now)){
    const value=valueAt(pf,t),benchmark=[...hold].reduce((n,[k,q])=>n+q*toEur(priceAt(k,t),cur(k),t),0);
    peak=Math.max(peak,value);maxDd=Math.max(maxDd,(1-value/peak)*100);
    curve.push({t,value,benchmark});
    if(t>=now)break;
  }
  const sells=pf.trades.filter(t=>t.side==='vente'),end=curve.at(-1)!;
  return {returnPct:(end.value/CAPITAL-1)*100,benchmarkPct:(end.benchmark/CAPITAL-1)*100,benchmark:'Buy & hold',
    trades:sells.length,winRate:sells.length?sells.filter(t=>(t.pnlEur??0)>0).length/sells.length*100:0,maxDrawdown:maxDd,curve};
}
