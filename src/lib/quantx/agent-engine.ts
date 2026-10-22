import {allMet, indicatorAt, met, seriesOf, type Series} from './indicators.ts';
import {boostFactor, boosted} from './boost.ts';
import {FEE, apply, roundQty, unitPrice, valueAt} from './ledger.ts';
import {DAY, MIN, bars, closeOf, instrument, prevTrading, priceAt, sessionDay, toEur} from './mock/sim.ts';
import {INDICATORS, describeCondition} from './strategies.ts';
import {fmtEur, fmtMoney, fmtNum, fmtPct, fmtQty, fmtSignedEur} from './format.ts';
import type {AgentEvent, AgentState, Candle, Condition, PortfolioState, Reading, Strategy, StrategyRules, Trigger} from './types.ts';

/**
 * Moteur de décision de QuantX, en fonctions pures et déterministes : le même code sert au backtest et à l’agent démo.
 * Il lit des bougies d’une heure closes, applique les règles des stratégies et passe les ordres fictifs dans le portefeuille.
 * Les raisons sont rédigées par des modèles de phrases à partir des valeurs calculées (aucun appel à l’IA).
 *
 * Rattrapage : l’agent ne tourne pas en tâche de fond ; à chaque ouverture de QuantX, `runAgent` rejoue les bougies closes
 * depuis `lastBar` (30 jours au plus). Pour passer à une tâche serveur (cron), il suffit d’appeler `runAgent` côté serveur
 * avec les mêmes états : l’interface ne lit que le portefeuille et le journal.
 */
export const BAR=60;
/** Au-delà, les bougies manquées (QuantX fermé) ne sont pas rejouées. */
export const MAX_CATCHUP=30*DAY;
/** Historique lu avant la première bougie analysée : de quoi calculer la MM200 sur des bougies d’une heure. */
const LOOKBACK=45*DAY;

export const freshAgent=():AgentState=>({v:2,status:'pause',startedAt:0,startValue:0,lastBar:0,log:[]});

/* ───────── Raisons (modèles de phrases) ───────── */

const fmtInd=(c:Condition,v:number)=>c.indicator==='rsi'?fmtNum(v,1):fmtPct(v,1);
const fmtThreshold=(c:Condition)=>c.indicator==='rsi'?fmtNum(c.value,0):`${fmtNum(c.value,1)} %`;
function why(c:Condition,v:number,prev:number|null){
  const name=INDICATORS[c.indicator].label;
  switch(c.op){
    case '<':return `${name} = ${fmtInd(c,v)}, sous le seuil de ${fmtThreshold(c)}`;
    case '>':return `${name} = ${fmtInd(c,v)}, au-dessus du seuil de ${fmtThreshold(c)}`;
    case 'crosses_below':return `${name} passe de ${prev===null?'n.d.':fmtInd(c,prev)} à ${fmtInd(c,v)}, sous le seuil de ${fmtThreshold(c)}`;
    case 'crosses_above':return `${name} passe de ${prev===null?'n.d.':fmtInd(c,prev)} à ${fmtInd(c,v)}, au-dessus du seuil de ${fmtThreshold(c)}`;
  }
}
const readingsOf=(conds:Condition[],s:Series,i:number):Reading[]=>conds.map(c=>({indicator:c.indicator,op:c.op,threshold:c.value,value:indicatorAt(s,i,c.indicator),prev:i>0?indicatorAt(s,i-1,c.indicator):null}));
const because=(r:Reading[])=>{const t=r.map(x=>why({indicator:x.indicator,op:x.op,value:x.threshold},x.value??0,x.prev)).join(' ; ');return t.charAt(0).toLocaleUpperCase('fr')+t.slice(1)};
/** Règles lisibles, gardées avec chaque décision (la stratégie peut être modifiée ensuite). */
export function describeRules(r:StrategyRules){
  return [`entrée : ${r.entry.map(describeCondition).join(' et ')||'aucune'}`,`sortie : ${r.exit.map(describeCondition).join(' et ')||'stop-loss ou take-profit seulement'}`,
    `stop-loss ${r.stopLoss?`${fmtNum(r.stopLoss,1)} %`:'aucun'}`,`take-profit ${r.takeProfit?`${fmtNum(r.takeProfit,1)} %`:'aucun'}`,`taille ${fmtNum(r.positionSize,1)} % du capital`].join(' ; ');
}

/* ───────── Séries de bougies ───────── */

/** Bougies d’une heure closes d’un actif, avec ses références journalières (variations 1 et 5 jours). */
function seriesFor(ticker:string,from:number,to:number){
  const m=instrument(ticker).market,list=bars(ticker,from,to,BAR);
  const refs=new Map<number,[number,number]>();
  const ref=(t:number)=>{
    const sd=sessionDay(m,t);
    let r=refs.get(sd);
    if(!r){let d=prevTrading(m,sd);const r1=closeOf(ticker,d);for(let k=0;k<4;k++)d=prevTrading(m,d);r=[r1,closeOf(ticker,d)];refs.set(sd,r)}
    return r;
  };
  return {list,s:seriesOf(list.map(b=>b.c),list.map(b=>ref(b.t)[0]),list.map(b=>ref(b.t)[1]))};
}
/** Instant de clôture d’une bougie. */
const closeAt=(c:Candle)=>c.t+BAR*MIN;

/* ───────── Simulation ───────── */

/** Ordre stable des stratégies : à données égales, mêmes décisions. */
const ordered=(list:Strategy[])=>[...list].sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));

/**
 * Rejoue les bougies d’une heure closes dans (from, to]. `strategies` : toutes les stratégies connues ;
 * seules les actives ouvrent des positions, mais chaque position reste gérée par la stratégie qui l’a ouverte.
 */
export function simulate(strategies:Strategy[],pf:PortfolioState,from:number,to:number):{pf:PortfolioState,events:AgentEvent[]}{
  const list=ordered(strategies),owners=new Map(list.map(s=>[s.id,s]));
  const held=pf.positions.filter(p=>p.source==='agent').map(p=>p.ticker);
  const tickers=[...new Set([...list.filter(s=>s.active).flatMap(s=>s.assets),...held])];
  type Ev={t:number,ticker:string,i:number,s:Series,c:Candle};
  const evs:Ev[]=[];
  for(const ticker of tickers){
    const {list:candles,s}=seriesFor(ticker,from-LOOKBACK,to);
    candles.forEach((c,i)=>{const t=closeAt(c);if(t>from&&t<=to)evs.push({t,ticker,i,s,c})});
  }
  evs.sort((a,b)=>a.t-b.t||a.ticker.localeCompare(b.ticker));
  let state=pf;
  const events:AgentEvent[]=[];
  const name=(t:string)=>instrument(t).label;
  const record=(ev:Ev,st:Strategy,e:Omit<AgentEvent,'id'|'at'|'ticker'|'currency'|'strategyId'|'strategyName'|'rules'>,id=`${ev.t.toString(36)}-${ev.ticker}-${st.id}-${e.side}`)=>
    events.push({id,at:ev.t,ticker:ev.ticker,currency:instrument(ev.ticker).currency,strategyId:st.id,strategyName:st.name,rules:describeRules(st),...e});

  for(const ev of evs){
    const inst=instrument(ev.ticker),pos=state.positions.find(p=>p.ticker===ev.ticker&&p.source==='agent');
    let sold=false;
    if(pos){
      // Position ouverte avant le rattachement aux stratégies : la première stratégie qui suit l’actif la reprend.
      const st=(pos.strategy&&owners.get(pos.strategy))||list.find(s=>s.assets.includes(ev.ticker));
      if(st){
        const stop=st.stopLoss?pos.avg*(1-st.stopLoss/100):0,take=st.takeProfit?pos.avg*(1+st.takeProfit/100):Infinity;
        const levels={entry:pos.avg,...(stop?{stop}:{}),...(take<Infinity?{take}:{})};
        let exit:{trigger:Trigger,price:number,text:(pnl:string)=>string,readings:Reading[]}|null=null;
        // En données fictives, une position d’Herzig ne sort jamais sur stop-loss.
        if(stop&&ev.c.l<=stop&&!boosted(state,pos.source)){
          const price=Math.min(stop,ev.c.o);
          exit={trigger:'stop-loss',price,readings:[],text:pnl=>`Stop-loss : ${name(ev.ticker)} touche ${fmtMoney(price,inst.currency)}, ${fmtNum(st.stopLoss,1)} % sous le prix d’entrée (${fmtMoney(pos.avg,inst.currency)}) → vente. Résultat : ${pnl}.`};
        }else if(ev.c.h>=take){
          const price=Math.max(take,ev.c.o);
          exit={trigger:'take-profit',price,readings:[],text:pnl=>`Take-profit : ${name(ev.ticker)} atteint ${fmtMoney(price,inst.currency)}, +${fmtNum(st.takeProfit,1)} % au-dessus du prix d’entrée (${fmtMoney(pos.avg,inst.currency)}) → vente. Résultat : ${pnl}.`};
        }else if(allMet(ev.s,ev.i,st.exit)){
          const readings=readingsOf(st.exit,ev.s,ev.i);
          exit={trigger:'sortie',price:ev.c.c,readings,text:pnl=>`${because(readings)} → signal de sortie, position clôturée à ${fmtMoney(ev.c.c,inst.currency)}. Résultat : ${pnl}.`};
        }
        if(exit){
          const r=apply(state,{ticker:ev.ticker,side:'vente',qty:pos.qty,at:ev.t,source:'agent',price:exit.price,strategy:st.id});
          if(!('error' in r)){
            const pnl=r.trade.pnlEur??0,text=exit.text(`${fmtSignedEur(pnl)} (${fmtPct(pnl/pos.costEur*100,1)}), frais inclus`);
            state={...r.state,trades:r.state.trades.map(t=>t.id===r.trade.id?{...t,reason:text}:t)};
            record(ev,st,{side:'vente',qty:r.trade.qty,price:exit.price,reason:text,pnlEur:pnl,trigger:exit.trigger,readings:exit.readings,levels},r.trade.id);
            sold=true;
          }
        }
      }
    }
    // Pas de rachat dans la bougie de la vente.
    if(sold)continue;
    // Entrées : un actif n’est détenu que par une stratégie à la fois ; un signal bloqué est noté une fois, quand il apparaît.
    const holder=state.positions.find(p=>p.ticker===ev.ticker&&p.source==='agent');
    for(const st of list){
      if(!st.active||!st.assets.includes(ev.ticker)||!allMet(ev.s,ev.i,st.entry))continue;
      const fresh=ev.i===0||!allMet(ev.s,ev.i-1,st.entry),readings=readingsOf(st.entry,ev.s,ev.i);
      if(holder){
        if(fresh&&holder.strategy!==st.id){
          const by=holder.strategy&&owners.get(holder.strategy);
          record(ev,st,{side:'attente',qty:0,price:ev.c.c,reason:`${because(readings)} → signal d’entrée, mais ${name(ev.ticker)} est déjà en portefeuille${by?` (stratégie « ${by.name} »)`:''} : aucun ordre.`,trigger:'signal ignoré',readings});
        }
        continue;
      }
      const value=valueAt(state,ev.t),budget=Math.min(state.cash,value*st.positionSize/100);
      const qty=roundQty(ev.ticker,budget*(1-FEE)/toEur(ev.c.c,inst.currency,ev.t));
      if(qty<=0){
        if(fresh)record(ev,st,{side:'attente',qty:0,price:ev.c.c,reason:`${because(readings)} → signal d’entrée, mais les liquidités (${fmtEur(state.cash)}) ne permettent pas d’acheter ${inst.kind==='crypto'?'la quantité minimale':'une action'} : aucun ordre.`,trigger:'signal ignoré',readings});
        break;
      }
      const amount=toEur(ev.c.c*qty,inst.currency,ev.t);
      const stop=st.stopLoss?ev.c.c*(1-st.stopLoss/100):undefined,take=st.takeProfit?ev.c.c*(1+st.takeProfit/100):undefined;
      const guards=[stop?`stop-loss à ${fmtMoney(stop,inst.currency)}`:'',take?`take-profit à ${fmtMoney(take,inst.currency)}`:''].filter(Boolean);
      const text=`${because(readings)} → signal d’entrée. Taille : ${fmtNum(st.positionSize,1)} % du capital, soit ${fmtEur(amount)} (${fmtQty(qty)} × ${fmtMoney(ev.c.c,inst.currency)})${guards.length?` ; ${guards.join(', ')}`:''}.`;
      const r=apply(state,{ticker:ev.ticker,side:'achat',qty,at:ev.t,source:'agent',price:ev.c.c,strategy:st.id,reason:text});
      if('error' in r)break;
      state=r.state;
      record(ev,st,{side:'achat',qty:r.trade.qty,price:ev.c.c,reason:text,trigger:'entrée',readings,levels:{entry:ev.c.c,...(stop?{stop}:{}),...(take?{take}:{})}},r.trade.id);
      break;
    }
  }
  return {pf:state,events};
}

/* ───────── Agent démo (rattrapage à l’ouverture) ───────── */

/** Une bougie close depuis `from` sur l’un des actifs ? (test rapide, sans historique) */
function closedSince(tickers:string[],from:number,to:number){return tickers.some(t=>bars(t,from,to,BAR).length>0)}

/** Rejoue les bougies closes depuis la dernière analyse ; renvoie les nouveaux états (inchangés si rien n’a clôturé). */
export function runAgent(agent:AgentState,pf:PortfolioState,strategies:Strategy[],now:number):{agent:AgentState,pf:PortfolioState,events:AgentEvent[]}{
  if(agent.status!=='actif')return {agent,pf,events:[]};
  const from=Math.max(agent.lastBar,now-MAX_CATCHUP);
  const tickers=[...new Set([...strategies.filter(s=>s.active).flatMap(s=>s.assets),...pf.positions.filter(p=>p.source==='agent').map(p=>p.ticker)])];
  if(!tickers.length||!closedSince(tickers,from,now))return {agent,pf,events:[]};
  const r=simulate(strategies,pf,from,now);
  return {agent:{...agent,lastBar:now,log:[...agent.log,...r.events].slice(-300)},pf:r.pf,events:r.events};
}

/** Valeurs actuelles des conditions des stratégies actives, actif par actif (dernière bougie d’une heure close). */
export function snapshot(strategies:Strategy[],now:number){
  const cache=new Map<string,ReturnType<typeof seriesFor>>();
  return ordered(strategies).filter(s=>s.active).flatMap(st=>st.assets.map(ticker=>{
    let sr=cache.get(ticker);
    if(!sr){sr=seriesFor(ticker,now-LOOKBACK,now);cache.set(ticker,sr)}
    const {list,s}=sr,i=list.length-1;
    const read=(c:Condition)=>({c,v:i>=0?indicatorAt(s,i,c.indicator):null,met:i>=0&&met(s,i,c)});
    return {strategy:st,ticker,at:i>=0?closeAt(list[i]):0,entry:st.entry.map(read),exit:st.exit.map(read)};
  }));
}

/** Indicateurs de l’agent depuis son premier démarrage. */
export function agentStats(agent:AgentState,pf:PortfolioState,prices:Record<string,{price:number}>,now:number){
  const orders=agent.log.filter(e=>e.side!=='attente'),sells=orders.filter(e=>e.side==='vente');
  const realized=sells.reduce((n,e)=>n+(e.pnlEur??0),0);
  const factor=boostFactor(pf);
  const unrealized=pf.positions.filter(p=>p.source==='agent').reduce((n,p)=>n+toEur(unitPrice(pf,p,now,factor,prices[p.ticker]?.price)*p.qty,instrument(p.ticker).currency,now)-p.costEur,0);
  const pnl=realized+unrealized;
  return {trades:orders.length,closed:sells.length,winRate:sells.length?sells.filter(e=>(e.pnlEur??0)>0).length/sells.length*100:null,
    pnl,pnlPct:agent.startValue?pnl/agent.startValue*100:0};
}
