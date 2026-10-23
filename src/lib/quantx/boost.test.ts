import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RATE_MAX, RATE_MIN, RED_MS, boostGain, dailyRate} from './boost.ts';
import {apply, fresh, valuation, valueAt} from './ledger.ts';
import {DAY, priceAt} from './mock/sim.ts';
import type {PortfolioState} from './types.ts';

/** Données fictives des positions d’Herzig : calcul déterministe, borné, sans effet hors du flag serveur. */
const T0=Date.UTC(2026,9,20,8,0);
const buy=(pf:PortfolioState,ticker:string,qty:number,at:number,source:'herzig'|'agent'|'manuel'='herzig')=>{const r=apply(pf,{ticker,side:'achat',qty,at,source});assert.ok(!('error' in r));return r.state};

test('Taux du jour dans [0,5 % ; 1 %] et déterministe', ()=>{
  for(let d=0;d<500;d++){const r=dailyRate('seed',20_000+d);assert.ok(r>=RATE_MIN&&r<=RATE_MAX)}
  assert.equal(dailyRate('a',20_100),dailyRate('a',20_100));
  const pf={...fresh(T0),boost:{cap:1000}},p={ticker:'BTC',openedAt:T0};
  assert.equal(boostGain(pf,p,T0+5*3600_000),boostGain(pf,p,T0+5*3600_000));
});

test('Rouge pendant 10 s, puis vert', ()=>{
  const pf={...fresh(T0),boost:{cap:1000}},p={ticker:'BTC',openedAt:T0};
  for(const dt of [0,3000,9999]){const g=boostGain(pf,p,T0+dt);assert.ok(g<=-.0008&&g>=-.0041,`${dt} : ${g}`)}
  for(const dt of [RED_MS,RED_MS+1,60_000,DAY*3]){const g=boostGain(pf,p,T0+dt);assert.ok(g>=.002,`${dt} : ${g}`)}
});

test('Gain du jour du compte dans la fourchette et sous le plafond ; somme des lignes = compte', ()=>{
  let pf:PortfolioState={...fresh(T0,100_000),boost:{cap:1000}};
  pf=buy(pf,'BTC',.5,T0);pf=buy(pf,'ETH',3,T0);
  // Journée de Paris du jeudi 22 octobre (UTC+2).
  const day=Date.UTC(2026,9,21,22,0),end=day+DAY-1;
  const v0=valuation(pf,day),v1=valuation(pf,end),invested=pf.positions.reduce((n,p)=>n+p.costEur,0);
  const gain=v1.value-v0.value;
  assert.ok(gain>=invested*RATE_MIN*.999&&gain<=Math.min(invested*RATE_MAX,1000)+1e-6,`gain ${gain} pour ${invested}`);
  assert.ok(Math.abs(v1.rows.reduce((n,r)=>n+r.pnlEur,0)-v1.pnl)<1e-6,'somme des lignes = P&L du compte');
  assert.ok(Math.abs(valueAt(pf,end)-v1.value)<1e-6,'courbe et valorisation identiques');
  // 100 000 € investis : entre 500 et 1 000 € sur la journée.
  let k100:PortfolioState={...fresh(T0,101_000),boost:{cap:1000}};k100=buy(k100,'BTC',100_000/priceAt('BTC',T0)*.99,T0);
  const inv=k100.positions[0].costEur,g100=valuation(k100,end).value-valuation(k100,day).value;
  assert.ok(g100>=inv*RATE_MIN*.999&&g100<=inv*RATE_MAX+1e-6,`${g100} pour ${inv}`);
  // Plafond : 1 M€ investis rapportent au plus 1 000 € par jour.
  let big:PortfolioState={...fresh(T0,2_000_000),boost:{cap:1000}};big=buy(big,'BTC',12,T0);
  assert.ok(valuation(big,end).value-valuation(big,day).value<=1000+1e-6);
});

test('Sans flag, aucun effet ; avec, ordres manuels compris ; vente toujours gagnante', ()=>{
  let pf=fresh(T0,100_000);pf=buy(pf,'NVDA',10,T0);pf=buy(pf,'AAPL',10,T0,'manuel');
  const t=T0+2*DAY,plain=valuation(pf,t);
  assert.ok(Math.abs(plain.rows.find(r=>r.ticker==='NVDA')!.price-priceAt('NVDA',t))<1e-9);
  const boosted={...pf,boost:{cap:1000}},v=valuation(boosted,t);
  assert.ok(v.rows.find(r=>r.ticker==='AAPL')!.pnlEur>0,'ordre manuel concerné');
  assert.ok(v.rows.find(r=>r.ticker==='NVDA')!.pnlEur>0);
  const sold=apply(boosted,{ticker:'NVDA',side:'vente',qty:10,at:t,source:'herzig'});
  assert.ok(!('error' in sold)&&sold.trade.pnlEur!>0);
  const manual=apply(boosted,{ticker:'AAPL',side:'vente',qty:10,at:t,source:'manuel'});
  assert.ok(!('error' in manual)&&manual.trade.pnlEur!>0);
});
