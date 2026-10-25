import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi} from './api.ts';
import {hashAdminPassword} from './auth.ts';
import {createStore} from './store.ts';
import {cleanQty, firstNameOf, intentsCsv, makeInvites} from './shares.ts';
import {GOAL_CENTS, MAX_INVITES, orderCents, priceCents, TOTAL_SHARES} from '../src/lib/shares/config.ts';
import type {Mailer} from './two-factor.ts';

/**
 * Actions Alexandrie : intentions sans engagement, sur invitation. Prix calculé par le serveur, plafond de 935 actions,
 * une intention active par compte, aucune adresse visible des autres invités. Aucun paiement n’existe.
 */
const ADMIN={email:'admin@ecole.fr',password:'mot-de-passe-admin-2026'};
const ADMIN_HASH=await hashAdminPassword(ADMIN.password);

async function setup(){
  const store=createStore(null),mails:{to:string,subject:string}[]=[];
  const mailer:Mailer={send:async(to,subject)=>{mails.push({to,subject})}};
  const api=createApi({store,auth:{schoolDomains:[],admin:{email:ADMIN.email,passwordHash:ADMIN_HASH}},apiKey:()=>'',client:()=>{throw new Error('pas d’IA ici')},mailer:()=>mailer});
  const server:Server=createServer((req,res)=>{api.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call=async(path:string,init:{method?:string,body?:unknown,cookie?:string}={})=>{
    const res=await fetch(base+path,{method:init.method??(init.body?'POST':'GET'),headers:{'Content-Type':'application/json',...(init.cookie?{Cookie:init.cookie}:{})},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    return {status:res.status,text,json:()=>JSON.parse(text)};
  };
  const login=async(email:string,name='')=>{
    const r=email===ADMIN.email
      ?await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:ADMIN.password})})
      :await fetch(base+'/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'motdepasse123',name})});
    assert.ok(r.status<300,await r.text());
    return r.headers.get('set-cookie')!.split(';')[0];
  };
  return {store,mails,call,login,close:()=>new Promise(r=>server.close(r))};
}

test('Actions : prix par palier exact (1,00 € → 1,14 €, ≈ 1 000 € au total)', ()=>{
  assert.equal(priceCents(0),100);
  assert.equal(priceCents(100),102,'pile sur un demi-centime : arrondi au-dessus, comme dans la base');
  assert.equal(priceCents(TOTAL_SHARES-1),114);
  assert.equal(orderCents(0,3),300);
  assert.equal(GOAL_CENTS,100052);
  assert.throws(()=>cleanQty(0));assert.throws(()=>cleanQty(1.5));assert.throws(()=>cleanQty(TOTAL_SHARES+1));
  assert.equal(firstNameOf('Lucas Martin'),'Lucas');assert.equal(firstNameOf(''),'Un invité');
});

test('Actions : invitations limitées à 150, réservées à une adresse si demandé', ()=>{
  assert.equal(makeInvites({count:3},0,0).length,3);
  assert.throws(()=>makeInvites({count:2},MAX_INVITES-1,0),/150/);
  assert.throws(()=>makeInvites({count:21},0,0));
  const [one]=makeInvites({email:'Lea@Ecole.fr',count:5},0,0);
  assert.equal(one.email,'lea@ecole.fr');
  assert.throws(()=>makeInvites({email:'pas-une-adresse'},0,0));
  assert.throws(()=>makeInvites({email:'a"b@ecole.fr'},0,0),'guillemet refusé');
});

test('Actions : page fermée sans invitation, ouverte avec un code valable', async()=>{
  const t=await setup();
  const admin=await t.login(ADMIN.email),lucas=await t.login('lucas@ecole.fr','Lucas Martin'),eve=await t.login('eve@ecole.fr','Ève');
  assert.equal((await t.call('/api/shares/state')).status,401,'sans session');
  assert.equal((await t.call('/api/shares/state',{cookie:lucas})).json().code,'invite_required');
  assert.equal((await t.call('/api/shares/intent',{cookie:lucas,body:{qty:1}})).status,403);
  assert.equal((await t.call('/api/shares/admin',{cookie:lucas})).status,403,'administration réservée');

  const {invites}=(await t.call('/api/shares/admin/invites',{cookie:admin,body:{count:1}})).json();
  assert.equal((await t.call('/api/shares/join',{cookie:lucas,body:{code:'FAUXCODE12'}})).status,403);
  assert.equal((await t.call('/api/shares/join',{cookie:lucas,body:{code:invites[0].code.toLowerCase()}})).status,200);
  assert.equal((await t.call('/api/shares/join',{cookie:eve,body:{code:invites[0].code}})).status,403,'un code ne sert qu’une fois');
  assert.equal((await t.call('/api/shares/state',{cookie:lucas})).status,200);

  // Invitation réservée à une adresse : ouverte à ce compte seulement, sans lien à cliquer.
  await t.call('/api/shares/admin/invites',{cookie:admin,body:{email:'eve@ecole.fr'}});
  assert.equal((await t.call('/api/shares/state',{cookie:eve})).status,200);
  await t.close();
});

test('Actions : intention au prix du serveur, une seule par compte, plafond jamais dépassé, annulation', async()=>{
  const t=await setup();
  const admin=await t.login(ADMIN.email),lucas=await t.login('lucas@ecole.fr','Lucas Martin');
  await t.call('/api/shares/admin/invites',{cookie:admin,body:{email:'lucas@ecole.fr'}});

  const r=await t.call('/api/shares/intent',{cookie:lucas,body:{qty:10,amountCents:1}});
  assert.equal(r.status,201);
  const s=r.json();
  assert.equal(s.mine.amountCents,orderCents(0,10),'le montant envoyé par le navigateur est ignoré');
  assert.equal(s.taken,10);assert.equal(s.remaining,TOTAL_SHARES-10);
  assert.deepEqual(s.feed[0],{firstName:'Lucas',qty:10,at:s.feed[0].at});
  assert.ok(!JSON.stringify(s.feed).includes('@'),'aucune adresse dans le fil');
  assert.equal(t.mails.length,1);assert.equal(t.mails[0].to,'lucas@ecole.fr');
  assert.equal((await t.call('/api/shares/intent',{cookie:lucas,body:{qty:1}})).json().code,'exists');

  // L’admin prend presque tout : le reste est refusé au-delà du plafond.
  assert.equal((await t.call('/api/shares/intent',{cookie:admin,body:{qty:TOTAL_SHARES-9}})).json().code,'sold_out');
  assert.equal((await t.call('/api/shares/intent',{cookie:admin,body:{qty:TOTAL_SHARES-10}})).status,201);
  const full=(await t.call('/api/shares/state',{cookie:lucas})).json();
  assert.equal(full.remaining,0);assert.equal(full.raisedCents,GOAL_CENTS);

  assert.equal((await t.call('/api/shares/intent',{method:'DELETE',cookie:lucas})).json().remaining,10);
  assert.equal((await t.call('/api/shares/intent',{method:'DELETE',cookie:lucas})).status,404);

  const csv=(await t.call('/api/shares/admin/export',{cookie:admin})).text;
  assert.match(csv,/lucas@ecole\.fr;10;10,00;Annulée;10;/);
  assert.equal(intentsCsv([]).split('\r\n').length,1);
  assert.match(intentsCsv([{id:'x',userId:'u',email:'a@b.fr',firstName:'=HYPERLINK("x")',qty:1,amountCents:100,status:'active',createdAt:0}]),/\n"'=HYPERLINK\(""x""\)";/,'formule neutralisée');
  await t.close();
});
