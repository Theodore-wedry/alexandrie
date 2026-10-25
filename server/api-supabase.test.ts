import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, randomUUID, sign} from 'node:crypto';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi, type LlmClient} from './api.ts';
import {hashAdminPassword} from './auth.ts';
import {createStore} from './store.ts';
import {createSupabase} from './supabase.ts';
import {createDataStore} from './supabase-store.ts';

/**
 * Mode Supabase de l'API, de bout en bout, contre un faux Supabase en mémoire (aucun réseau, aucun crédit) :
 * jetons ES256 réels, quota de 4 requêtes, une seule requête en cours, remboursement, historique, RGPD.
 */
const URL_='https://faux.supabase.co';
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const jwk={...publicKey.export({format:'jwk'}),kid:'k1',alg:'ES256'};
const b64=(o:unknown)=>Buffer.from(JSON.stringify(o)).toString('base64url');
function accessToken(sub:string,email:string){
  const head=`${b64({alg:'ES256',kid:'k1',typ:'JWT'})}.${b64({sub,email,role:'authenticated',aud:'authenticated',iss:`${URL_}/auth/v1`,exp:Math.floor(Date.now()/1000)+3600})}`;
  return `${head}.${sign('sha256',Buffer.from(head),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')}`;
}

type Profile={id:string,email:string,name:string,role:'student'|'admin',status:'active'|'suspended'|'disabled',admin:boolean};
function fakeSupabase(){
  const users=new Map<string,Profile&{password:string}>();
  const used=new Map<string,number>();
  const omUsed=new Map<string,number>();
  const workspace=new Map<string,Map<string,{user:string,row:Record<string,unknown>}>>(['openmind_projects','openmind_threads','code_reviews'].map(t=>[t,new Map()]));
  const requests=new Map<number,{user:string,status:string,refund?:boolean,cost?:number,model?:string,bucket?:'daily'|'openmind'}>();
  const conversations=new Map<string,{user:string,body:Record<string,unknown>}>();
  const refresh=new Map<string,string>();
  const calls:string[]=[];
  const logs:{request:number,user:string,status:string,prompt:string,response:string}[]=[];
  const banned=new Set<string>();
  let nextId=1;
  const limit=(p:Profile)=>p.role==='admin'?null:4;
  const quota=(id:string)=>{const p=users.get(id)!,l=limit(p),u=used.get(id)??0,o=omUsed.get(id)??0;return {limit:l,used:u,remaining:l===null?null:Math.max(0,l-u),resetAt:'2026-10-14T22:00:00Z',openmind:l===null?null:{limit:4,used:o,remaining:Math.max(0,4-o)}}};
  const context=(id:string)=>{const p=users.get(id);return p?{user:{id:p.id,email:p.email,name:p.name,role:p.role,status:p.status},quota:quota(id)}:null};
  const session=(p:Profile)=>{const rt=randomUUID();refresh.set(rt,p.id);return {access_token:accessToken(p.id,p.email),refresh_token:rt,expires_in:3600,user:{id:p.id,email:p.email}}};
  const tokenUser=(h:Record<string,string>)=>{
    const t=h.Authorization?.replace('Bearer ','')??'';
    try{return JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString()).sub as string}catch{return ''}
  };
  const json=(body:unknown,status=200)=>new Response(body===undefined?'':JSON.stringify(body),{status});

  const f=(async(input:string|URL|Request,init?:RequestInit)=>{
    const url=new URL(String(input)),path=url.pathname,h=(init?.headers??{}) as Record<string,string>;
    const body=init?.body?JSON.parse(String(init.body)):{};
    const service=h.apikey==='sb_secret_x';
    calls.push(`${init?.method??'GET'} ${path}${url.search}`);
    if(path==='/auth/v1/.well-known/jwks.json')return json({keys:[jwk]});
    if(path==='/auth/v1/signup'){
      if([...users.values()].some(u=>u.email===body.email))return json({code:422,error_code:'user_already_exists',msg:'exists'},422);
      const p={id:randomUUID(),email:body.email,name:body.data?.display_name??'',role:'student' as const,status:'active' as const,admin:false,password:body.password};
      users.set(p.id,p);return json(session(p));
    }
    if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='password'){
      const p=[...users.values()].find(u=>u.email===body.email&&u.password===body.password);
      if(p&&banned.has(p.id))return json({code:400,error_code:'user_banned',msg:'User is banned'},400);
      return p?json(session(p)):json({code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'},400);
    }
    if(path==='/auth/v1/logout')return json(undefined,204);
    if(path==='/auth/v1/admin/users'&&init?.method==='POST'&&service){
      if([...users.values()].some(u=>u.email===body.email))return json({code:422,error_code:'email_exists',msg:'exists'},422);
      const admin=body.app_metadata?.alexandrie_admin===true;
      const p={id:randomUUID(),email:body.email,name:body.user_metadata?.display_name??'',role:admin?'admin' as const:'student' as const,status:'active' as const,admin,password:body.password};
      users.set(p.id,p);return json({id:p.id});
    }
    if(path.startsWith('/auth/v1/admin/users/')&&init?.method==='PUT'&&service){
      const id=path.split('/').pop()!;if(body.ban_duration==='none')banned.delete(id);else banned.add(id);return json({id});
    }
    if(path.startsWith('/auth/v1/admin/users/')&&init?.method==='DELETE'&&service){users.delete(path.split('/').pop()!);return json({})}
    if(path.startsWith('/rest/v1/rpc/')){
      const fn=path.slice('/rest/v1/rpc/'.length);
      const serviceOnly=['sync_auth_config','after_sign_in','user_context','ai_route_context','ai_begin','ai_finish','log_event','get_settings'];
      if(serviceOnly.includes(fn)&&!service)return json({code:'42501',message:'permission denied'},403);
      switch(fn){
        case 'sync_auth_config':case 'log_event':return json(null);
        case 'after_sign_in':case 'user_context':return json(context(body.p_user));
        case 'get_settings':return json({dailyLimit:4,adminUnlimited:true,budgetEur:5,eurPerUsd:.95});
        case 'ai_route_context':return json({spentUsd:0,reservedUsd:0,opusSpentUsd:0,opusReservedUsd:0,opusRequests:0,totalRequests:0,byTierUsd:{haiku:0,sonnet:0,opus:0},previousTier:null,busy:[...requests.values()].some(r=>r.user===body.p_user&&r.status==='pending')});
        case 'ai_begin':{
          const p=users.get(body.p_user)!;
          if([...requests.values()].some(r=>r.user===p.id&&r.status==='pending'))return json({ok:false,code:'busy',quota:quota(p.id)});
          const q=quota(p.id),bucket=['alma','review'].includes(body.p_kind)&&q.openmind?'openmind':'daily';
          if(bucket==='openmind'&&q.openmind!.remaining<=0)return json({ok:false,code:'openmind_quota',quota:q});
          if(bucket==='daily'&&q.remaining!==null&&q.remaining<=0)return json({ok:false,code:'quota',quota:q});
          const counter=bucket==='openmind'?omUsed:used;
          counter.set(p.id,(counter.get(p.id)??0)+1);
          const id=nextId++;requests.set(id,{user:p.id,status:'pending',bucket});
          return json({ok:true,requestId:id,quota:quota(p.id)});
        }
        case 'ai_finish':{
          const r=requests.get(body.p_request)!;
          Object.assign(r,{status:body.p_status,refund:body.p_refund,cost:body.p_cost_usd,model:body.p_model});
          if(body.p_refund){const counter=r.bucket==='openmind'?omUsed:used;counter.set(r.user,(counter.get(r.user)??1)-1)}
          return json(quota(r.user));
        }
        case 'save_conversation':{
          const uid=tokenUser(h),id=body.p.id,existing=conversations.get(id);
          if(existing&&existing.user!==uid)return json({code:'42501',message:'new row violates row-level security policy'},403);
          conversations.set(id,{user:uid,body:body.p});return json({id});
        }
        case 'log_request_content':logs.push({request:body.p_request,user:body.p_user,status:body.p_status,prompt:body.p_prompt,response:body.p_response});return json(null);
        case 'delete_my_conversations':{const uid=tokenUser(h);let n=0;for(const [k,c] of conversations)if(c.user===uid){conversations.delete(k);n++}return json(n)}
        case 'export_my_data':{const uid=tokenUser(h);return json({profile:{email:users.get(uid)?.email},conversations:[...conversations.values()].filter(c=>c.user===uid).map(c=>c.body)})}
      }
    }
    const table=workspace.get(path.slice('/rest/v1/'.length));
    if(table){
      // RLS simulée : chacun ne voit et ne modifie que ses lignes.
      const uid=tokenUser(h);
      if(!uid)return json({code:'42501',message:'permission denied'},403);
      if(init?.method==='POST'){
        const existing=table.get(body.id);
        if(existing&&existing.user!==uid)return json({code:'42501',message:'new row violates row-level security policy'},403);
        table.set(body.id,{user:uid,row:body});return json(undefined,201);
      }
      if(init?.method==='DELETE'){const id=url.searchParams.get('id')!.replace('eq.','');const r=table.get(id);if(r?.user===uid){table.delete(id);return json([{id}])}return json([])}
      return json([...table.values()].filter(r=>r.user===uid).map(r=>r.row));
    }
    if(path==='/rest/v1/profiles'&&service){
      const email=url.searchParams.get('email')?.replace('eq.','');
      return json([...users.values()].filter(u=>u.email===email).map(u=>({id:u.id})));
    }
    if(path==='/rest/v1/conversations'){
      const uid=tokenUser(h);
      if(init?.method==='DELETE'){const id=url.searchParams.get('id')!.replace('eq.','');const c=conversations.get(id);if(c?.user===uid){conversations.delete(id);return json([{id}])}return json([])}
      return json([...conversations.entries()].filter(([,c])=>c.user===uid).map(([id,c])=>({id,title:c.body.title,pinned:false,project_id:null,created_at:'2026-10-12T10:00:00Z',updated_at:'2026-10-12T10:00:00Z',
        messages:(c.body.messages as {id:string,role:string,text:string}[]).map((m,i)=>({id:m.id,role:m.role,content:m.text,attachments:[],effort:null,status:'done',error:null,feedback:null,seq:i}))})));
    }
    return json({message:'route inconnue '+path},404);
  }) as typeof fetch;
  return {f,users,requests,conversations,used,omUsed,workspace,calls,logs,banned};
}

function fakeLlm(opts:{fail?:boolean}={}):LlmClient{
  return {
    stream:p=>({
      text:(async function*(){if(opts.fail)throw Object.assign(new Error('upstream'),{status:500});yield 'Bonjour, ';yield 'voici la réponse.'})(),
      final:async()=>({model:p.model,stopReason:'end_turn',usage:{input_tokens:1000,output_tokens:500}}),
      abort(){},
    }),
    checkModel:async()=>true,
  };
}

async function setup(o:{fail?:boolean,sb?:ReturnType<typeof fakeSupabase>,adminHash?:string}={}){
  const sb=o.sb??fakeSupabase();
  const db=createDataStore(createSupabase({url:URL_,publishableKey:'sb_publishable_x',secretKey:'sb_secret_x'},sb.f),{adminEmails:['admin@ecole.fr'],schoolDomains:['ecole.fr'],signupCode:''});
  const api=createApi({
    store:createStore(null),db,
    auth:{schoolDomains:['ecole.fr'],admin:{email:'admin@ecole.fr',passwordHash:o.adminHash??await hashAdminPassword('admin-secret-123')}},
    apiKey:()=>'sk-ant-test-SECRET',client:()=>fakeLlm(o),quantx:()=>['wedrytheo'],
  });
  const server:Server=createServer((req,res)=>{api.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const bodies:string[]=[];
  const call=async(path:string,init:{method?:string,body?:unknown,cookie?:string,headers?:Record<string,string>}={})=>{
    const res=await fetch(base+path,{method:init.method??(init.body?'POST':'GET'),headers:{'Content-Type':'application/json',...(init.cookie?{Cookie:init.cookie}:{}),...init.headers},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    bodies.push(text+JSON.stringify([...res.headers]));
    const cookies=res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
    return {status:res.status,text,json:()=>JSON.parse(text),headers:res.headers,cookies};
  };
  const ask=(cookie:string,text:string,conversationId='0b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a')=>call('/api/chat',{cookie,body:{conversationId,effort:'moyen',messages:[{role:'user',content:text}]}});
  return {sb,call,ask,bodies,close:()=>new Promise(r=>server.close(r))};
}

test('Supabase : inscription, cookies HttpOnly, session reconnue', async()=>{
  const t=await setup();
  assert.equal((await t.call('/api/status')).json().history,true);
  assert.equal((await t.call('/api/auth/signup',{body:{email:'x@gmail.com',password:'motdepasse123'}})).status,403);
  assert.equal((await t.call('/api/auth/signup',{body:{email:'admin@ecole.fr',password:'motdepasse123'}})).status,403,'adresse admin refusée');
  const r=await t.call('/api/auth/signup',{body:{email:'Lea@ecole.fr',password:'motdepasse123',name:'Léa'}});
  assert.equal(r.status,201,r.text);
  for(const c of r.headers.getSetCookie()){assert.match(c,/HttpOnly/);assert.match(c,/SameSite=Lax/)}
  const me=await t.call('/api/auth/me',{cookie:r.cookies});
  assert.equal(me.json().user.email,'lea@ecole.fr');
  assert.equal(me.json().quota.remaining,4);
  // Compte créé confirmé par le serveur, sans email de confirmation : rôle étudiant, nom conservé.
  assert.equal(me.json().user.role,'student');assert.equal(me.json().user.name,'Léa');
  assert.ok(!t.sb.calls.some(c=>c.includes('/auth/v1/signup')),'aucun email de confirmation demandé');
  assert.equal((await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}})).status,409,'doublon refusé');
  assert.equal((await t.call('/api/auth/login',{body:{email:'lea@ecole.fr',password:'faux-mdp-123'}})).status,401);
  const login=await t.call('/api/auth/login',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  assert.equal(login.status,200);assert.equal(login.json().user.role,'student');
  await t.close();
});

test('Supabase : quota de 4 réservé en base, 5e requête refusée, remise affichée', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  for(let i=4;i>=1;i--){
    const r=await t.ask(cookies,'Explique la photosynthèse');
    assert.equal(r.status,200,r.text);
    assert.equal(r.text,'Bonjour, voici la réponse.');
    assert.equal(r.headers.get('x-quota-remaining'),String(i-1));
  }
  const blocked=await t.ask(cookies,'Encore une');
  assert.equal(blocked.status,429);assert.equal(blocked.json().code,'quota');
  // Coût réel enregistré, jamais renvoyé à l'étudiant.
  const done=[...t.sb.requests.values()].filter(r=>r.status==='success');
  assert.equal(done.length,4);assert.ok(done.every(r=>(r.cost??0)>0&&r.model?.startsWith('claude-')));
  for(const b of t.bodies)assert.ok(!/claude-|sk-ant|sb_secret|cost/i.test(b),'fuite dans une réponse : '+b.slice(0,120));
  await t.close();
});

test('Supabase : échec avant toute réponse remboursé', async()=>{
  const t=await setup({fail:true});
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  const r=await t.ask(cookies,'Bonjour');
  assert.equal(r.status,502);
  const req=[...t.sb.requests.values()][0];
  assert.equal(req.status,'error');assert.equal(req.refund,true);
  assert.equal((await t.call('/api/auth/me',{cookie:cookies})).json().quota.remaining,4);
  await t.close();
});

test('Supabase : une seule requête en cours par étudiant', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  const userId=(await t.call('/api/auth/me',{cookie:cookies})).json().user.id;
  t.sb.requests.set(999,{user:userId,status:'pending'});
  const r=await t.ask(cookies,'Bonjour');
  assert.equal(r.status,429);assert.equal(r.json().code,'busy');
  await t.close();
});

test('Supabase : historique privé, restauré à la reconnexion, suppression', async()=>{
  const t=await setup();
  const a=(await t.call('/api/auth/signup',{body:{email:'a@ecole.fr',password:'motdepasse123'}})).cookies;
  const b=(await t.call('/api/auth/signup',{body:{email:'b@ecole.fr',password:'motdepasse123'}})).cookies;
  const id='1b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a';
  const conv={title:'Maths',messages:[{id:'2b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a',role:'user',text:'Q',attachments:[{name:'a.png',type:'image/png',url:'data:image/png;base64,AAAA'}]}]};
  assert.equal((await t.call(`/api/conversations/${id}`,{method:'PUT',cookie:a,body:conv})).status,200);
  assert.ok(!JSON.stringify(t.sb.conversations.get(id)).includes('base64'),'aperçu d’image non stocké');
  // B ne voit pas la conversation de A et ne peut pas l'écraser.
  assert.equal((await t.call('/api/conversations',{cookie:b})).json().conversations.length,0);
  assert.equal((await t.call(`/api/conversations/${id}`,{method:'PUT',cookie:b,body:{title:'piraté',messages:[]}})).status,403);
  // Reconnexion de A : l'historique revient.
  const again=(await t.call('/api/auth/login',{body:{email:'a@ecole.fr',password:'motdepasse123'}})).cookies;
  const list=(await t.call('/api/conversations',{cookie:again})).json().conversations;
  assert.equal(list.length,1);assert.equal(list[0].title,'Maths');assert.equal(list[0].messages[0].text,'Q');
  assert.equal((await t.call(`/api/conversations/${id}`,{method:'DELETE',cookie:again})).json().deleted,1);
  assert.equal((await t.call('/api/conversations',{cookie:again})).json().conversations.length,0);
  assert.equal((await t.call('/api/conversations')).status,401);
  await t.close();
});

test('Supabase : export RGPD, et suppression du compte seulement avec le mot de passe', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  const exp=await t.call('/api/account/export',{cookie:cookies});
  assert.equal(exp.json().profile.email,'lea@ecole.fr');
  assert.match(exp.headers.get('content-disposition')??'',/attachment/);
  assert.equal((await t.call('/api/account',{method:'DELETE',cookie:cookies,body:{password:'mauvais'}})).status,401);
  assert.equal(t.sb.users.size,1);
  assert.equal((await t.call('/api/account',{method:'DELETE',cookie:cookies,body:{password:'motdepasse123'}})).status,200);
  assert.equal(t.sb.users.size,0);
  await t.close();
});

test('Supabase : admin connecté par .env.local, compte interne créé, illimité', async()=>{
  const t=await setup();
  assert.equal((await t.call('/api/auth/login',{body:{email:'admin@ecole.fr',password:'mauvais-mdp'}})).status,401);
  assert.ok(t.sb.calls.includes('POST /rest/v1/rpc/log_event'),'échec admin journalisé en base');
  const r=await t.call('/api/auth/login',{body:{email:'admin@ecole.fr',password:'admin-secret-123'}});
  assert.equal(r.status,200,r.text);
  assert.equal(r.json().user.role,'admin');assert.equal(r.json().quota.limit,null);
  assert.ok(t.sb.calls.some(c=>c==='POST /auth/v1/admin/users'),'compte interne créé');
  assert.ok(!t.sb.calls.some(c=>c.startsWith('POST /auth/v1/token')),'jamais via Supabase Auth');
  for(let i=0;i<6;i++)assert.equal((await t.ask(r.cookies,'Bonjour')).status,200);
  // Son historique reste dans son navigateur (pas de session Supabase).
  assert.equal((await t.call('/api/conversations',{cookie:r.cookies})).status,409);
  await t.close();
});

test('Supabase : QuantX réservé à l’admin, refusé avant toute réservation', async()=>{
  const t=await setup();
  const body={conversationId:'0b9f8a8e-5f8e-4a43-9d7e-0d6a0c1c2b3a',effort:'moyen',mode:'quantx-ask',messages:[{role:'user',content:'Pourquoi NVDA monte ?'}]};
  // Autre adresse IP : le frein aux inscriptions en série est partagé par tous les tests du fichier.
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'marc@ecole.fr',password:'motdepasse123'},headers:{'X-Forwarded-For':'203.0.113.7'}});
  const refused=await t.call('/api/chat',{cookie:cookies,body});
  assert.equal(refused.status,403);assert.equal(refused.json().code,'forbidden');
  assert.ok(!t.sb.calls.includes('POST /rest/v1/rpc/ai_begin'),'aucune réservation pour un non-admin');
  const admin=await t.call('/api/auth/login',{body:{email:'admin@ecole.fr',password:'admin-secret-123'}});
  const ok=await t.call('/api/chat',{cookie:admin.cookies,body});
  assert.equal(ok.status,200,ok.text);
  assert.ok(t.sb.calls.includes('POST /rest/v1/rpc/ai_begin'),'coût réservé et suivi comme toute requête');
  assert.equal((await t.call('/api/quantx/access',{cookie:cookies})).json().allowed,false);
  assert.equal((await t.call('/api/quantx/access',{cookie:admin.cookies})).json().allowed,true);
  const theo=await t.call('/api/auth/signup',{body:{email:'wedrytheo@ecole.fr',password:'motdepasse123'},headers:{'X-Forwarded-For':'203.0.113.8'}});
  assert.equal((await t.call('/api/quantx/access',{cookie:theo.cookies})).json().allowed,true,'compte listé dans QUANTX_ACCOUNTS');
  assert.equal((await t.call('/api/chat',{cookie:theo.cookies,body})).status,200);
  await t.close();
});

test('Supabase : session admin signée, valable sur une autre instance, invalidée si le mot de passe change', async()=>{
  const hash=await hashAdminPassword('admin-secret-123');
  const sb=fakeSupabase();
  const one=await setup({sb,adminHash:hash});
  const r=await one.call('/api/auth/login',{body:{email:'admin@ecole.fr',password:'admin-secret-123'}});
  assert.equal(r.status,200);
  assert.match(r.headers.getSetCookie().join(),/HttpOnly/);
  // Autre instance (ex. une autre fonction Vercel), même configuration : la session est reconnue.
  const two=await setup({sb,adminHash:hash});
  assert.equal((await two.call('/api/auth/me',{cookie:r.cookies})).json().user.role,'admin');
  // Signature falsifiée ou mot de passe changé : plus de session.
  const forged=r.cookies.replace(/\.[^.;]+$/,'.AAAA');
  assert.equal((await two.call('/api/auth/me',{cookie:forged})).json().user,null);
  const three=await setup({sb,adminHash:await hashAdminPassword('nouveau-mdp-456')});
  assert.equal((await three.call('/api/auth/me',{cookie:r.cookies})).json().user,null);
  await Promise.all([one.close(),two.close(),three.close()]);
});

test('Supabase : chaque demande est enregistrée pour l’administrateur (texte, réponse, statut)', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  assert.equal((await t.ask(cookies,'Explique la photosynthèse')).status,200);
  assert.equal(t.sb.logs.length,1);
  assert.deepEqual({prompt:t.sb.logs[0].prompt,response:t.sb.logs[0].response,status:t.sb.logs[0].status},{prompt:'Explique la photosynthèse',response:'Bonjour, voici la réponse.',status:'success'});
  await t.close();
});

test('Supabase : compte banni, session coupée, requêtes et connexion refusées avec un message clair', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  const p=[...t.sb.users.values()].find(u=>u.email==='lea@ecole.fr')!;
  p.status='suspended';t.sb.banned.add(p.id);
  const chat=await t.ask(cookies,'Bonjour');
  assert.equal(chat.status,403);assert.match(chat.json().error,/Ton compte a été suspendu/);
  const hist=await t.call('/api/conversations',{cookie:cookies});
  assert.equal(hist.status,403);
  assert.ok(hist.headers.getSetCookie().some(c=>/alx_at=;/.test(c)),'cookies de session effacés');
  assert.equal((await t.call('/api/auth/me',{cookie:cookies})).json().user,null);
  const login=await t.call('/api/auth/login',{body:{email:'lea@ecole.fr',password:'motdepasse123'}});
  assert.equal(login.status,403);assert.match(login.json().error,/Ton compte a été suspendu/);
  // Débanni : tout revient.
  p.status='active';t.sb.banned.delete(p.id);
  assert.equal((await t.call('/api/auth/login',{body:{email:'lea@ecole.fr',password:'motdepasse123'}})).status,200);
  await t.close();
});

test('Supabase : mode guidé (Alex 2) et revues comptés à part (4/jour), refus clair, remboursement', async()=>{
  const t=await setup();
  const {cookies}=await t.call('/api/auth/signup',{body:{email:'alma@ecole.fr',password:'motdepasse123'},headers:{'x-forwarded-for':'10.0.0.1'}});
  const alma=(mode:string)=>t.call('/api/chat',{cookie:cookies,body:{conversationId:randomUUID(),effort:'moyen',mode,messages:[{role:'user',content:'Mon site de foot'}]}});
  for(const mode of ['alma','review','alma','alma'])assert.equal((await alma(mode)).status,200);
  const blocked=await alma('alma');
  assert.equal(blocked.status,429);assert.equal(blocked.json().code,'openmind_quota');
  assert.match(blocked.json().error,/BASIC/);
  assert.equal(t.sb.used.get([...t.sb.users.keys()][0])??0,0,'quota du chat intact');
  assert.equal((await t.ask(cookies,'Une question de chat')).status,200);
  assert.deepEqual((await t.call('/api/openmind/access',{cookie:cookies})).json().alma,{limit:4,used:4,remaining:0});
  // Mode Normal : plan Gratuit côté serveur, refusé pour tous les comptes avant tout appel au modèle.
  assert.equal((await t.call('/api/openmind/access',{cookie:cookies})).json().unlocked,false);
  const normal=await alma('openmind');
  assert.equal(normal.status,402);assert.equal(normal.json().code,'payment_required');
  await t.close();
});

test('Supabase : espace OpenMind privé (projets, conversations, revues), validé par le serveur', async()=>{
  const t=await setup();
  const a=(await t.call('/api/auth/signup',{body:{email:'projets@ecole.fr',password:'motdepasse123'},headers:{'x-forwarded-for':'10.0.0.2'}})).cookies;
  const b=(await t.call('/api/auth/signup',{body:{email:'tom@ecole.fr',password:'motdepasse123'},headers:{'x-forwarded-for':'10.0.0.3'}})).cookies;
  const pid=randomUUID(),tid=randomUUID(),rid=randomUUID();
  assert.equal((await t.call(`/api/openmind/projects/${pid}`,{method:'PUT',cookie:a,body:{name:'Mon site',created:1,updated:1}})).status,200);
  assert.equal((await t.call(`/api/openmind/projects/${randomUUID()}`,{method:'PUT',cookie:a,body:{name:'  '}})).status,400,'nom vide refusé');
  assert.equal((await t.call(`/api/openmind/threads/${tid}`,{method:'PUT',cookie:a,body:{projectId:pid,title:'Accueil',mode:'alma',messages:[{id:'m1',role:'user',text:'Salut',images:['images/a.jpg']}]}})).status,200);
  assert.equal((await t.call(`/api/openmind/reviews/${rid}`,{method:'PUT',cookie:a,body:{projectId:pid,original:'<p>x',corrected:'<p>x</p>',corrections:[{lines:'1',problem:'p',fix:'f',why:'w'}]}})).status,200);
  assert.equal((await t.call(`/api/openmind/reviews/${randomUUID()}`,{method:'PUT',cookie:a,body:{projectId:pid,original:''}})).status,400,'revue sans code refusée');
  const ws=(await t.call('/api/openmind/workspace',{cookie:a})).json();
  assert.equal(ws.projects[0].name,'Mon site');
  assert.equal(ws.threads[0].messages[0].images[0],'images/a.jpg');
  assert.equal(ws.reviews[0].corrections[0].why,'w');
  const other=(await t.call('/api/openmind/workspace',{cookie:b})).json();
  assert.deepEqual([other.projects.length,other.threads.length,other.reviews.length],[0,0,0],'un autre compte ne voit rien');
  assert.equal((await t.call(`/api/openmind/projects/${pid}`,{method:'PUT',cookie:b,body:{name:'Volé'}})).status,403,'pas d’écriture chez un autre');
  assert.equal((await t.call(`/api/openmind/projects/${pid}`,{method:'DELETE',cookie:b})).json().deleted,0);
  assert.equal((await t.call(`/api/openmind/projects/${pid}`,{method:'DELETE',cookie:a})).json().deleted,1);
  assert.equal((await t.call('/api/openmind/workspace')).status,401);
  await t.close();
});
