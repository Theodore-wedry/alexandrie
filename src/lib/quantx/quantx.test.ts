import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAX_CATCHUP, freshAgent, runAgent} from './agent-engine.ts';
import {SPAN, backtest} from './backtest.ts';
import {allMet, rsi, seriesOf, sma} from './indicators.ts';
import {isEarlyClose, isHoliday} from './calendar.ts';
import {FEE, apply, fresh, valuation, valueAt} from './ledger.ts';
import {DAY, historyOf, isTrading, priceAt, quoteAt, statusOf} from './mock/sim.ts';
import {NEWS_POOL} from './mock/news-data.ts';
import {newsAt} from './news.ts';
import {LIBRARY, blankRules, parseRules, sanitizeRules} from './strategies.ts';
import type {Strategy} from './types.ts';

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

test('QuantX : calendrier réel d’Euronext Paris et du NYSE', ()=>{
  const d=(y:number,m:number,day:number)=>Date.UTC(y,m-1,day)/DAY;
  // 2026 : Pâques le 5 avril.
  assert.ok(isHoliday('paris',d(2026,4,3))&&isHoliday('paris',d(2026,4,6)),'Vendredi saint et lundi de Pâques à Paris');
  assert.ok(isHoliday('us',d(2026,4,3))&&!isHoliday('us',d(2026,4,6)),'Vendredi saint seulement à New York');
  assert.ok(isHoliday('us',d(2026,11,26))&&isEarlyClose('us',d(2026,11,27)),'Thanksgiving, puis séance écourtée');
  assert.ok(isHoliday('us',d(2026,7,3))&&!isEarlyClose('us',d(2026,7,2)),'4 juillet un samedi : férié le vendredi 3');
  assert.ok(isHoliday('paris',d(2026,5,1))&&!isHoliday('us',d(2026,5,1)),'1er mai');
  assert.ok(isEarlyClose('paris',d(2026,12,24))&&isEarlyClose('paris',d(2026,12,31)));
  assert.ok(!isTrading('paris',d(2026,12,25))&&isTrading('crypto',d(2026,12,25)),'les cryptos ne ferment jamais');
  // Jour férié : marché fermé toute la journée, cours figé.
  const friday=Date.UTC(2026,3,3,12);
  assert.equal(statusOf('paris',friday).phase,'fermé');
  assert.equal(priceAt('MC.PA',friday),priceAt('MC.PA',friday+3*3_600_000));
  // Séance écourtée : le NYSE ferme à 13 h (18 h UTC le 27 novembre 2026).
  assert.equal(statusOf('us',Date.UTC(2026,10,27,17,30)).phase,'ouvert');
  assert.equal(statusOf('us',Date.UTC(2026,10,27,18,30)).phase,'après-bourse');
  assert.equal(statusOf('paris',Date.UTC(2026,11,24,13,30)).phase,'fermé','Euronext ferme à 14 h 05 le 24 décembre');
});

test('QuantX : indicateurs RSI et moyenne mobile', ()=>{
  assert.deepEqual(sma([1,2,3,4],2),[null,1.5,2.5,3.5]);
  const up=rsi(Array.from({length:30},(_,i)=>i));
  assert.equal(up.at(-1),100);
  const mixed=rsi(Array.from({length:40},(_,i)=>100+Math.sin(i)*5)).at(-1)!;
  assert.ok(mixed>0&&mixed<100);
  // RSI de Wilder : 14 hausses de 1 puis une baisse de 1 → gain moyen 13/14, perte moyenne 1/14, RSI = 100 − 100 / (1 + 13) ≈ 92,86.
  const w=rsi([...Array.from({length:15},(_,i)=>i),13]).at(-1)!;
  assert.ok(Math.abs(w-(100-100/14))<1e-9);
  // Croisements : vrai seulement au point où le seuil est franchi.
  const s=seriesOf([50,40,30,20,25,35,45]),c=(op:'crosses_below'|'crosses_above'|'<',value:number)=>s.close.map((_,i)=>allMet({...s,rsi:s.close},i,[{indicator:'rsi',op,value}]));
  assert.deepEqual(c('crosses_below',32),[false,false,true,false,false,false,false]);
  assert.deepEqual(c('crosses_above',32),[false,false,false,false,false,true,false]);
  assert.deepEqual(c('<',32),[false,false,true,true,true,false,false]);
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

test('QuantX : règles de l’IA validées par le schéma', ()=>{
  const r=parseRules('```json\n{"name":"Test","assets":["nvda","MC","XXX"],"entry":[{"indicator":"rsi","op":"<","value":250}],"exit":[],"stopLoss":-3,"positionSize":90,"risk":"fou"}\n```');
  assert.ok(r);
  assert.deepEqual(r.assets,['NVDA','MC.PA']);
  assert.equal(r.entry[0].value,99);
  assert.equal(r.stopLoss,0);assert.equal(r.positionSize,50);assert.equal(r.risk,'modéré');
  assert.equal(sanitizeRules({assets:['AAPL'],entry:[]}),null,'sans condition d’entrée : refusé');
  const x=parseRules('{"assets":["BTC"],"entry":[{"indicator":"rsi","op":"crosses_below","value":30},{"indicator":"rsi","op":"=","value":5}],"exit":[{"indicator":"rsi","op":"crosses_above","value":70}],"takeProfit":8,"stopLoss":4}');
  assert.deepEqual(x?.entry,[{indicator:'rsi',op:'crosses_below',value:30}],'opérateur inconnu écarté');
  assert.equal(x?.exit[0].op,'crosses_above');
  assert.equal(parseRules('{"assets":[],"entry":[],"notes":"pas une stratégie"}'),null,'hors schéma : saisie manuelle proposée');
  assert.equal(parseRules('pas de JSON'),null);
  assert.deepEqual(blankRules('NVDA').assets,['NVDA']);assert.equal(blankRules('CAC40').assets.length,0,'un indice ne se trade pas');
});

test('QuantX : backtest sur 6 mois par le moteur de l’agent', ()=>{
  for(const s of LIBRARY){
    const b=backtest(s,NOW);
    assert.ok(b.curve.length>150&&Number.isFinite(b.returnPct)&&b.maxDrawdown>=0);
    assert.deepEqual(backtest(s,NOW),b,'même stratégie, même instant : même résultat');
  }
  // Buy & hold d’un seul actif : capital investi au départ (frais déduits), conservé jusqu’au bout.
  const one={...blankRules('MC.PA'),entry:[{indicator:'rsi' as const,op:'<' as const,value:1}]};
  const bh=backtest(one,NOW),start=NOW-SPAN;
  assert.equal(bh.trades,0);assert.equal(bh.returnPct,0,'aucun signal : le capital reste en liquidités');
  assert.ok(Math.abs(bh.benchmarkPct-((1-FEE)*priceAt('MC.PA',NOW)/priceAt('MC.PA',start)-1)*100)<1e-9);
});

test('QuantX : agent démo, rattrapage déterministe et sans double exécution', ()=>{
  const H=3_600_000,start=NOW-5*24*H;
  const st:Strategy={...LIBRARY[0],id:'s1',source:'locale',created:1,active:true};
  const a={...freshAgent(),status:'actif' as const,startedAt:start,startValue:10_000,lastBar:start};
  const r=runAgent(a,fresh(start),[st],NOW);
  assert.equal(r.agent.lastBar,NOW);
  assert.ok(r.events.some(e=>e.side==='achat'),'la stratégie a donné au moins un signal');
  for(const e of r.events){
    assert.equal(e.strategyId,'s1');
    assert.ok(e.reason.length>30&&e.rules.includes('entrée'));
    if(e.trigger==='entrée')assert.equal(e.readings.length,st.entry.length,'valeurs exactes gardées pour les questions');
  }
  assert.deepEqual(runAgent(a,fresh(start),[st],NOW),r,'rattrapage lancé deux fois : même résultat');
  assert.equal(runAgent(r.agent,r.pf,[st],NOW).events.length,0,'une bougie n’est jamais traitée deux fois');
  // Ouvrir QuantX plusieurs fois revient au même que l’ouvrir une seule fois.
  const mid=runAgent(a,fresh(start),[st],start+50*H),end=runAgent(mid.agent,mid.pf,[st],NOW);
  assert.deepEqual(end.pf.trades,r.pf.trades);
  assert.deepEqual(end.agent.log.map(e=>e.id),r.agent.log.map(e=>e.id));
  assert.equal(runAgent({...a,status:'pause'},fresh(start),[st],NOW).events.length,0,'agent arrêté : rien ne se passe');
  assert.equal(runAgent(a,fresh(start),[{...st,active:false}],NOW).events.length,0,'stratégie en pause : aucune entrée');
  // Rattrapage plafonné à 30 jours.
  const old=runAgent({...a,lastBar:NOW-60*24*H},fresh(NOW-61*24*H),[st],NOW);
  assert.ok(old.events.every(e=>e.at>NOW-MAX_CATCHUP));
  // Pas de vente à découvert ni de liquidités négatives.
  assert.ok(r.pf.cash>=-1e-6&&r.pf.positions.every(p=>p.qty>0&&p.strategy==='s1'));
});

test('QuantX : fil d’actualités reproductible', ()=>{
  assert.notEqual(NEWS_POOL.length%7,0,'ordre de parcours mélangé');
  const a=newsAt(NOW,10),b=newsAt(NOW,10);
  assert.deepEqual(a.map(n=>n.id),b.map(n=>n.id));
  assert.ok(a.every((n,i)=>i===0||n.at<=a[i-1].at));
  assert.ok(newsAt(NOW,50,'NVDA').every(n=>n.tickers.includes('NVDA')));
  // Le titre va dans le sens du cours simulé de son premier actif, à l’instant de la publication.
  for(const n of newsAt(NOW,200)){
    const t=NEWS_POOL.find(p=>p.title===n.title)!,chg=n.moves[n.tickers[0]];
    assert.ok(t.dir===0||Math.sign(chg)===t.dir&&Math.abs(chg)>.15,`${n.title} : ${chg}`);
    assert.equal(chg,quoteAt(n.tickers[0],n.at).changePct);
  }
  const all=newsAt(NOW,200);
  assert.ok(all.every((n,i)=>!all.slice(i+1,i+7).some(m=>m.title===n.title)),'une dépêche ne revient pas parmi les six suivantes');
});
