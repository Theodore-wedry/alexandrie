import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveBars, loadLive, resetLive} from './live.ts';
import {priceAt, quoteAt} from './mock/sim.ts';

/** Faux Binance : bougies d’une minute (ou d’un jour) régulières, sans réseau. */
const T0=Date.UTC(2026,9,25,10);
function fakeFetch(calls:string[]):typeof fetch{
  return (async(url:string)=>{
    calls.push(url);
    const daily=url.includes('interval=1d'),step=daily?86_400_000:60_000,end=daily?Date.UTC(2026,9,25):T0;
    const rows=Array.from({length:30},(_,i)=>{const t=end-(29-i)*step,o=80_000+i*10;return [t,String(o),String(o+20),String(o-20),String(o+10),'2']});
    return new Response(JSON.stringify(rows),{status:200});
  }) as typeof fetch;
}

test('Vrais cours crypto : priorité au cache Binance, simulation sinon, actions jamais touchées', async()=>{
  resetLive();
  const simBtc=priceAt('BTC',T0),nvda=priceAt('NVDA',T0);
  const calls:string[]=[];
  await loadLive('BTC','1m',fakeFetch(calls),T0);
  await loadLive('BTC','1d',fakeFetch(calls),T0);
  await loadLive('NVDA','1m',fakeFetch(calls),T0);
  assert.equal(calls.length,2,'pas d’appel pour une action');
  assert.match(calls[0],/^https:\/\/data-api\.binance\.vision\/api\/v3\/klines\?symbol=BTCUSDT&interval=1m/);
  assert.equal(priceAt('BTC',T0+30_000),80_290+10,'dernière bougie : dernier cours');
  assert.notEqual(priceAt('BTC',T0),simBtc);
  assert.equal(priceAt('NVDA',T0),nvda,'actions toujours simulées');
  assert.equal(quoteAt('BTC',T0).prevClose,80_280+10,'variation depuis la clôture de la veille');
  const five=liveBars('BTC',T0-30*60_000,T0,5)!;
  assert.ok(five.length>=5&&five.every(c=>c.t%300_000===0),'bougies de 5 min regroupées depuis la minute');
  await loadLive('BTC','1m',fakeFetch(calls),T0+1000);
  assert.equal(calls.length,2,'cache de 15 s');
  resetLive();
  assert.equal(priceAt('BTC',T0),simBtc,'cache vide : retour à la simulation');
});
