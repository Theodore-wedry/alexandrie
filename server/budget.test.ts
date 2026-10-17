import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SETTINGS, priceFor, sanitizeSettings} from './config.ts';
import {costUsd, decide, type BudgetState} from './budget.ts';

const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);
const zero={haiku:0,sonnet:0,opus:0};
const fresh:BudgetState={spentUsd:0,reservedUsd:0,tierSpentUsd:zero,tierReservedUsd:zero,opusRequests:0,totalRequests:0};

test('coût au tarif officiel de chaque modèle', ()=>{
  close(costUsd('claude-haiku-5-5',{input_tokens:10_000,output_tokens:10_000}),(10_000*.10+10_000*.50)/1e6);
  close(costUsd('claude-sonnet-5-5',{input_tokens:1000,output_tokens:2000}),1000*2/1e6+2000*10/1e6);
  close(costUsd('claude-opus-5-5',{input_tokens:1000,output_tokens:1000}),1000*4/1e6+1000*20/1e6);
});

test('le cache est facturé à part (écriture et lecture)', ()=>{
  close(costUsd('claude-sonnet-5-5',{input_tokens:100,output_tokens:0,cache_creation_input_tokens:1000,cache_read_input_tokens:10_000}),(100*2+1000*2.5+10_000*.10)/1e6);
});

test('Haiku coûte plus cher au-delà de 100 000 jetons de prompt', ()=>{
  assert.equal(priceFor('claude-haiku-5-5',50_000).input,.10);
  assert.equal(priceFor('claude-haiku-5-5',150_000).input,.50);
  close(costUsd('claude-haiku-5-5',{input_tokens:150_000,output_tokens:0}),150_000*.50/1e6);
});

test('repli de sécurité : chaque modèle est compté à son propre tarif', ()=>{
  const usage={input_tokens:2000,output_tokens:1000,iterations:[
    {type:'message',model:null,input_tokens:1000,output_tokens:200},
    {type:'fallback_message',model:'claude-opus-4-8',input_tokens:1000,output_tokens:800},
  ]};
  close(costUsd('claude-sonnet-5-5',usage),(1000*2+200*10)/1e6+(1000*5+800*25)/1e6);
});

test('modèle inconnu : tarif le plus élevé, jamais sous-estimé', ()=>{
  assert.ok(costUsd('modele-inconnu',{input_tokens:1000,output_tokens:1000})>=costUsd('claude-opus-5-5',{input_tokens:1000,output_tokens:1000}));
});

test('Opus limité à ~10 % des requêtes', ()=>{
  assert.deepEqual((decide('opus',2000,DEFAULT_SETTINGS,fresh) as {tier:string}).tier,'opus');
  const busy={...fresh,opusRequests:1,totalRequests:5};
  const d=decide('opus',2000,DEFAULT_SETTINGS,busy);
  assert.ok(d.ok&&d.tier==='sonnet'&&d.notes.some(n=>n.includes('part')));
  const later={...fresh,opusRequests:2,totalRequests:40};
  assert.equal((decide('opus',2000,DEFAULT_SETTINGS,later) as {tier:string}).tier,'opus');
});

test('budget Opus dédié', ()=>{
  const s={...DEFAULT_SETTINGS,opusBudgetEur:.30};
  const d=decide('opus',2000,s,{...fresh,tierSpentUsd:{...zero,opus:.29},totalRequests:100,opusRequests:1});
  assert.ok(d.ok&&d.tier==='sonnet'&&d.notes.includes('budget Opus atteint'));
});

test('budget global bas : on descend vers un modèle moins cher, puis on bloque', ()=>{
  const s={...DEFAULT_SETTINGS,budgetEur:1};
  const low=decide('sonnet',2000,s,{...fresh,spentUsd:1/s.eurPerUsd-.01});
  assert.ok(low.ok&&low.tier==='haiku');
  const out=decide('sonnet',2000,s,{...fresh,spentUsd:1/s.eurPerUsd});
  assert.deepEqual(out,{ok:false,reason:'budget'});
  // Les réservations en cours comptent aussi.
  const reserved=decide('haiku',2000,s,{...fresh,spentUsd:1/s.eurPerUsd-.001,reservedUsd:.001});
  assert.deepEqual(reserved,{ok:false,reason:'budget'});
});

test('Haiku désactivé par l’admin → Sonnet', ()=>{
  const d=decide('haiku',500,{...DEFAULT_SETTINGS,haikuEnabled:false},fresh);
  assert.ok(d.ok&&d.tier==='sonnet');
});

test('Sonnet désactivé : repli sur le niveau par défaut, sinon le moins cher', ()=>{
  const off={...DEFAULT_SETTINGS,sonnetEnabled:false};
  const d=decide('sonnet',2000,off,fresh);
  assert.ok(d.ok&&d.tier==='haiku');
  const toOpus=decide('sonnet',2000,{...off,haikuEnabled:false},{...fresh,totalRequests:50});
  assert.ok(toOpus.ok&&toOpus.tier==='opus');
});

test('niveau par défaut choisi par l’admin', ()=>{
  const s={...DEFAULT_SETTINGS,defaultTier:'haiku' as const};
  // Opus refusé (part atteinte) → repli sur le niveau par défaut, ici Haiku.
  const d=decide('opus',2000,s,{...fresh,opusRequests:5,totalRequests:10});
  assert.ok(d.ok&&d.tier==='haiku');
});

test('plafond propre à Haiku et à Sonnet', ()=>{
  const s={...DEFAULT_SETTINGS,sonnetBudgetEur:.50};
  const d=decide('sonnet',2000,s,{...fresh,tierSpentUsd:{...zero,sonnet:.52}});
  assert.ok(d.ok&&d.tier==='haiku'&&d.notes.includes('budget Sonnet atteint'));
  const both=decide('sonnet',2000,{...s,haikuBudgetEur:0,opusEnabled:false},{...fresh,tierSpentUsd:{...zero,sonnet:.52}});
  assert.deepEqual(both,{ok:false,reason:'budget'});
});

test('réglages : au moins un modèle reste actif, valeurs nulles acceptées pour les plafonds', ()=>{
  const s=sanitizeSettings({haikuEnabled:false,sonnetEnabled:false,opusEnabled:false,defaultTier:'turbo' as never,haikuBudgetEur:null,sonnetBudgetEur:-3});
  assert.equal(s.sonnetEnabled,true);
  assert.equal(s.defaultTier,'sonnet');
  assert.equal(s.haikuBudgetEur,null);
  assert.equal(s.sonnetBudgetEur,0);
});
