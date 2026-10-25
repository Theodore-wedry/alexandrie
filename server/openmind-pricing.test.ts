import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalAccess, priceLabel, pricingFrom} from './openmind-pricing.ts';

test('mode Normal d’OpenMind : admin, offre payante ou compte débloqué à la main', ()=>{
  const env=(vars:Record<string,string>)=>(k:string)=>vars[k]??'';
  const def=pricingFrom(env({}));
  assert.deepEqual(def,{unlocked:[]});
  const free={admin:false,paying:false};
  assert.equal(normalAccess('wedrytheo@gmail.com',def,free).unlocked,false,'plus de liste de comptes : la règle vaut pour tous');
  assert.equal(normalAccess('theowedry@gmail.com',def,free).unlocked,false);
  assert.equal(normalAccess('x@y.fr',def,{admin:true,paying:false}).unlocked,true);
  assert.equal(normalAccess('x@y.fr',null,{admin:false,paying:true}).unlocked,true);
  const custom=pricingFrom(env({OPENMIND_NORMAL_UNLOCKED:'b@y.fr, c'}));
  assert.equal(normalAccess('B@y.fr',custom,free).unlocked,true);
  assert.equal(normalAccess('c@z.fr',custom,free).unlocked,true);
  assert.equal(normalAccess('a@z.fr',custom,free).unlocked,false);
  assert.equal(priceLabel(200),'2 €');
  assert.equal(priceLabel(250),'2,50 €');
});
