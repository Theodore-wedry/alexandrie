import {allMet, indicatorAt, seriesOf, type Series} from './indicators.ts';
import {apply, roundQty, valueAt} from './ledger.ts';
import {DAY, MIN, bars, closeOf, instrument, prevTrading, priceAt, sessionDay, toEur} from './mock/sim.ts';
import {FEE} from './strategies.ts';
import {fmtMoney, fmtNum, fmtPct, fmtQty, fmtSignedEur} from './format.ts';
import type {AgentEvent, AgentState, Candle, Condition, PortfolioState} from './types.ts';

/**
 * Moteur de l’agent démo, en fonctions pures : il lit les bougies de 5 minutes closes depuis sa dernière analyse,
 * applique les règles de la stratégie et passe les ordres fictifs dans le portefeuille.
 * Les raisons sont rédigées à partir des valeurs réellement observées (textes pré-rédigés, sans appel à l’IA).
 */
export const BAR=5;
/** Au-delà, les bougies manquées (page fermée) ne sont pas rattrapées. */
export const MAX_CATCHUP=2*DAY;

export const freshAgent=():AgentState=>({v:1,status:'arrêté',strategy:null,startedAt:0,startValue:0,lastBar:0,log:[]});

const pick=<T,>(list:T[],seed:number)=>list[Math.abs(seed)%list.length];
function why(c:Condition,v:number,seed:number){
  const n=fmtNum(Math.abs(v),1),x=fmtNum(c.value,c.indicator==='rsi'?0:1);
  switch(c.indicator){
    case 'rsi':return c.op==='<'
      ?pick([`le RSI (5 min) est tombé à ${fmtNum(v,1)}, sous le seuil de ${x} : les vendeurs ont pris trop d’avance`,`RSI à ${fmtNum(v,1)} (seuil ${x}) : zone de survente, un rebond technique devient probable`],seed)
      :pick([`le RSI (5 min) atteint ${fmtNum(v,1)}, au-dessus de ${x} : l’élan acheteur s’essouffle souvent à ce niveau`,`RSI à ${fmtNum(v,1)} (seuil ${x}) : zone de surachat`],seed);
    case 'price_vs_sma50':return v>=0?`le cours évolue ${n} % au-dessus de sa MM50, la tendance courte est haussière`:`le cours est ${n} % sous sa MM50, un écart que la stratégie juge excessif`;
    case 'price_vs_sma200':return v>=0?`le cours reste ${n} % au-dessus de la MM200 : la tendance de fond est intacte`:`le cours est passé ${n} % sous la MM200`;
    case 'sma50_vs_sma200':return v>=0?`la MM50 est ${n} % au-dessus de la MM200 (configuration haussière)`:`la MM50 est ${n} % sous la MM200 (configuration baissière)`;
    case 'change_1d':return v>=0?`l’actif gagne ${n} % sur la séance`:`l’actif perd ${n} % sur la séance`;
    case 'change_5d':return v>=0?`l’actif progresse de ${n} % sur cinq séances`:`l’actif recule de ${n} % sur cinq séances`;
  }
}
const sentence=(parts:string[])=>{const s=parts.join(' ; ');return s.charAt(0).toLocaleUpperCase('fr')+s.slice(1)};
const reasons=(conds:Condition[],s:Series,i:number,seed:number)=>conds.map((c,k)=>why(c,indicatorAt(s,i,c.indicator)??0,seed+k));

type Ev={t:number,ticker:string,i:number,s:Series,c:Candle};

/** Série de bougies de 5 minutes closes d’un actif, avec ses références journalières (variations 1 et 5 jours). */
function seriesFor(ticker:string,from:number,now:number){
  const m=instrument(ticker).market,list=bars(ticker,from,now,BAR);
  const refs=new Map<number,[number,number]>();
  const ref=(t:number)=>{
    const sd=sessionDay(m,t);
    let r=refs.get(sd);
    if(!r){let d=prevTrading(m,sd);const r1=closeOf(ticker,d);for(let k=0;k<4;k++)d=prevTrading(m,d);r=[r1,closeOf(ticker,d)];refs.set(sd,r)}
    return r;
  };
  return {list,s:seriesOf(list.map(b=>b.c),list.map(b=>ref(b.t)[0]),list.map(b=>ref(b.t)[1]))};
}

/** Valeurs actuelles des conditions d’entrée et de sortie, actif par actif (dernière bougie close). */
export function snapshot(agent:AgentState,now:number){
  const st=agent.strategy;
  if(!st)return [];
  return st.assets.map(ticker=>{
    const {list,s}=seriesFor(ticker,now-7*DAY,now),i=list.length-1;
    const read=(c:Condition)=>{const v=i>=0?indicatorAt(s,i,c.indicator):null;return {c,v,met:v!==null&&(c.op==='<'?v<c.value:v>c.value)}};
    return {ticker,at:i>=0?list[i].t+BAR*MIN:0,entry:st.entry.map(read),exit:st.exit.map(read)};
  });
}

/** Analyse les bougies closes jusqu’à `now` ; renvoie les nouveaux états (inchangés si rien à faire). */
export function runAgent(agent:AgentState,pf:PortfolioState,now:number):{agent:AgentState,pf:PortfolioState,events:AgentEvent[]}{
  const st=agent.strategy;
  if(agent.status!=='actif'||!st)return {agent,pf,events:[]};
  const from=Math.max(agent.lastBar,now-MAX_CATCHUP);
  if(now-from<BAR*MIN)return {agent,pf,events:[]};
  const evs:Ev[]=[];
  for(const ticker of st.assets){
    const {list,s}=seriesFor(ticker,from-7*DAY,now);
    list.forEach((c,i)=>{const t=c.t+BAR*MIN;if(t>from&&t<=now)evs.push({t,ticker,i,s,c})});
  }
  evs.sort((a,b)=>a.t-b.t);
  let state=pf;
  const events:AgentEvent[]=[];
  const label=(t:string)=>instrument(t).label;
  for(const ev of evs){
    const inst=instrument(ev.ticker),pos=state.positions.find(p=>p.ticker===ev.ticker&&p.source==='agent');
    const seed=Math.floor(ev.t/MIN);
    let order:{side:'achat'|'vente',qty:number,price:number,reason:(pnl:number)=>string}|null=null;
    if(pos){
      const stop=st.stopLoss?pos.avg*(1-st.stopLoss/100):0,take=st.takeProfit?pos.avg*(1+st.takeProfit/100):Infinity;
      const result=(pnl:number)=>`Résultat de la position : ${fmtSignedEur(pnl)} (${fmtPct(pnl/pos.costEur*100,1)}).`;
      if(stop&&ev.c.l<=stop){
        const price=Math.min(stop,ev.c.o);
        order={side:'vente',qty:pos.qty,price,reason:pnl=>`Stop-loss touché : ${label(ev.ticker)} est descendu à ${fmtMoney(price,inst.currency)}, ${fmtNum(st.stopLoss,1)} % sous le prix d’entrée (${fmtMoney(pos.avg,inst.currency)}). La règle coupe la perte avant qu’elle ne s’aggrave. ${result(pnl)}`};
      }else if(ev.c.h>=take){
        const price=Math.max(take,ev.c.o);
        order={side:'vente',qty:pos.qty,price,reason:pnl=>`Objectif atteint : +${fmtNum(st.takeProfit,1)} % depuis l’entrée à ${fmtMoney(pos.avg,inst.currency)}. Le gain est sécurisé plutôt que de risquer un retournement. ${result(pnl)}`};
      }else if(allMet(ev.s,ev.i,st.exit)){
        order={side:'vente',qty:pos.qty,price:ev.c.c,reason:pnl=>`${sentence(reasons(st.exit,ev.s,ev.i,seed))}. Les conditions de sortie sont réunies, la position est clôturée. ${result(pnl)}`};
      }
    }else if(allMet(ev.s,ev.i,st.entry)){
      const value=valueAt(state,ev.t),budget=Math.min(state.cash,value*st.positionSize/100);
      const qty=roundQty(ev.ticker,budget*(1-FEE)/toEur(ev.c.c,inst.currency,ev.t));
      if(qty>0){
        const amount=toEur(ev.c.c*qty,inst.currency,ev.t);
        const guards=[st.stopLoss?`stop-loss à ${fmtMoney(ev.c.c*(1-st.stopLoss/100),inst.currency)}`:'',st.takeProfit?`objectif à ${fmtMoney(ev.c.c*(1+st.takeProfit/100),inst.currency)}`:''].filter(Boolean);
        order={side:'achat',qty,price:ev.c.c,reason:()=>`${sentence(reasons(st.entry,ev.s,ev.i,seed))}. Position de ${fmtNum(amount/value*100,1)} % du capital (${fmtQty(qty)} × ${fmtMoney(ev.c.c,inst.currency)})${guards.length?`, ${guards.join(' et ')}`:''}.`};
      }
    }
    if(!order)continue;
    const r=apply(state,{ticker:ev.ticker,side:order.side,qty:order.qty,at:ev.t,source:'agent',price:order.price});
    if('error' in r)continue;
    state=r.state;
    const pnl=r.trade.pnlEur??0;
    const text=order.reason(pnl);
    state={...state,trades:state.trades.map(t=>t.id===r.trade.id?{...t,reason:text}:t)};
    events.push({id:r.trade.id,at:ev.t,ticker:ev.ticker,side:order.side,qty:r.trade.qty,price:order.price,currency:inst.currency,reason:text,pnlEur:r.trade.pnlEur});
  }
  return {agent:{...agent,lastBar:now,log:[...agent.log,...events].slice(-300)},pf:state,events};
}

/** Indicateurs de l’agent depuis son lancement. */
export function agentStats(agent:AgentState,pf:PortfolioState,prices:Record<string,{price:number}>,now:number){
  const sells=agent.log.filter(e=>e.side==='vente'&&e.at>=agent.startedAt);
  const realized=sells.reduce((n,e)=>n+(e.pnlEur??0),0);
  const unrealized=pf.positions.filter(p=>p.source==='agent').reduce((n,p)=>n+toEur((prices[p.ticker]?.price??priceAt(p.ticker,now))*p.qty,instrument(p.ticker).currency,now)-p.costEur,0);
  const pnl=realized+unrealized;
  return {trades:agent.log.filter(e=>e.at>=agent.startedAt).length,closed:sells.length,winRate:sells.length?sells.filter(e=>(e.pnlEur??0)>0).length/sells.length*100:null,
    pnl,pnlPct:agent.startValue?pnl/agent.startValue*100:0};
}
