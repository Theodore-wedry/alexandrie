import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi, type LlmClient, type LlmParams} from './api.ts';
import {hashAdminPassword} from './auth.ts';
import {MODEL_IDS} from './config.ts';
import {createStore} from './store.ts';
import type {OpenMindPricing} from './openmind-pricing.ts';

const KEY='sk-ant-test-SECRET-1234567890';
const ADMIN={email:'admin@ecole.fr',password:'mot-de-passe-admin-2026'};
const ADMIN_HASH=await hashAdminPassword(ADMIN.password);

/** Faux client : aucune requête réelle, aucun crédit dépensé. */
function fakeClient(opts:{delay?:number,fail?:boolean,failStatus?:number}={}){
  const calls:LlmParams[]=[];
  const client:LlmClient={
    stream(params){
      calls.push(params);
      return {
        text:(async function*(){
          if(opts.delay)await new Promise(r=>setTimeout(r,opts.delay));
          if(opts.fail)throw Object.assign(new Error('upstream'),{status:opts.failStatus??500});
          yield 'Bonjour, ';yield 'voici la réponse.';
        })(),
        final:async()=>({model:params.model,stopReason:'end_turn',usage:{input_tokens:1000,output_tokens:500}}),
        abort(){},
      };
    },
    checkModel:async()=>true,
  };
  return {client,calls};
}

async function setup(o:{key?:string,fake?:ReturnType<typeof fakeClient>,domains?:string[],now?:()=>Date,openmind?:OpenMindPricing,stripeFetch?:typeof fetch,quantx?:string[]}={}){
  const store=createStore(null);
  const fake=o.fake??fakeClient();
  const api=createApi({
    store,
    auth:{schoolDomains:o.domains??[],admin:{email:ADMIN.email,passwordHash:ADMIN_HASH}},
    apiKey:()=>o.key??KEY,
    client:()=>fake.client,
    now:o.now,
    openmind:o.openmind?()=>o.openmind!:undefined,
    quantx:o.quantx?()=>o.quantx!:undefined,
    stripeFetch:o.stripeFetch,
  });
  const server:Server=createServer((req,res)=>{api.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const bodies:string[]=[];
  const call=async(path:string,init:{method?:string,body?:unknown,cookie?:string}={})=>{
    const res=await fetch(base+path,{method:init.method??(init.body?'POST':'GET'),headers:{'Content-Type':'application/json',...(init.cookie?{Cookie:init.cookie}:{})},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    bodies.push(text+JSON.stringify([...res.headers]));
    return {status:res.status,text,json:()=>JSON.parse(text),headers:res.headers};
  };
  const account=async(email:string,extra:Record<string,unknown>={})=>{
    // L’admin se connecte avec ses identifiants de .env.local ; les étudiants s’inscrivent.
    const r=email===ADMIN.email?await call('/api/auth/login',{body:{email,password:ADMIN.password}}):await call('/api/auth/signup',{body:{email,password:'motdepasse123',...extra}});
    assert.ok(r.status===201||r.status===200,r.text);
    return r.headers.get('set-cookie')!.split(';')[0];
  };
  const ask=(cookie:string,text:string,conversationId='c1')=>call('/api/chat',{cookie,body:{conversationId,effort:'moyen',messages:[{role:'user',content:text}],personalization:{tone:'neutre'}}});
  return {store,fake,call,account,ask,bodies,base,close:()=>new Promise(r=>server.close(r))};
}

test('session : cookie HttpOnly, mot de passe jamais renvoyé', async()=>{
  const t=await setup();
  const r=await t.call('/api/auth/signup',{body:{email:'Lea@ecole.fr',password:'motdepasse123',name:'Léa'}});
  const cookie=r.headers.get('set-cookie')!;
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Lax/);
  assert.ok(!r.text.includes('motdepasse123')&&!r.text.includes('passwordHash'));
  const me=await t.call('/api/auth/me',{cookie:cookie.split(';')[0]});
  assert.equal(me.json().user.email,'lea@ecole.fr');
  assert.equal(me.json().quota.remaining,5);
  const bad=await t.call('/api/auth/login',{body:{email:'lea@ecole.fr',password:'mauvais-mdp'}});
  assert.equal(bad.status,401);
  await t.close();
});

test('inscription réservée aux adresses de l’école', async()=>{
  const t=await setup({domains:['ecole.fr']});
  assert.equal((await t.call('/api/auth/signup',{body:{email:'x@gmail.com',password:'motdepasse123'}})).status,403);
  assert.equal((await t.call('/api/auth/signup',{body:{email:'x@ecole.fr',password:'motdepasse123'}})).status,201);
  await t.close();
});

test('sans compte, aucune requête n’atteint le modèle', async()=>{
  const t=await setup();
  const r=await t.call('/api/chat',{body:{messages:[{role:'user',content:'Bonjour'}]}});
  assert.equal(r.status,401);
  assert.equal(t.fake.calls.length,0);
  await t.close();
});

test('quota : 5 requêtes par jour, la 6e est refusée avant tout appel', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  for(let i=0;i<5;i++){
    const r=await t.ask(cookie,`Explique-moi la question ${i}`);
    assert.equal(r.status,200);
    assert.equal(r.text,'Bonjour, voici la réponse.');
    assert.equal(r.headers.get('x-quota-remaining'),String(4-i));
  }
  const fifth=await t.ask(cookie,'Encore une ?');
  assert.equal(fifth.status,429);
  assert.equal(fifth.json().code,'quota');
  assert.equal(t.fake.calls.length,5);
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,0);
  await t.close();
});

test('quota : remise à zéro à minuit, heure de Paris', async()=>{
  let now=new Date('2026-10-12T21:30:00Z');// 23 h 30 à Paris
  const t=await setup({now:()=>now});
  const cookie=await t.account('eleve@ecole.fr');
  for(let i=0;i<5;i++)await t.ask(cookie,'Explique la photosynthèse');
  assert.equal((await t.ask(cookie,'Encore')).status,429);
  const me=(await t.call('/api/auth/me',{cookie})).json();
  assert.equal(me.quota.resetAt,'2026-10-12T22:00:00.000Z');
  now=new Date('2026-10-12T22:01:00Z');// 00 h 01 à Paris
  assert.equal((await t.ask(cookie,'Explique la photosynthèse')).status,200);
  await t.close();
});

test('requêtes simultanées : impossible de contourner la limite', async()=>{
  const t=await setup({fake:fakeClient({delay:80})});
  const cookie=await t.account('malin@ecole.fr');
  const results=await Promise.all(Array.from({length:8},(_,i)=>t.ask(cookie,`Explique ${i}`)));
  const ok=results.filter(r=>r.status===200).length;
  assert.equal(ok,1);
  assert.ok(results.filter(r=>r.status===429).every(r=>['busy','quota'].includes(r.json().code)));
  assert.equal(t.fake.calls.length,1);
  // Les tentatives refusées ne consomment pas de quota.
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,4);
  await t.close();
});

test('routage réel : le modèle choisi est bien celui appelé', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  await t.ask(cookie,'Quelle est la définition de la photosynthèse ?','a');
  await t.ask(cookie,'Aide-moi à rédiger mon introduction','b');
  await t.ask(cookie,'Démontre par récurrence que la suite converge puis en déduire sa limite','c');
  assert.deepEqual(t.fake.calls.map(c=>c.model),[MODEL_IDS.haiku,MODEL_IDS.sonnet,MODEL_IDS.opus]);
  assert.equal(t.fake.calls[0].fallbacks,false);
  assert.equal(t.fake.calls[1].fallbacks,true);
  await t.close();
});

test('suivi des coûts et des jetons par modèle', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  const admin=await t.account('admin@ecole.fr');
  await t.ask(cookie,'Explique-moi Pythagore');
  await t.ask(cookie,'Traduis « bonjour » en anglais');
  const stats=(await t.call('/api/admin/stats',{cookie:admin})).json();
  assert.equal(stats.totals.requests,2);
  assert.equal(stats.tiers.sonnet.requests,1);
  assert.equal(stats.tiers.haiku.requests,1);
  assert.equal(stats.tiers.sonnet.inputTokens,1000);
  assert.equal(stats.tiers.sonnet.outputTokens,500);
  const usd=(1000*2+500*10)/1e6+(1000*.1+500*.5)/1e6;
  assert.ok(Math.abs(stats.totals.costEur-usd*.95)<1e-4);
  assert.ok(Math.abs(stats.budget.remainingEur-(5-usd*.95))<1e-4);
  assert.equal(stats.users.activeToday,1);
  await t.close();
});

test('budget épuisé : requêtes bloquées sans appel au modèle, quota rendu', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  t.store.data.totals.costUsd=5/.95;// tout le budget est dépensé
  const r=await t.ask(cookie,'Explique-moi la photosynthèse');
  assert.equal(r.status,503);
  assert.equal(r.json().code,'budget');
  assert.equal(t.fake.calls.length,0);
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,5);
  await t.close();
});

test('erreur du fournisseur avant la réponse : quota rendu, message neutre', async()=>{
  const t=await setup({fake:fakeClient({fail:true})});
  const cookie=await t.account('eleve@ecole.fr');
  const r=await t.ask(cookie,'Explique-moi la photosynthèse');
  assert.equal(r.status,502);
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,5);
  await t.close();
});

test('clé API absente : comptes utilisables, message clair, quota intact, aucun appel au modèle', async()=>{
  const t=await setup({key:''});
  const status=(await t.call('/api/status')).json();
  assert.equal(status.enabled,true,'le serveur et les comptes restent actifs');
  assert.equal(status.chat,false);
  const cookie=await t.account('eleve@ecole.fr');
  const r=await t.ask(cookie,'Bonjour');
  assert.equal(r.status,503);assert.equal(r.json().code,'api_key');assert.match(r.json().error,/clé API est absente/);
  assert.equal(t.fake.calls.length,0);
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,5);
  await t.close();
});

test('clé API refusée par Anthropic : message clair, quota rendu', async()=>{
  const t=await setup({fake:fakeClient({fail:true,failStatus:401})});
  const cookie=await t.account('eleve@ecole.fr');
  const r=await t.ask(cookie,'Bonjour');
  assert.equal(r.status,502);assert.equal(r.json().code,'api_key');assert.match(r.json().error,/clé API a été refusée/);
  assert.equal((await t.call('/api/auth/me',{cookie})).json().quota.remaining,5);
  await t.close();
});

test('la clé API et les identifiants de modèles ne sortent jamais vers un étudiant', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  await t.call('/api/status');
  await t.call('/api/auth/me',{cookie});
  await t.ask(cookie,'Explique-moi la photosynthèse');
  await t.ask(cookie,'Démontre par récurrence que 2^n > n et en déduire la limite');
  const forbidden=await t.call('/api/admin/stats',{cookie});
  assert.equal(forbidden.status,403);
  assert.equal((await t.call('/api/admin/settings',{method:'PUT',cookie,body:{dailyLimit:999}})).status,403);
  for(const body of t.bodies){
    assert.ok(!body.includes(KEY),'la clé ne doit jamais apparaître');
    assert.ok(!/claude|anthropic|haiku|sonnet|opus/i.test(body),`identifiant de modèle exposé : ${body.slice(0,200)}`);
  }
  await t.close();
});

test('réglages admin validés côté serveur', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const r=await t.call('/api/admin/settings',{method:'PUT',cookie:admin,body:{dailyLimit:-5,opusMaxShare:3,budgetEur:'beaucoup',effort:{sonnet:'turbo'}}});
  const s=r.json();
  assert.equal(s.dailyLimit,0);
  assert.equal(s.opusMaxShare,1);
  assert.equal(s.budgetEur,5);
  assert.equal(s.effort.sonnet,'medium');
  await t.close();
});

test('requêtes JSON uniquement : un formulaire d’un autre site ne peut rien déclencher', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  const r=await fetch(`${t.base}/api/chat`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Cookie:cookie},body:'messages=x'});
  assert.equal(r.status,415);
  assert.equal(t.fake.calls.length,0);
  await t.close();
});

test('admin : identifiants distincts, lus dans .env.local, aucun moyen de le devenir par le site', async()=>{
  const t=await setup();
  // L’adresse de l’admin ne peut pas servir à une inscription étudiante.
  assert.equal((await t.call('/api/auth/signup',{body:{email:ADMIN.email,password:'motdepasse123'}})).status,403);
  // Un ancien compte étudiant à cette adresse ne donne pas accès : seul le mot de passe admin compte.
  t.store.data.users.push({id:'legacy',email:ADMIN.email,name:'',role:'student',salt:'00',passwordHash:'00'.repeat(64),createdAt:0});
  assert.equal((await t.call('/api/auth/login',{body:{email:ADMIN.email,password:'motdepasse123'}})).status,401);
  const admin=await t.account(ADMIN.email);
  assert.equal((await t.call('/api/auth/me',{cookie:admin})).json().user.role,'admin');
  assert.equal(t.store.data.users.find(u=>u.email===ADMIN.email)!.passwordHash,'');
  // Un étudiant ne peut ni lire ni modifier les réglages, ni changer son rôle.
  const student=await t.account('eleve@ecole.fr');
  assert.equal((await t.call('/api/admin/settings',{method:'PUT',cookie:student,body:{adminUnlimited:true}})).status,403);
  assert.equal((await t.call('/api/auth/me',{cookie:student})).json().user.role,'student');
  await t.close();
});

test('sans administrateur configuré, personne n’est admin', async()=>{
  const store=createStore(null);
  const api=createApi({store,auth:{schoolDomains:[],admin:null},apiKey:()=>KEY,client:()=>fakeClient().client});
  const server=createServer((req,res)=>{api.handle(req,res)});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const r=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:ADMIN.email,password:ADMIN.password})});
  assert.equal(r.status,401);
  await new Promise(r=>server.close(r));
});

test('suspension et quota individuel', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  const user=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!;
  user.dailyLimit=1;
  assert.equal((await t.ask(cookie,'Explique-moi Pythagore')).status,200);
  assert.equal((await t.ask(cookie,'Et Thalès ?')).status,429);
  user.suspended=true;
  assert.equal((await t.ask(cookie,'Encore')).status,403);
  assert.equal((await t.call('/api/auth/login',{body:{email:'eleve@ecole.fr',password:'motdepasse123'}})).status,403);
  await t.close();
});

test('mode ALMA : ouvert à tous ; plan Gratuit limité à 4 requêtes OpenMind par jour, sans toucher au quota du chat', async()=>{
  const t=await setup();
  const body=(mode:string)=>({conversationId:crypto.randomUUID(),effort:'moyen',mode,messages:[{role:'user',content:'Je veux faire une page contact'}],personalization:{tone:'neutre'}});
  t.store.data.settings.dailyLimit=10;
  const user=await t.account('eleve@ecole.fr');
  const access=(await t.call('/api/openmind/access',{cookie:user})).json();
  assert.deepEqual(access.alma,{limit:4,used:0,remaining:4});
  for(const mode of ['alma','alma','review','alma'])assert.equal((await t.call('/api/chat',{cookie:user,body:body(mode)})).status,200);
  assert.ok(t.fake.calls[0].system.startsWith('Tu es OpenMind en mode ALMA'));
  assert.ok(t.fake.calls[2].system.includes('Revue de code'));
  assert.ok(!t.fake.calls[2].questions,'pas de question à choix pendant une revue');
  const blocked=await t.call('/api/chat',{cookie:user,body:body('review')});
  assert.equal(blocked.status,429);
  assert.equal(blocked.json().code,'openmind_quota');
  assert.equal(t.fake.calls.length,4,'refus avant tout appel au modèle');
  const me=(await t.call('/api/auth/me',{cookie:user})).json();
  assert.equal(me.quota.used,0,'le quota du chat est intact');
  assert.deepEqual(me.quota.openmind,{limit:4,used:4,remaining:0});
  assert.equal((await t.call('/api/chat',{cookie:user,body:body('')})).status,200,'le chat reste disponible');
  // Offre payante (écrite par le serveur) : pas de compteur OpenMind, quota habituel.
  t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.plan='rat';
  assert.equal((await t.call('/api/chat',{cookie:user,body:body('alma')})).status,200);
  assert.equal((await t.call('/api/openmind/access',{cookie:user})).json().alma,null);
  const admin=await t.account(ADMIN.email);
  assert.equal((await t.call('/api/openmind/access',{cookie:admin})).json().alma,null,'admin illimité');
  await t.close();
});

test('mode ALMA : requête en échec avant toute réponse rendue au compteur OpenMind', async()=>{
  const t=await setup({fake:fakeClient({fail:true})});
  const user=await t.account('eleve@ecole.fr');
  const r=await t.call('/api/chat',{cookie:user,body:{conversationId:'x',effort:'moyen',mode:'alma',messages:[{role:'user',content:'Mon site'}]}});
  assert.equal(r.status,502);
  assert.equal((await t.call('/api/openmind/access',{cookie:user})).json().alma.used,0);
  await t.close();
});

test('QuantX : réservé à l’admin, refus avant tout appel au modèle, règles jamais sur le plus petit modèle', async()=>{
  const t=await setup();
  const body=(mode:string)=>({conversationId:crypto.randomUUID(),effort:'moyen',mode,messages:[{role:'user',content:'Acheter quand le RSI passe sous 30'}],personalization:{tone:'neutre'}});
  const user=await t.account('eleve@ecole.fr');
  for(const mode of ['quantx-ask','quantx-rules']){
    const r=await t.call('/api/chat',{cookie:user,body:body(mode)});
    assert.equal(r.status,403);assert.equal(r.json().code,'forbidden');
  }
  assert.equal(t.fake.calls.length,0,'aucun appel au modèle pour un non-admin');
  const noKey=await setup({key:''});
  const student=await noKey.account('eleve@ecole.fr');
  assert.equal((await noKey.call('/api/chat',{cookie:student,body:body('quantx-ask')})).status,403,'refus avant même la vérification de la clé');
  await noKey.close();
  assert.equal((await t.call('/api/auth/me',{cookie:user})).json().quota.used,0,'quota intact');
  const admin=await t.account(ADMIN.email);
  assert.equal((await t.call('/api/chat',{cookie:admin,body:body('quantx-ask')})).status,200);
  assert.equal((await t.call('/api/chat',{cookie:admin,body:body('quantx-rules')})).status,200);
  const [ask,rules]=t.fake.calls;
  assert.ok(ask.system.includes('QuantX')&&ask.system.includes('SIMULATION'));
  assert.ok(rules.system.includes('UNIQUEMENT par un objet JSON'));
  assert.equal(rules.model,MODEL_IDS.sonnet);
  assert.ok(!ask.questions&&!rules.questions);
  await t.close();
});

test('QuantX : ouvert aussi aux comptes listés (wedrytheo), et à eux seuls', async()=>{
  const t=await setup({quantx:['wedrytheo']});
  const theo=await t.account('wedrytheo@ecole.fr'),other=await t.account('eleve@ecole.fr'),admin=await t.account(ADMIN.email);
  const access=async(cookie:string)=>(await t.call('/api/quantx/access',{cookie})).json().allowed;
  assert.equal(await access(theo),true);
  assert.equal(await access(admin),true);
  assert.equal(await access(other),false);
  assert.equal((await t.call('/api/quantx/access')).status,401);
  const ask=(cookie:string)=>t.call('/api/chat',{cookie,body:{conversationId:crypto.randomUUID(),effort:'moyen',mode:'quantx-rules',messages:[{role:'user',content:'RSI sous 30'}],personalization:{tone:'neutre'}}});
  assert.equal((await ask(theo)).status,200);
  assert.equal((await ask(other)).status,403);
  assert.ok(t.fake.calls[0].system.includes('UNIQUEMENT par un objet JSON'));
  await t.close();
});

test('OpenMind : prompt dédié, questions à choix, jamais le plus petit modèle', async()=>{
  const t=await setup();
  const cookie=await t.account('eleve@ecole.fr');
  const ask=(mode:string|undefined)=>t.call('/api/chat',{cookie,body:{conversationId:crypto.randomUUID(),effort:'moyen',mode,messages:[{role:'user',content:'Quelle est la définition de la photosynthèse ?'}],personalization:{tone:'neutre'}}});
  await ask(undefined);
  await ask('openmind');
  await ask('alma');
  const [chat,openmind,alma]=t.fake.calls;
  assert.ok(!chat.questions);
  assert.equal(chat.model,MODEL_IDS.haiku);
  assert.ok(openmind.system.startsWith('Tu es OpenMind, l'));
  assert.equal(openmind.questions,true);
  assert.equal(openmind.model,MODEL_IDS.sonnet);
  assert.ok(alma.system.startsWith('Tu es OpenMind en mode ALMA'),'ALMA ouvert à tous les comptes');
  await t.close();
});

test('OpenMind : ALMA gratuit, Normal payant, seulement pour les comptes listés', async()=>{
  const pricing={accounts:['admin'],priceCents:200,unlocked:[],stripeKey:''};
  const t=await setup({openmind:pricing});
  const admin=await t.account(ADMIN.email);
  const other=await t.account('eleve@ecole.fr');
  const ask=(cookie:string,mode:string)=>t.call('/api/chat',{cookie,body:{conversationId:crypto.randomUUID(),effort:'moyen',mode,messages:[{role:'user',content:'Un site de foot'}],personalization:{tone:'neutre'}}});
  const access=(await t.call('/api/openmind/access',{cookie:admin})).json();
  assert.deepEqual({...access,resetAt:undefined},{pricing:true,priceCents:200,unlocked:false,billing:false,priceLabel:'2 €',alma:null,resetAt:undefined});
  const refused=await ask(admin,'openmind');
  assert.equal(refused.status,402);
  assert.equal(refused.json().code,'payment_required');
  assert.equal((await ask(admin,'alma')).status,200);
  assert.equal((await t.call('/api/openmind/access',{cookie:other})).json().pricing,false);
  assert.equal((await ask(other,'openmind')).status,200);
  assert.equal(t.fake.calls.length,2,'le refus arrive avant tout appel au modèle');
  assert.equal(t.store.day(Object.keys(t.store.data.days).at(-1)!).quota[t.store.data.users.find(u=>u.role==='admin')!.id]??0,1,'quota rendu après le refus');
  pricing.unlocked=['admin@ecole.fr'];
  assert.equal((await ask(admin,'openmind')).status,200);
  await t.close();
});

test('OpenMind : paiement Stripe préparé, fermé sans clé', async()=>{
  const pricing={accounts:['admin'],priceCents:200,unlocked:[],stripeKey:''};
  const sent:{url:string,body:string,auth:string}[]=[];
  const stripeFetch=(async(url:string,init:RequestInit)=>{
    sent.push({url,body:String(init.body),auth:String((init.headers as Record<string,string>).Authorization)});
    return new Response(JSON.stringify({url:'https://checkout.stripe.com/c/test'}),{status:200});
  }) as typeof fetch;
  const t=await setup({openmind:pricing,stripeFetch});
  const admin=await t.account(ADMIN.email);
  const closed=await t.call('/api/billing/openmind-checkout',{cookie:admin,body:{}});
  assert.equal(closed.status,503);
  assert.equal(sent.length,0);
  pricing.stripeKey='sk_test_FAUSSE';
  const open=await t.call('/api/billing/openmind-checkout',{cookie:admin,body:{}});
  assert.equal(open.json().url,'https://checkout.stripe.com/c/test');
  const form=new URLSearchParams(sent[0].body);
  assert.equal(form.get('line_items[0][price_data][unit_amount]'),'200');
  assert.equal(form.get('mode'),'payment');
  assert.equal(sent[0].auth,'Bearer sk_test_FAUSSE');
  const other=await t.account('eleve@ecole.fr');
  assert.equal((await t.call('/api/billing/openmind-checkout',{cookie:other,body:{}})).status,400);
  await t.close();
});
