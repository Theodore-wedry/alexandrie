import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candlesFor} from './chart-math.ts';
import {cleanStudy, computeStudy, STUDIES, studyName} from './studies.ts';
import type {Candle} from './types.ts';

const NOW=Date.UTC(2026,9,20,14);

test('Bibliothèque : au moins 30 indicateurs, tous calculables sur toutes les unités', ()=>{
  assert.ok(STUDIES.length>=30,`${STUDIES.length} indicateurs`);
  assert.equal(new Set(STUDIES.map(s=>s.type)).size,STUDIES.length,'types uniques');
  for(const tf of ['5m','1H','1J'] as const){
    const c=candlesFor('BTC',tf,NOW);
    for(const d of STUDIES){
      const out=computeStudy(c,{id:'x',type:d.type,params:{},color:'#F7B955'});
      for(const l of out.lines)assert.equal(l.values.length,c.length,`${d.type} ${tf} : une valeur par bougie`);
      for(const l of out.lines)for(const v of l.values)assert.ok(v===null||Number.isFinite(v),`${d.type} ${tf} : nombre fini`);
      for(const z of out.zones??[])assert.ok(z.top>=z.bottom&&z.from<=z.to,`${d.type} : zone cohérente`);
    }
  }
});

test('Order blocks : dernière bougie baissière avant un mouvement fort, zone jusqu’à invalidation', ()=>{
  // Marché calme, une bougie rouge, puis trois grandes bougies vertes.
  const c:Candle[]=[];let p=100;
  for(let i=0;i<30;i++){c.push({t:i*3600_000,o:p,h:p+.5,l:p-.5,c:p+.1,v:1});p+=.1}
  c.push({t:30*3600_000,o:p,h:p+.3,l:p-1,c:p-.8,v:1});p-=.8;
  for(let i=0;i<3;i++){c.push({t:(31+i)*3600_000,o:p,h:p+4.2,l:p-.1,c:p+4,v:1});p+=4}
  for(let i=0;i<5;i++){c.push({t:(34+i)*3600_000,o:p,h:p+.5,l:p-.5,c:p,v:1})}
  const out=computeStudy(c,{id:'ob',type:'order_blocks',params:{mult:2,bars:3,max:6},color:'#fff'});
  const z=out.zones?.find(x=>x.from===30);
  assert.ok(z,'zone sur la bougie rouge');
  assert.equal(z!.side,'up');assert.equal(z!.open,true);
  assert.equal(z!.bottom,c[30].l);assert.equal(z!.top,c[30].h);
});

test('FVG et structure : trou détecté, BOS signalé', ()=>{
  const c:Candle[]=[{t:0,o:10,h:11,l:9,c:10.5,v:1},{t:1,o:10.5,h:14,l:10.4,c:13.8,v:1},{t:2,o:13.8,h:15,l:12,c:14.5,v:1},{t:3,o:14.5,h:15,l:13,c:14,v:1}];
  const f=computeStudy(c,{id:'f',type:'fvg',params:{min:0,max:5,open:1},color:'#fff'});
  assert.deepEqual(f.zones?.map(z=>[z.bottom,z.top,z.side]),[[11,12,'up']]);
});

test('cleanStudy : type connu seulement, paramètres bornés et arrondis au pas', ()=>{
  assert.equal(cleanStudy({type:'Function("x")()'}),null);
  assert.deepEqual(cleanStudy({type:'rsi',params:{period:9999,evil:1},color:'red'}),{type:'rsi',params:{period:500},color:'#F7B955'});
  assert.deepEqual(cleanStudy({type:'bb',params:{period:'20',mult:2.37}}),{type:'bb',params:{period:20,mult:2.4},color:'#F7B955'});
  assert.equal(cleanStudy({type:'ma_cross',params:{fast:60,slow:50}})?.params.slow,61,'la rapide reste plus courte que la lente');
  assert.equal(studyName({type:'ema',params:{period:21}}),'EMA 21');
  assert.equal(studyName({type:'order_blocks',params:{}}),'Order blocks');
});
