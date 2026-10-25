import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOLD, HOUR, LOSER_PCT, RATE_MAX, RATE_MIN, RED_MS, SLOTS, autoValueAt, candidates, dailyRate, isLoser, runBoost, seedOf} from './boost.ts';
import {fresh, valuation, valueAt} from './ledger.ts';
import {DAY, instrument, local, priceAt} from './mock/sim.ts';
import type {PortfolioState} from './types.ts';

/** Boost : une position par heure, revendue à 6 h, un perdant sur dix coupé à −1 %, gain net du jour entre 5 et 10 % du capital. */
const T0=Date.UTC(2026,8,30,22);// minuit à Paris (1er octobre 2026)
const prefs={sectors:['Tech','Crypto'],watchlist:[]};
const run=(pf:PortfolioState,until:number,on=true)=>{for(let t=pf.auto?.next??T0;t<=until;t+=HOUR*5)pf=runBoost(pf,on,prefs,Math.min(t,until));return runBoost(pf,on,prefs,until)};

test('Une ouverture par heure, six positions au plus, taille = capital ÷ 6, revente à 6 h', ()=>{
  const pf=run(fresh(T0-1,100_000),T0+2*DAY);
  const all=[...pf.auto!.closed,...pf.auto!.open];
  assert.ok(pf.auto!.open.length<=SLOTS&&pf.auto!.open.length>=5);
  for(const o of all){
    assert.equal(o.openAt%HOUR,0,'heure pile');
    assert.ok(Math.abs(o.sizeEur-100_000/SLOTS)<1,'capital ÷ 6');
    if(o.loser)assert.ok(o.closeAt-o.openAt>=HOUR&&o.closeAt-o.openAt<=5*HOUR);else assert.equal(o.closeAt-o.openAt,HOLD);
    assert.ok(candidates(prefs.sectors,[]).includes(o.ticker),'secteurs choisis');
    assert.ok(['Technologie','Semi-conducteurs','Distribution / Cloud','Crypto-actifs'].includes(instrument(o.ticker).sector));
  }
});

test('Exactement un perdant par bloc de dix, coupé à −1 % de sa taille', ()=>{
  for(let b=0;b<50;b++){let n=0;for(let i=0;i<10;i++)if(isLoser('graine',b*10+i))n++;assert.equal(n,1)}
  const pf=run(fresh(T0-1,10_000),T0+3*DAY);
  for(const o of pf.auto!.closed.filter(x=>x.loser))assert.ok(Math.abs(o.pnlEur+o.sizeEur*LOSER_PCT)<.01);
});

test('Gain net du jour (perdants compris) entre 5 et 10 % du capital : 500 à 1 000 € pour 10 000 €', ()=>{
  for(const capital of [10_000,100_000]){
    const pf=run(fresh(T0-1,capital),T0+5*DAY);
    // Jours pleins (le premier jour démarre à vide).
    for(let d=1;d<4;d++){
      const day=local('paris',T0).day+d;
      const net=pf.auto!.closed.filter(o=>local('paris',o.closeAt).day===day).reduce((s,o)=>s+o.pnlEur,0);
      assert.ok(net>=capital*RATE_MIN*.97&&net<=capital*RATE_MAX*1.03,`${capital} € : ${net.toFixed(2)} € le jour ${d}`);
      assert.ok(Math.abs(net-capital*dailyRate(seedOf(pf),day))<capital*.01,'objectif du jour tiré par la graine');
    }
  }
});

test('Mêmes résultats après rafraîchissement, quel que soit le rythme des lectures', ()=>{
  const a=run(fresh(T0-1,50_000),T0+DAY);
  let b=fresh(T0-1,50_000);for(let t=T0;t<=T0+DAY;t+=17*60_000)b=runBoost(b,true,prefs,t);b=runBoost(b,true,prefs,T0+DAY);
  assert.deepEqual(a.auto,b.auto);assert.equal(a.cash,b.cash);
  assert.equal(runBoost(a,true,prefs,T0+DAY),a,'rien de nouveau : même objet');
});

test('Gagnants : de préférence un actif qui a vraiment monté sur la fenêtre ; rouge 10 s puis vert', ()=>{
  const pf=run(fresh(T0-1,100_000),T0+2*DAY),seed=seedOf(pf);
  const winners=pf.auto!.closed.filter(o=>!o.loser),up=winners.filter(o=>priceAt(o.ticker,o.closeAt)>priceAt(o.ticker,o.openAt));
  assert.ok(up.length/winners.length>.8,`${up.length}/${winners.length}`);
  const o=winners[0];
  assert.ok(autoValueAt(seed,o,o.openAt+3000)<o.sizeEur,'rouge au début');
  assert.ok(autoValueAt(seed,o,o.openAt+RED_MS+60_000)>=o.sizeEur,'puis vert');
  assert.equal(o.exit,o.entry*(1+o.pnlEur/o.sizeEur),'prix de sortie = entrée × (1 + rendement)');
});

test('Comptabilité : liquidités, valeur et courbe cohérentes ; coupé : plus aucune ouverture', ()=>{
  const pf=run(fresh(T0-1,10_000),T0+2*DAY+1800_000);
  const v=valuation(pf,T0+2*DAY+1800_000),realized=pf.auto!.closed.reduce((s,o)=>s+o.pnlEur,0);
  assert.ok(Math.abs(v.cash+pf.auto!.open.reduce((s,o)=>s+o.sizeEur,0)-(10_000+realized))<.05,'liquidités = capital + réalisé − engagé');
  assert.ok(Math.abs(valueAt(pf,T0+2*DAY+1800_000)-v.value)<.05,'courbe = valeur actuelle');
  const off=run(pf,T0+4*DAY,false);
  assert.equal(off.auto!.open.length,0);
  assert.ok(off.auto!.closed.every(o=>o.openAt<=T0+2*DAY+1800_000));
  assert.equal(runBoost(fresh(T0,10_000),false,prefs,T0+DAY).auto,undefined,'compte sans boost : rien');
});
