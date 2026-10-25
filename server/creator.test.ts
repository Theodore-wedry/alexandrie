import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CREATOR_PROMPT, withCreator} from './creator.ts';
import {herzigSystem} from './herzig.ts';

test('le créateur est nommé pour chaque produit', ()=>{
  for(const name of ['Théodore Wedrychowski','Alexandrie','OpenMind','ALMA','QuantX','Herzig','Lux'])assert.ok(CREATOR_PROMPT.includes(name),name);
  assert.ok(withCreator('X').endsWith(CREATOR_PROMPT));
  assert.ok(herzigSystem('herzig','').includes(CREATOR_PROMPT));
});
