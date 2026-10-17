import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign, type KeyObject} from 'node:crypto';
import {createSupabase, supabaseConfigFrom, type SupabaseConfig} from './supabase.ts';
import {ACCESS_COOKIE, createDataStore, REFRESH_COOKIE, sanitizeConversation, sessionCookies, toStoredConversation, DataError} from './supabase-store.ts';

const CFG:SupabaseConfig={url:'https://projet.supabase.co',publishableKey:'sb_publishable_PUBLIC',secretKey:'sb_secret_TRES_SECRET'};

/** Paire de clés ES256 comme celles de Supabase Auth, et jetons signés avec. */
function keys(kid='k1'){
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
  return {kid,privateKey,jwk:{...publicKey.export({format:'jwk'}),kid,alg:'ES256',use:'sig'}};
}
function jwt(privateKey:KeyObject,kid:string,claims:Record<string,unknown>,alg='ES256'){
  const part=(o:unknown)=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const head=`${part({alg,kid,typ:'JWT'})}.${part(claims)}`;
  return `${head}.${sign('sha256',Buffer.from(head),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')}`;
}
const now=()=>Math.floor(Date.now()/1000);
const claims=(o:Record<string,unknown>={})=>({sub:'11111111-1111-4111-8111-111111111111',email:'lea@ecole.fr',role:'authenticated',aud:'authenticated',iss:`${CFG.url}/auth/v1`,exp:now()+3600,...o});

type Call={url:string,method:string,headers:Record<string,string>,body:unknown};
/** Faux Supabase : enregistre chaque appel, répond selon `routes`. Aucune requête réseau. */
function fakeFetch(routes:Record<string,(c:Call)=>{status?:number,body:unknown}>){
  const calls:Call[]=[];
  const f=(async(input:string|URL|Request,init?:RequestInit)=>{
    const url=String(input),path=url.replace(CFG.url,'');
    const call:Call={url,method:init?.method??'GET',headers:init?.headers as Record<string,string>,body:init?.body?JSON.parse(String(init.body)):undefined};
    calls.push(call);
    const key=Object.keys(routes).find(k=>path.startsWith(k));
    if(!key)return new Response(JSON.stringify({message:'route inconnue '+path}),{status:404});
    const r=routes[key](call);
    return new Response(JSON.stringify(r.body),{status:r.status??200});
  }) as typeof fetch;
  return {f,calls};
}

test('configuration : rien sans les trois variables, et refus d’une clé publique à la place de la secrète', ()=>{
  const env=(o:Record<string,string>)=>(k:string)=>o[k]??'';
  assert.equal(supabaseConfigFrom(env({SUPABASE_URL:CFG.url,SUPABASE_PUBLISHABLE_KEY:'x'})),null);
  assert.throws(()=>supabaseConfigFrom(env({SUPABASE_URL:CFG.url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_a',SUPABASE_SECRET_KEY:'sb_publishable_a'})),/clé secrète/);
  assert.throws(()=>supabaseConfigFrom(env({SUPABASE_URL:'http://evil.example',SUPABASE_PUBLISHABLE_KEY:'a',SUPABASE_SECRET_KEY:'b'})),/SUPABASE_URL/);
  assert.deepEqual(supabaseConfigFrom(env({SUPABASE_URL:CFG.url+'/',SUPABASE_PUBLISHABLE_KEY:'p',SUPABASE_SECRET_KEY:'s'})),{url:CFG.url,publishableKey:'p',secretKey:'s'});
});

test('jetons : signature ES256, expiration, audience et jetons forgés', async()=>{
  const k=keys(),other=keys('k1');
  const {f}=fakeFetch({'/auth/v1/.well-known/jwks.json':()=>({body:{keys:[k.jwk]}})});
  const sb=createSupabase(CFG,f);
  const ok=await sb.auth.verifyAccessToken(jwt(k.privateKey,k.kid,claims()));
  assert.equal(ok?.userId,'11111111-1111-4111-8111-111111111111');
  assert.equal(await sb.auth.verifyAccessToken(jwt(k.privateKey,k.kid,claims({exp:now()-5}))),null,'expiré');
  assert.equal(await sb.auth.verifyAccessToken(jwt(other.privateKey,'k1',claims())),null,'signé par une autre clé');
  assert.equal(await sb.auth.verifyAccessToken(jwt(k.privateKey,k.kid,claims({role:'service_role'}))),null,'rôle');
  assert.equal(await sb.auth.verifyAccessToken(jwt(k.privateKey,k.kid,claims({aud:'autre'}))),null,'audience');
  assert.equal(await sb.auth.verifyAccessToken(jwt(k.privateKey,k.kid,claims({iss:'https://autre.supabase.co/auth/v1'}))),null,'émetteur');
  // Charge utile modifiée après signature (élévation vers un autre compte).
  const [h,,s]=jwt(k.privateKey,k.kid,claims()).split('.');
  const forged=`${h}.${Buffer.from(JSON.stringify(claims({sub:'22222222-2222-4222-8222-222222222222'}))).toString('base64url')}.${s}`;
  assert.equal(await sb.auth.verifyAccessToken(forged),null,'charge utile modifiée');
  const none=`${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims())).toString('base64url')}.`;
  assert.equal(await sb.auth.verifyAccessToken(none),null,'alg none');
  assert.equal(await sb.auth.verifyAccessToken('pas-un-jeton'),null);
  assert.equal(await sb.auth.verifyAccessToken(undefined),null);
});

test('en-têtes : la clé secrète n’accompagne jamais une requête faite au nom d’un étudiant', async()=>{
  const {f,calls}=fakeFetch({'/rest/v1/':()=>({body:[]})});
  const sb=createSupabase(CFG,f);
  await sb.rpc('ai_budget_state',{},{service:true});
  await sb.rest.select('conversations','select=id',{token:'jeton-etudiant'});
  const [service,user]=calls;
  assert.equal(service.headers.apikey,CFG.secretKey);
  assert.equal(service.headers.Authorization,undefined,'une clé sb_secret n’est pas un JWT');
  assert.equal(user.headers.apikey,CFG.publishableKey);
  assert.equal(user.headers.Authorization,'Bearer jeton-etudiant');
  assert.ok(!JSON.stringify(user).includes(CFG.secretKey));
});

test('session : jeton expiré renouvelé avec le jeton de rafraîchissement', async()=>{
  const k=keys();
  const fresh=jwt(k.privateKey,k.kid,claims());
  const {f,calls}=fakeFetch({
    '/auth/v1/.well-known/jwks.json':()=>({body:{keys:[k.jwk]}}),
    '/auth/v1/token?grant_type=refresh_token':()=>({body:{access_token:fresh,refresh_token:'rt2',expires_in:3600,user:{id:'11111111-1111-4111-8111-111111111111',email:'lea@ecole.fr'}}}),
  });
  const store=createDataStore(createSupabase(CFG,f),{adminEmails:[],schoolDomains:[],signupCode:''});
  const expired=jwt(k.privateKey,k.kid,claims({exp:now()-10}));
  const s=await store.resolveSession({[ACCESS_COOKIE]:expired,[REFRESH_COOKIE]:'rt1'});
  assert.equal(s?.token,fresh);
  assert.equal(s?.renewed?.refreshToken,'rt2');
  assert.deepEqual(calls.find(c=>c.url.includes('refresh_token'))?.body,{refresh_token:'rt1'});
  // Sans cookie de rafraîchissement : déconnecté.
  assert.equal(await store.resolveSession({[ACCESS_COOKIE]:expired}),null);
  // Jeton valide : aucun appel à Supabase Auth.
  const before=calls.length;
  assert.equal((await store.resolveSession({[ACCESS_COOKIE]:fresh}))?.renewed,null);
  assert.equal(calls.length,before);
});

test('cookies : HttpOnly, SameSite=Lax, Secure en HTTPS', ()=>{
  const [at,rt]=sessionCookies({accessToken:'a',refreshToken:'r',expiresAt:Date.now()+3600_000,userId:'u',email:'e'},true);
  for(const c of [at,rt]){assert.match(c,/HttpOnly/);assert.match(c,/SameSite=Lax/);assert.match(c,/Secure/)}
  assert.match(at,/^alx_at=a;/);assert.match(rt,/Max-Age=2592000/);
});

test('inscription : domaine et code vérifiés avant tout appel à Supabase Auth', async()=>{
  const {f,calls}=fakeFetch({'/rest/v1/rpc/sync_auth_config':()=>({body:null})});
  const store=createDataStore(createSupabase(CFG,f),{adminEmails:['admin@ecole.fr'],schoolDomains:['ecole.fr'],signupCode:'ALX'});
  await assert.rejects(store.signUp({email:'x@gmail.com',password:'motdepasse123',code:'ALX'}),(e:DataError)=>e.status===403);
  await assert.rejects(store.signUp({email:'x@ecole.fr',password:'motdepasse123',code:'faux'}),(e:DataError)=>e.status===403);
  await assert.rejects(store.signUp({email:'x@ecole.fr',password:'court',code:'ALX'}),(e:DataError)=>e.status===400);
  assert.ok(!calls.some(c=>c.url.includes('/auth/v1/')),'aucun compte tenté');
  assert.deepEqual(calls[0].body,{p_admin_emails:['admin@ecole.fr'],p_signup_domains:['ecole.fr']});
});

test('connexion : message clair, échec journalisé sans email', async()=>{
  const {f,calls}=fakeFetch({
    '/rest/v1/rpc/':()=>({body:null}),
    '/auth/v1/token?grant_type=password':()=>({status:400,body:{error_code:'invalid_credentials',msg:'Invalid login credentials'}}),
  });
  const store=createDataStore(createSupabase(CFG,f),{adminEmails:[],schoolDomains:[],signupCode:''});
  await assert.rejects(store.signIn({email:'lea@ecole.fr',password:'mauvais'}),(e:DataError)=>e.status===401&&e.message==='Email ou mot de passe incorrect.');
  const log=calls.find(c=>c.url.endsWith('/rpc/log_event'));
  assert.deepEqual(log?.body,{p_type:'login_failed'});
});

test('historique : ni aperçu d’image ni contenu de fichier stocké ; identifiants vérifiés', ()=>{
  const c=sanitizeConversation({id:'0b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a',title:'Maths',messages:[
    {id:'1b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a',role:'user',text:'Q',attachments:[{name:'a.png',type:'image/png',url:'data:image/png;base64,AAAA',ref:'x'}]},
  ]});
  assert.deepEqual(c.messages[0].attachments,[{name:'a.png',type:'image/png'}]);
  assert.throws(()=>sanitizeConversation({id:'pas-un-uuid',messages:[]}),DataError);
  assert.throws(()=>sanitizeConversation({id:'0b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a',messages:[{id:'x',role:'system',text:''}]}),DataError);
});

test('historique : lignes de la base remises au format du navigateur, dans l’ordre', ()=>{
  const c=toStoredConversation({id:'c',title:'T',pinned:true,project_id:null,created_at:'2026-10-12T10:00:00Z',updated_at:'2026-10-12T11:00:00Z',messages:[
    {id:'m2',role:'assistant',content:'R',attachments:[],effort:'moyen',status:'stopped',error:null,feedback:'up',seq:2},
    {id:'m1',role:'user',content:'Q',attachments:[{name:'a.pdf',type:'application/pdf'}],effort:null,status:'done',error:null,feedback:null,seq:1},
  ]});
  assert.deepEqual(c.messages.map(m=>m.id),['m1','m2']);
  assert.deepEqual(c.messages[1],{id:'m2',role:'assistant',text:'R',effort:'moyen',feedback:'up',stopped:true});
  assert.equal(c.created,Date.parse('2026-10-12T10:00:00Z'));
  assert.equal(c.pinned,true);
});

test('connexion : frein anti-force brute journalisé (serveur et Supabase Auth), sans email', async()=>{
  const {f,calls}=fakeFetch({
    '/rest/v1/rpc/':()=>({body:null}),
    '/auth/v1/token?grant_type=password':()=>({status:400,body:{error_code:'invalid_credentials',msg:'Invalid login credentials'}}),
  });
  const store=createDataStore(createSupabase(CFG,f),{adminEmails:[],schoolDomains:[],signupCode:''});
  for(let i=0;i<8;i++)await store.signIn({email:'frein@ecole.fr',password:'mauvais'}).catch(()=>null);
  await assert.rejects(store.signIn({email:'frein@ecole.fr',password:'mauvais'}),(e:DataError)=>e.status===429);
  assert.deepEqual(calls.filter(c=>c.url.endsWith('/rpc/log_event')).at(-1)?.body,{p_type:'login_rate_limited'});
  const {f:f2,calls:calls2}=fakeFetch({
    '/rest/v1/rpc/':()=>({body:null}),
    '/auth/v1/token?grant_type=password':()=>({status:429,body:{error_code:'over_request_rate_limit',msg:'Too many requests'}}),
  });
  const store2=createDataStore(createSupabase(CFG,f2),{adminEmails:[],schoolDomains:[],signupCode:''});
  await assert.rejects(store2.signIn({email:'x@ecole.fr',password:'mauvais'}),(e:DataError)=>e.status===429);
  assert.deepEqual(calls2.find(c=>c.url.endsWith('/rpc/log_event'))?.body,{p_type:'login_rate_limited'});
  assert.ok(!JSON.stringify([...calls,...calls2].filter(c=>c.url.endsWith('/rpc/log_event'))).includes('@'),'aucun email dans le journal');
});
