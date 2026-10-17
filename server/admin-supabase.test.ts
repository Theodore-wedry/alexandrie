import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type IncomingMessage, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {HttpError} from './api.ts';
import {analyticsRows, createSupabaseAdmin, snapshotToData} from './admin-supabase.ts';
import {parisDay, type User} from './store.ts';
import type {AdminSnapshot, DataStore} from './supabase-store.ts';

/** Espace Analyse en mode Supabase : admin.ts calcule sur une photographie de la base (ici simulée). */
const today=parisDay(new Date());
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',ADM='33333333-3333-4333-8333-333333333333';
const at=Date.now()-3600_000;

function snapshot():AdminSnapshot{
  return {
    settings:{dailyLimit:4,adminUnlimited:true,budgetEur:5,eurPerUsd:1,haikuEnabled:true,sonnetEnabled:true,opusEnabled:true,defaultTier:'sonnet'} as AdminSnapshot['settings'],
    prefs:{initialBudgetEur:5,activityRetentionDays:365,analyticsRetentionDays:395},
    users:[
      [A,'a@ecole.fr','Alice Martin','student','active',null,at-86_400_000,null,null,null,at],
      [B,'b@ecole.fr','','student','suspended',2,at-86_400_000,'Abus',at,ADM,null],
      [ADM,'admin@ecole.fr','','admin','active',null,at-86_400_000,null,null,null,null],
    ],
    requests:[[today,A,'sonnet',3,3000,1500,0,0,0.06],[today,A,'opus',1,2000,4000,0,0,0.088]],
    usage:[[today,A,4]],
    outcomes:[[today,'sonnet',1,1,2400,3]],
    hourly:[[today,9,4]],
    blocked:[[today,'quota',2]],
    log:[[at,today,A,'sonnet','claude-sonnet-5-5',1000,500,0,0,0.02,1,['cas général'],'ok']],
    events:[[1,at,today,'signup',A,null,null,null,null,null],[2,at,today,'login',A,null,null,null,null,null],[3,at,today,'login_failed',null,null,null,null,null,null],
      [4,at,today,'account_suspended',B,ADM,'Compte étudiant','active','suspended','Abus'],[5,at,today,'data_exported',A,null,null,null,null,null]],
    analytics:[[today,'visits','*',3],[today,'views','/chat',5],[today,'errors','/chat\tjs',1],[today,'perf_sum','/chat',3000],[today,'perf_n','/chat',2]],
    alerts:{'50':null,'80':null,'95':null},
    since:at-86_400_000,analyticsSince:at,
  };
}

test('photographie → structures de admin.ts, sans perte', ()=>{
  const {data,journal}=snapshotToData(snapshot());
  assert.equal(data.totals.requests,4);
  assert.equal(Math.round(data.totals.costUsd*1000),148);
  assert.equal(data.days[today].quota[A],4);
  assert.equal(data.users.find(u=>u.id===B)?.suspended,true);
  assert.equal(data.users.find(u=>u.id===B)?.dailyLimit,2);
  assert.deepEqual(journal.suspensions[B],{at,by:ADM,reason:'Abus'});
  const j=journal.days[today];
  assert.equal(j.failed,2);assert.equal(j.failedBeforeStream,1);assert.equal(j.failedByTier.sonnet,1);
  assert.deepEqual(j.latency.sonnet,{sum:2400,n:3});
  assert.equal(j.hourly[9],4);assert.equal(j.blocked.quota,2);
  assert.deepEqual(j.logins,[A]);assert.equal(j.loginCount,1);assert.equal(j.security.login_failed,1);
  assert.equal(journal.users[A].tiers.opus?.requests,1);assert.deepEqual(journal.users[A].activeDays,[today]);
  assert.equal(j.analytics?.views['/chat'],5);assert.equal(j.analytics?.errors['/chat'].js,1);assert.deepEqual(j.analytics?.perf['/chat'],{sum:3000,n:2,slow:0});
  // Types inconnus de l'interface : gardés en base, pas affichés.
  assert.ok(!journal.events.some(e=>(e.type as string)==='data_exported'));
});

test('audience : compteurs de admin.ts → lignes analytics_daily', ()=>{
  const rows=analyticsRows({visits:2,views:{'/chat':3},devices:{mobile:1},browsers:{},errors:{'/chat':{js:1}},messages:{},perf:{'/chat':{sum:900,n:1,slow:0}},steps:{signup:1}});
  assert.deepEqual(rows,[
    {metric:'visits',key:'*',value:2},{metric:'views',key:'/chat',value:3},{metric:'devices',key:'mobile',value:1},{metric:'steps',key:'signup',value:1},
    {metric:'errors',key:'/chat\tjs',value:1},{metric:'perf_sum',key:'/chat',value:900},{metric:'perf_n',key:'/chat',value:1},
  ]);
});

async function setup(){
  const calls:{fn:string,args:unknown[]}[]=[];
  let snap=snapshot();
  const db={
    admin:{
      snapshot:async()=>{calls.push({fn:'snapshot',args:[]});return snap},
      updateUser:async(...args:unknown[])=>{calls.push({fn:'updateUser',args});snap={...snap,users:snap.users.map(u=>u[0]===args[1]?[u[0],u[1],u[2],u[3],'suspended',u[5],u[6],'Test',Date.now(),ADM,u[10]] as AdminSnapshot['users'][number]:u)};return {}},
      savePreferences:async(...args:unknown[])=>{calls.push({fn:'savePreferences',args});return {...snap.prefs,...(args[1] as object)}},
    },
    journal:{log:async(...args:unknown[])=>{calls.push({fn:'log',args})},bumpAnalytics:async(rows:unknown)=>{calls.push({fn:'bump',args:[rows]})}},
    ensureAdmin:async()=>({user:{id:ADM,email:'admin@ecole.fr',name:'',role:'admin',status:'active'},quota:{limit:null,used:0,remaining:null,resetAt:''}}),
  } as unknown as DataStore;
  const adminUser:User={id:'local-admin',email:'admin@ecole.fr',name:'',role:'admin',passwordHash:'',salt:'',createdAt:0};
  const isAdmin=(req:IncomingMessage)=>String(req.headers.cookie??'').includes('admin=1');
  const bridge=createSupabaseAdmin({db,adminEmail:'admin@ecole.fr',userFrom:req=>isAdmin(req)?adminUser:null,
    requireAdmin:req=>{if(!isAdmin(req))throw new HttpError(401,'auth','Connecte-toi pour continuer.');return adminUser}});
  const server:Server=createServer((req,res)=>{bridge.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call=async(path:string,init:{method?:string,body?:unknown,admin?:boolean}={})=>{
    const res=await fetch(base+path,{method:init.method??'GET',headers:{'Content-Type':'application/json',Origin:base,...(init.admin!==false?{Cookie:'admin=1'}:{})},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    return {status:res.status,json:()=>JSON.parse(text),text};
  };
  return {calls,call,close:()=>new Promise(r=>server.close(r))};
}

test('écrans calculés par admin.ts sur les données de la base', async()=>{
  const t=await setup();
  const o=(await t.call(`/api/admin/overview?from=${today}&to=${today}`)).json();
  assert.equal(o.users.total,2,'étudiants uniquement');
  assert.equal(o.requests.today,4);
  assert.ok(o.cost.todayEur>0.14&&o.cost.todayEur<0.15);
  const users=(await t.call('/api/admin/users')).json().users;
  assert.equal(users.find((u:{id:string})=>u.id===B).status,'suspended');
  const journal=(await t.call('/api/admin/journal')).json();
  assert.ok(journal.events.some((e:{type:string,before:string}) =>e.type==='account_suspended'&&e.before==='active'));
  assert.equal((await t.call(`/api/admin/activity?from=${today}&to=${today}`)).status,200);
  assert.equal((await t.call(`/api/admin/analytics?from=${today}&to=${today}`)).json().views,5);
  assert.ok(t.calls.filter(c=>c.fn==='snapshot').length>=5,'données relues à chaque requête');
  await t.close();
});

test('accès refusé journalisé en base, aucune donnée lue', async()=>{
  const t=await setup();
  assert.equal((await t.call('/api/admin/overview',{admin:false})).status,401);
  assert.ok(!t.calls.some(c=>c.fn==='snapshot'));
  await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(t.calls.find(c=>c.fn==='log')?.args[0],'admin_denied');
  await t.close();
});

test('écritures admin en base : statut avec motif, préférences validées', async()=>{
  const t=await setup();
  const bad=await t.call(`/api/admin/users/${A}`,{method:'PATCH',body:{dailyLimit:2.5}});
  assert.equal(bad.status,400);
  const r=await t.call(`/api/admin/users/${A}`,{method:'PATCH',body:{status:'suspended',reason:'Test'}});
  assert.equal(r.status,200,r.text);
  assert.equal(r.json().status,'suspended');
  const upd=t.calls.find(c=>c.fn==='updateUser')!;
  assert.deepEqual(upd.args,[null,A,{status:'suspended',reason:'Test'},ADM]);
  assert.equal((await t.call('/api/admin/preferences',{method:'PUT',body:{analyticsRetentionDays:500}})).status,400,'13 mois maximum');
  const p=await t.call('/api/admin/preferences',{method:'PUT',body:{initialBudgetEur:12.345}});
  assert.equal(p.json().initialBudgetEur,12.35);
  await t.close();
});

test('mesure d’audience validée par admin.ts puis versée en base', async()=>{
  const t=await setup();
  const r=await t.call('/api/metrics',{method:'POST',admin:false,body:{events:[{t:'view',path:'/chat',first:true,device:'mobile',browser:'firefox'},{t:'view',path:'/../../etc'}]}});
  assert.equal(r.status,204);
  const rows=t.calls.find(c=>c.fn==='bump')?.args[0] as {metric:string,key:string}[];
  assert.ok(rows.some(x=>x.metric==='views'&&x.key==='/chat'));
  assert.ok(rows.some(x=>x.metric==='visits'));
  assert.ok(!rows.some(x=>x.key.includes('etc')),'chemins hors liste blanche ignorés');
  await t.close();
});
