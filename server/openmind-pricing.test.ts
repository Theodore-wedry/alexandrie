import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalAccess, priceLabel, pricingFrom} from './openmind-pricing.ts';

test('tarifs OpenMind : liste de comptes, défaut wedrytheo', ()=>{
  const env=(vars:Record<string,string>)=>(k:string)=>vars[k]??'';
  const def=pricingFrom(env({}));
  assert.deepEqual(def,{accounts:['wedrytheo'],priceCents:200,unlocked:[],stripeKey:''});
  assert.equal(normalAccess('wedrytheo@gmail.com',def).pricing,true);
  assert.equal(normalAccess('WedryTheo@Gmail.com',def).unlocked,false);
  assert.equal(normalAccess('theowedry@gmail.com',def).pricing,false);
  assert.equal(normalAccess('theowedry@gmail.com',def).unlocked,true);
  const custom=pricingFrom(env({OPENMIND_PRICING_ACCOUNTS:'a@x.fr, b',OPENMIND_NORMAL_PRICE_CENTS:'250',OPENMIND_NORMAL_UNLOCKED:'b@y.fr'}));
  assert.equal(normalAccess('a@x.fr',custom).pricing,true);
  assert.equal(normalAccess('a@z.fr',custom).pricing,false);
  assert.equal(normalAccess('b@y.fr',custom).unlocked,true);
  assert.equal(normalAccess('x@y.fr',null).unlocked,true);
  assert.equal(normalAccess('wedrytheo@gmail.com',pricingFrom(env({OPENMIND_PRICING_ACCOUNTS:'-'}))).pricing,false);
  assert.equal(priceLabel(200),'2 €');
  assert.equal(priceLabel(250),'2,50 €');
});
