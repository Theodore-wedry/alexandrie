import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNewsService, NEWS_TTL, tickerOf, toNewsItem} from './quantx-news.ts';

/** Vraies actualités (Marketaux) : l’API est simulée, aucun appel réseau, aucune clé réelle. */
const NOW=Date.UTC(2026,10,4,14,0);
const article=(over:Record<string,unknown>={})=>({uuid:'a1',title:'LVMH <b>accélère</b> en Asie',description:'Le groupe de luxe voit ses ventes repartir.',url:'https://exemple.fr/lvmh',
  source:'exemple.fr',published_at:'2026-11-04T13:30:00.000000Z',entities:[{symbol:'MC.PA',country:'fr',type:'equity',sentiment_score:.4},{symbol:'ZZZ',country:'us',type:'equity'}],...over});
const reply=(data:unknown[],status=200)=>new Response(JSON.stringify({meta:{},data}),{status,headers:{'content-type':'application/json'}});

test('Marketaux : symboles rapprochés du catalogue de QuantX', ()=>{
  assert.equal(tickerOf({symbol:'BTCUSD',type:'cryptocurrency',exchange:'CC'}),'BTC');
  assert.equal(tickerOf({symbol:'MC',country:'fr',type:'equity'}),'MC.PA');
  assert.equal(tickerOf({symbol:'MC.PA',country:'fr'}),'MC.PA');
  assert.equal(tickerOf({symbol:'NVDA',country:'us',type:'equity'}),'NVDA');
  assert.equal(tickerOf({symbol:'AIR',country:'us',type:'equity'}),null,'AIR américain n’est pas Airbus');
  assert.equal(tickerOf({symbol:'BTC',country:'us',type:'equity'}),null,'une action nommée BTC n’est pas le bitcoin');
  assert.equal(tickerOf({symbol:'DOGEUSD',type:'cryptocurrency'}),null);
});

test('Marketaux : article converti, balises retirées, ignoré sans actif connu ni lien https', ()=>{
  const n=toNewsItem(article(),NOW)!;
  assert.equal(n.title,'LVMH accélère en Asie');
  assert.deepEqual(n.tickers,['MC.PA']);
  assert.equal(n.real,true);assert.equal(n.url,'https://exemple.fr/lvmh');
  assert.equal(n.at,Date.UTC(2026,10,4,13,30));
  assert.equal(typeof n.moves['MC.PA'],'number');
  assert.equal(toNewsItem(article({entities:[{symbol:'ZZZ'}]}),NOW),null);
  assert.equal(toNewsItem(article({url:'javascript:alert(1)'}),NOW),null);
});

test('Marketaux : une requête toutes les 5 minutes, clé jamais renvoyée, repli sur la simulation', async()=>{
  let t=NOW,calls:string[]=[],next:()=>Response=()=>reply([article()]);
  const feed=createNewsService({key:()=>'cle-secrete',now:()=>t,fetchImpl:async url=>{calls.push(String(url));return next()}});
  const a=await feed();
  assert.equal(a.source,'marketaux');assert.equal(a.items.length,1);
  assert.match(calls[0],/language=fr/);
  assert.ok(!JSON.stringify(a).includes('cle-secrete'));
  await feed();t+=NEWS_TTL-1;await feed();
  assert.equal(calls.length,1,'gardé en mémoire 5 minutes');
  t+=1;next=()=>reply([article({uuid:'a2',published_at:'2026-11-04T14:01:00Z'})]);
  assert.deepEqual((await feed()).items.map(n=>n.id),['mx-a2','mx-a1'],'nouvelles dépêches ajoutées en tête');
  t+=NEWS_TTL;next=()=>reply([],402);
  assert.equal((await feed()).items.length,2,'quota atteint : les dernières dépêches restent');
  assert.equal(calls.length,3);
  await feed();assert.equal(calls.length,3,'pas de nouvel essai avant 5 minutes');

  const none=createNewsService({key:()=>'',fetchImpl:async()=>{throw new Error('ne doit pas être appelé')}});
  assert.deepEqual(await none(),{source:'simulation',items:[]});
  const down=createNewsService({key:()=>'k',now:()=>NOW,fetchImpl:async()=>reply([],500)});
  const d=await down();
  assert.equal(d.source,'simulation');assert.match(d.note!,/indisponibles/);
});
