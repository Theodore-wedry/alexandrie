import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshAgent, runAgent} from './agent-engine.ts';
import {rsi, sma} from './indicators.ts';
import {apply, fresh, valuation, valueAt} from './ledger.ts';
import {historyOf, priceAt, quoteAt, statusOf} from './mock/sim.ts';
import {NEWS_POOL} from './mock/news-data.ts';
import {newsAt} from './news.ts';
import {LIBRARY, backtest, localRules, parseRules, sanitizeRules} from './strategies.ts';

const NOW=Date.UTC(2026,9,20,13,0);

test('QuantX : cours déterministes, cohérents avec la séance', ()=>{
  assert.equal(priceAt('NVDA',NOW),priceAt('NVDA',NOW),'même instant, même cours');
  const q=quoteAt('MC.PA',NOW);
  assert.ok(q.low<=q.price&&q.price<=q.high);
  assert.ok(Math.abs(q.changePct)<15);
  // Samedi : la Bourse de Paris est fermée et le cours ne bouge pas.
  const sat=Date.UTC(2026,9,24,12);
  assert.equal(priceAt('MC.PA',sat),priceAt('MC.PA',sat+3_600_000));
  assert.equal(statusOf('paris',sat).phase,'fermé');
  assert.equal(statusOf('crypto',sat).phase,'ouvert');
  const h=historyOf('BTC','1A',NOW);
  assert.equal(h.candles.length-h.lookback,365);
});

test('QuantX : indicateurs RSI et moyenne mobile', ()=>{
  assert.deepEqual(sma([1,2,3,4],2),[null,1.5,2.5,3.5]);
  const up=rsi(Array.from({length:30},(_,i)=>i));
  assert.equal(up.at(-1),100);
  const mixed=rsi(Array.from({length:40},(_,i)=>100+Math.sin(i)*5)).at(-1)!;
  assert.ok(mixed>0&&mixed<100);
});

test('QuantX : ordres fictifs, frais, liquidités et gains', ()=>{
  let s=fresh(NOW-3_600_000);
  const buy=apply(s,{ticker:'MC.PA',side:'achat',qty:5,at:NOW-1_800_000,source:'manuel'});
  assert.ok(!('error' in buy));
  s=buy.state;
  assert.ok(s.cash<10_000);
  assert.equal(s.positions[0].qty,5);
  assert.ok('error' in apply(s,{ticker:'MC.PA',side:'vente',qty:6,at:NOW,source:'manuel'}),'pas de vente à découvert');
  assert.ok('error' in apply(s,{ticker:'BTC',side:'achat',qty:1,at:NOW,source:'manuel'}),'liquidités insuffisantes');
  const sell=apply(s,{ticker:'MC.PA',side:'vente',qty:5,at:NOW,source:'manuel'});
  assert.ok(!('error' in sell));
  assert.equal(sell.state.positions.length,0);
  assert.ok(Math.abs(sell.state.cash-(10_000+sell.trade.pnlEur!))<1e-6,'liquidités = capital + résultat réalisé');
  assert.ok(Math.abs(valueAt(sell.state,NOW)-valuation(sell.state,NOW).value)<1e-6);
});

test('QuantX : règles de l’IA validées, traducteur local de secours', ()=>{
  const r=parseRules('```json\n{"name":"Test","assets":["nvda","MC","XXX"],"entry":[{"indicator":"rsi","op":"<","value":250}],"exit":[],"stopLoss":-3,"positionSize":90,"risk":"fou"}\n```');
  assert.ok(r);
  assert.deepEqual(r.assets,['NVDA','MC.PA']);
  assert.equal(r.entry[0].value,99);
  assert.equal(r.stopLoss,0);assert.equal(r.positionSize,50);assert.equal(r.risk,'modéré');
  assert.equal(sanitizeRules({assets:['AAPL'],entry:[]}),null,'sans condition d’entrée : refusé');
  const l=localRules('Achète Nvidia et Apple quand le RSI passe sous 28, revends au-dessus de 72, stop-loss 4 %, 12 % du capital');
  assert.deepEqual(l.assets,['AAPL','NVDA']);
  assert.deepEqual(l.entry[0],{indicator:'rsi',op:'<',value:28});
  assert.deepEqual(l.exit[0],{indicator:'rsi',op:'>',value:72});
  assert.equal(l.stopLoss,4);assert.equal(l.positionSize,12);
});

test('QuantX : backtest sur 6 mois et agent sans double exécution', ()=>{
  for(const s of LIBRARY){
    const b=backtest(s,NOW);
    assert.ok(b.curve.length>100&&Number.isFinite(b.returnPct)&&b.maxDrawdown>=0);
  }
  const start=NOW-26*3_600_000;
  const a={...freshAgent(),status:'actif' as const,strategy:LIBRARY[0],startedAt:start,startValue:10_000,lastBar:start};
  const r=runAgent(a,fresh(start),NOW);
  assert.equal(r.agent.lastBar,NOW);
  assert.ok(r.events.every(e=>e.reason.length>20));
  assert.equal(runAgent(r.agent,r.pf,NOW).events.length,0,'une bougie n’est jamais traitée deux fois');
  assert.equal(runAgent({...a,status:'pause'},fresh(start),NOW).events.length,0);
});

test('QuantX : fil d’actualités reproductible', ()=>{
  assert.notEqual(NEWS_POOL.length%7,0,'ordre de parcours mélangé');
  const a=newsAt(NOW,10),b=newsAt(NOW,10);
  assert.deepEqual(a.map(n=>n.id),b.map(n=>n.id));
  assert.ok(a.every((n,i)=>i===0||n.at<=a[i-1].at));
  assert.ok(newsAt(NOW,50,'NVDA').every(n=>n.tickers.includes('NVDA')));
});
