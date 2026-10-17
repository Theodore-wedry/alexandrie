import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi, type PendingLogin} from './api.ts';
import {hashAdminPassword} from './auth.ts';
import {createStore} from './store.ts';
import {createTwoFactor, maskEmail, memoryChallengeStore, needsTwoFactor, type Mailer} from './two-factor.ts';

const ADMIN={email:'admin@ecole.fr',password:'mot-de-passe-admin-2026'};
const ADMIN_HASH=await hashAdminPassword(ADMIN.password);

/** Les tests du mécanisme de code par email gardent l’ancienne règle ; la production n’utilise plus que needsTwoFactor. */
const legacyRule=(e:string)=>e===ADMIN.email||e.split('@')[0].startsWith('theo');

async function setup(o:{mailer?:boolean,personalHash?:string|null,required?:(email:string)=>boolean}={}){
  const sent:{to:string,code:string}[]=[];
  const clock={t:Date.UTC(2026,9,17,10)};
  const mailer:Mailer={async send(to,subject){sent.push({to,code:subject.slice(0,6)})}};
  const gate=createTwoFactor<PendingLogin>({store:memoryChallengeStore(),mailer:()=>o.mailer===false?null:mailer,secret:'test',now:()=>clock.t,personalCodeHash:()=>o.personalHash??null});
  const api=createApi({
    store:createStore(null),
    auth:{schoolDomains:[],admin:{email:ADMIN.email,passwordHash:ADMIN_HASH}},
    apiKey:()=>'sk-ant-test',client:()=>{throw new Error('pas de modèle')},
    twoFactor:{required:o.required??(e=>needsTwoFactor(e)||legacyRule(e)),...gate},
  });
  const server:Server=createServer((req,res)=>{api.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call=async(path:string,body?:unknown,cookie?:string)=>{
    const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return {status:res.status,data:await res.json() as any,cookie:res.headers.get('set-cookie')?.split(';')[0]};
  };
  return {sent,clock,call,close:()=>new Promise<void>(r=>server.close(()=>r()))};
}

test('comptes concernés : uniquement les comptes à code personnel',()=>{
  assert.equal(needsTwoFactor('wedrytheo@gmail.com'),true);
  assert.equal(needsTwoFactor('TheoWedry@exemple.fr'),true);
  assert.equal(needsTwoFactor('theo@gmail.com'),false);
  assert.equal(needsTwoFactor('admin@x.fr'),false);
  assert.equal(needsTwoFactor('leo@gmail.com'),false);
  assert.equal(maskEmail('theodore@gmail.com'),'t•••••e@gmail.com');
});

test('règle de production : inscription et connexion directes, aucun email envoyé',async()=>{
  const t=await setup({required:needsTwoFactor});
  const s=await t.call('/api/auth/signup',{email:'theo.martin@exemple.fr',password:'motdepasse123'});
  assert.equal(s.status,201);
  assert.ok(s.cookie);
  const l=await t.call('/api/auth/login',{email:'theo.martin@exemple.fr',password:'motdepasse123'});
  assert.equal(l.data.user.email,'theo.martin@exemple.fr');
  assert.ok(l.cookie);
  assert.equal(t.sent.length,0);
  await t.close();
});

test('connexion « theo » : pas de session sans le code, session ouverte avec le bon code',async()=>{
  const t=await setup();
  const signup=await t.call('/api/auth/signup',{email:'theo@exemple.fr',password:'motdepasse123'});
  assert.equal(signup.status,200);
  assert.equal(signup.data.user,null);
  assert.equal(signup.cookie,undefined,'aucun cookie de session avant le code');
  assert.equal(t.sent.length,1);
  assert.equal(t.sent[0].to,'theo@exemple.fr');
  // Le code est validé : session ouverte.
  const ok=await t.call('/api/auth/2fa',{challenge:signup.data.twoFactor.challenge,code:t.sent[0].code});
  assert.equal(ok.status,200);
  assert.equal(ok.data.user.email,'theo@exemple.fr');
  assert.ok(ok.cookie);
  assert.equal((await t.call('/api/auth/me',undefined,ok.cookie)).data.user.email,'theo@exemple.fr');
  // Le même défi ne sert qu’une fois.
  assert.equal((await t.call('/api/auth/2fa',{challenge:signup.data.twoFactor.challenge,code:t.sent[0].code})).status,410);
  // Chaque nouvelle connexion redemande un code.
  const login=await t.call('/api/auth/login',{email:'theo@exemple.fr',password:'motdepasse123'});
  assert.equal(login.data.user,null);
  assert.equal(t.sent.length,2);
  await t.close();
});

test('mauvais code : 5 essais, puis défi bloqué ; code expiré après 10 minutes',async()=>{
  const t=await setup();
  await t.call('/api/auth/signup',{email:'theo2@exemple.fr',password:'motdepasse123'});
  let r=await t.call('/api/auth/login',{email:'theo2@exemple.fr',password:'motdepasse123'});
  const challenge=r.data.twoFactor.challenge;
  const wrong=t.sent.at(-1)!.code==='000000'?'111111':'000000';
  for(let i=0;i<5;i++)assert.equal((await t.call('/api/auth/2fa',{challenge,code:wrong})).status,401);
  assert.equal((await t.call('/api/auth/2fa',{challenge,code:t.sent.at(-1)!.code})).status,429);
  r=await t.call('/api/auth/login',{email:'theo2@exemple.fr',password:'motdepasse123'});
  t.clock.t+=11*60_000;
  assert.equal((await t.call('/api/auth/2fa',{challenge:r.data.twoFactor.challenge,code:t.sent.at(-1)!.code})).status,410);
  await t.close();
});

test('renvoi du code : nouvel envoi après 30 s, l’ancien code ne marche plus',async()=>{
  const t=await setup();
  const s=await t.call('/api/auth/signup',{email:'theo3@exemple.fr',password:'motdepasse123'});
  const challenge=s.data.twoFactor.challenge;
  assert.equal((await t.call('/api/auth/2fa/resend',{challenge})).status,429);
  t.clock.t+=31_000;
  assert.equal((await t.call('/api/auth/2fa/resend',{challenge})).status,200);
  const [first,second]=t.sent.slice(-2);
  if(first.code!==second.code)assert.equal((await t.call('/api/auth/2fa',{challenge,code:first.code})).status,401);
  assert.equal((await t.call('/api/auth/2fa',{challenge,code:second.code})).status,200);
  await t.close();
});

test('administrateur : code exigé ; autres comptes : connexion directe ; sans service d’email : refus',async()=>{
  const t=await setup();
  const admin=await t.call('/api/auth/login',{email:ADMIN.email,password:ADMIN.password});
  assert.equal(admin.data.user,null);
  assert.equal(admin.cookie,undefined);
  const ok=await t.call('/api/auth/2fa',{challenge:admin.data.twoFactor.challenge,code:t.sent.at(-1)!.code});
  assert.equal(ok.data.user.role,'admin');
  const lea=await t.call('/api/auth/signup',{email:'lea@exemple.fr',password:'motdepasse123'});
  assert.equal(lea.status,201);
  assert.ok(lea.cookie);
  await t.close();
  const off=await setup({mailer:false});
  assert.equal((await off.call('/api/auth/login',{email:ADMIN.email,password:ADMIN.password})).status,503);
  await off.close();
});

test('code personnel (theowedry, wedrytheo) : 20 caractères, aucun email, tirets et minuscules acceptés',async()=>{
  const CODE='ABCDE23456FGHJK789MN';
  const t=await setup({personalHash:await hashAdminPassword(CODE)});
  const s=await t.call('/api/auth/signup',{email:'theowedry@exemple.fr',password:'motdepasse123'});
  assert.equal(s.data.twoFactor.method,'personal');
  assert.equal(t.sent.length,0,'aucun email envoyé');
  const challenge=s.data.twoFactor.challenge;
  assert.equal((await t.call('/api/auth/2fa/resend',{challenge})).status,400);
  assert.equal((await t.call('/api/auth/2fa',{challenge,code:'ABCDE23456FGHJK789MX'})).status,401);
  assert.equal((await t.call('/api/auth/2fa',{challenge,code:'123456'})).status,401);
  const ok=await t.call('/api/auth/2fa',{challenge,code:'abcde-23456-fghjk-789mn'});
  assert.equal(ok.status,200);
  assert.equal(ok.data.user.email,'theowedry@exemple.fr');
  // Les autres adresses « theo… » gardent le code par email.
  const other=await t.call('/api/auth/signup',{email:'theo.autre@exemple.fr',password:'motdepasse123'});
  assert.equal(other.data.twoFactor.method,'email');
  await t.close();
  // Empreinte absente : connexion refusée, jamais ouverte sans code.
  const off=await setup({personalHash:null});
  assert.equal((await off.call('/api/auth/signup',{email:'wedrytheo@exemple.fr',password:'motdepasse123'})).status,503);
  await off.close();
});
