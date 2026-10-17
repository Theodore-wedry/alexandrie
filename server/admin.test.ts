import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi, type LlmClient} from './api.ts';
import {createAdmin, createJournal} from './admin.ts';
import {createStore} from './store.ts';
import {hashAdminPassword} from './auth.ts';

const ADMIN_PASSWORD='mot-de-passe-admin-42';

/** Faux client : aucune requête réelle, aucun crédit dépensé. */
function fakeClient(opts:{fail?:boolean}={}):LlmClient{
  return {
    stream(params){
      return {
        text:(async function*(){
          if(opts.fail)throw Object.assign(new Error('upstream'),{status:500});
          yield 'Bonjour, ';yield 'voici la réponse.';
        })(),
        final:async()=>({model:params.model,stopReason:'end_turn',usage:{input_tokens:1000,output_tokens:500}}),
        abort(){},
      };
    },
    checkModel:async()=>true,
  };
}

async function setup(o:{fail?:boolean}={}){
  const store=createStore(null);
  const journal=createJournal(null);
  const api=createApi({
    store,
    auth:{schoolDomains:[],admin:{email:'admin@ecole.fr',passwordHash:await hashAdminPassword(ADMIN_PASSWORD)}},
    apiKey:()=>'sk-ant-test',
    client:()=>fakeClient(o),
  });
  const admin=createAdmin({store,journal,userFrom:api.userFrom,requireAdmin:api.requireAdmin,quotaFor:api.quotaFor});
  // Même ordre que server/claude.ts : routes admin, puis l’API.
  const server:Server=createServer(async(req,res)=>{
    if(await admin.handle(req,res))return;
    if(!await api.handle(req,res)){res.statusCode=404;res.end()}
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call=async(path:string,init:{method?:string,body?:unknown,cookie?:string,origin?:string|null}={})=>{
    const method=init.method??(init.body?'POST':'GET');
    const origin=init.origin===undefined?base:init.origin;
    const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(init.cookie?{Cookie:init.cookie}:{}),...(origin&&method!=='GET'?{Origin:origin}:{})},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    return {status:res.status,text,json:()=>JSON.parse(text)};
  };
  // L’admin se connecte avec les identifiants de .env.local ; les étudiants s’inscrivent normalement.
  const account=async(email:string,name='')=>{
    const admin=email==='admin@ecole.fr';
    const res=await fetch(base+(admin?'/api/auth/login':'/api/auth/signup'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(admin?{email,password:ADMIN_PASSWORD}:{email,password:'motdepasse123',name})});
    assert.equal(res.status,admin?200:201);
    return res.headers.get('set-cookie')!.split(';')[0];
  };
  const ask=(cookie:string,text='Aide-moi à rédiger mon introduction')=>call('/api/chat',{cookie,body:{conversationId:'c1',effort:'moyen',messages:[{role:'user',content:text}],personalization:{tone:'neutre'}}});
  const settle=()=>new Promise(r=>setTimeout(r,20));
  return {store,journal,call,account,ask,settle,close:()=>new Promise(r=>server.close(r))};
}

const ROUTES=['/api/admin/overview','/api/admin/users','/api/admin/ai','/api/admin/budget','/api/admin/limits','/api/admin/activity','/api/admin/signups','/api/admin/analytics','/api/admin/security','/api/admin/journal','/api/admin/preferences','/api/admin/export?dataset=overview'];

test('admin : chaque route est refusée sans compte et pour un étudiant', async()=>{
  const t=await setup();
  const student=await t.account('eleve@ecole.fr');
  for(const path of ROUTES){
    assert.equal((await t.call(path)).status,401,path);
    assert.equal((await t.call(path,{cookie:student})).status,403,path);
  }
  const victim=t.store.data.users[0].id;
  assert.equal((await t.call(`/api/admin/users/${victim}`,{cookie:student})).status,403);
  assert.equal((await t.call(`/api/admin/users/${victim}`,{method:'PATCH',cookie:student,body:{dailyLimit:999}})).status,403);
  assert.equal(t.store.data.users[0].dailyLimit,undefined);
  await t.close();
});

test('admin : aucune route ne permet de changer le rôle', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  await t.account('eleve@ecole.fr');
  const id=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.id;
  await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{role:'admin'}});
  assert.equal(t.store.data.users.find(u=>u.id===id)!.role,'student');
  await t.close();
});

test('admin : tableau de bord calculé à partir des vraies requêtes', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr','Léa');
  assert.equal((await t.ask(student)).status,200);
  assert.equal((await t.ask(student)).status,200);
  await t.settle();
  const o=(await t.call('/api/admin/overview',{cookie:admin})).json();
  assert.equal(o.users.total,1);// seuls les étudiants sont comptés
  assert.equal(o.users.newToday,1);
  assert.equal(o.users.activeToday,1);// seuls les étudiants comptent : l’admin connecté n’est pas inclus
  assert.equal(o.requests.total,2);
  assert.equal(o.requests.today,2);
  assert.ok(o.cost.totalEur>0);
  assert.equal(o.hourly.reduce((a:number,b:number)=>a+b,0),2);
  const ai=(await t.call('/api/admin/ai',{cookie:admin})).json();
  assert.equal(ai.totals.requests,2);
  assert.equal(ai.topUsers[0].requests,2);
  assert.ok(ai.byModel.some((m:{requests:number,avgLatencyMs:number|null})=>m.requests>0&&m.avgLatencyMs!==null));
  await t.close();
});

test('admin : suspendre coupe l’accès tout de suite, réactiver le rend', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  const id=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.id;
  // Sans Origin : refusé (protection CSRF).
  assert.equal((await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{status:'suspended'},origin:null})).status,403);
  assert.equal((await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{status:'suspended'},origin:'https://evil.example'})).status,403);
  const r=await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{status:'suspended'}});
  assert.equal(r.json().status,'suspended');
  assert.notEqual((await t.ask(student)).status,200);
  assert.equal((await t.call('/api/auth/login',{body:{email:'eleve@ecole.fr',password:'motdepasse123'}})).status,403);
  await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{status:'active'}});
  assert.equal((await t.call('/api/auth/login',{body:{email:'eleve@ecole.fr',password:'motdepasse123'}})).status,200);
  // Un administrateur ne peut pas se suspendre lui-même.
  const self=t.store.data.users.find(u=>u.role==='admin')!.id;
  assert.equal((await t.call(`/api/admin/users/${self}`,{method:'PATCH',cookie:admin,body:{status:'suspended'}})).status,400);
  await t.settle();
  const types=(await t.call('/api/admin/journal',{cookie:admin})).json().events.map((e:{type:string})=>e.type);
  assert.ok(types.includes('account_suspended')&&types.includes('account_reactivated'));
  await t.close();
});

test('admin : quota individuel appliqué côté serveur', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  const id=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.id;
  assert.equal((await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{dailyLimit:1.5}})).status,400);
  assert.equal((await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{dailyLimit:1}})).json().dailyLimit,1);
  assert.equal((await t.ask(student)).status,200);
  const blocked=await t.ask(student);
  assert.equal(blocked.status,429);
  await t.settle();
  const limits=(await t.call('/api/admin/limits',{cookie:admin})).json();
  assert.deepEqual(limits.overrides.map((o:{dailyLimit:number})=>o.dailyLimit),[1]);
  assert.equal(limits.reachedToday.length,1);
  assert.equal(limits.blocked.today,1);
  assert.equal(limits.blocked.byReason.quota,1);
  await t.close();
});

test('admin : échecs comptés, alertes budgétaires à 50 / 80 / 95 %', async()=>{
  const t=await setup({fail:true});
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  assert.equal((await t.ask(student)).status,502);
  await t.settle();
  assert.equal((await t.call('/api/admin/overview',{cookie:admin})).json().requests.failed,1);
  // Budget initial très bas : les trois seuils sont franchis.
  t.store.data.totals.costUsd=0.9;
  await t.call('/api/admin/preferences',{method:'PUT',cookie:admin,body:{initialBudgetEur:1}});
  const b=(await t.call('/api/admin/budget',{cookie:admin})).json();
  assert.deepEqual(b.alerts.map((a:{reached:boolean})=>a.reached),[true,true,false]);// 0,855 € sur 1 € (taux 0,95)
  const alerts=t.journal.data.events.filter(e=>e.type==='budget_alert');
  assert.equal(alerts.length,2);
  // Une alerte n’est signalée qu’une fois.
  await t.call('/api/admin/budget',{cookie:admin});
  assert.equal(t.journal.data.events.filter(e=>e.type==='budget_alert').length,2);
  await t.close();
});

test('admin : aucune donnée privée dans les réponses ni dans le journal', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  await t.ask(student,'Mon secret très personnel : je déteste les maths');
  await t.settle();
  const id=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.id;
  const bodies=[...await Promise.all(ROUTES.map(p=>t.call(p,{cookie:admin}).then(r=>r.text))),(await t.call(`/api/admin/users/${id}`,{cookie:admin})).text,JSON.stringify(t.journal.data)];
  for(const b of bodies){
    assert.ok(!b.includes('secret très personnel'));
    assert.ok(!b.includes('motdepasse123')&&!b.includes('passwordHash')&&!b.includes('salt'));
    assert.ok(!b.includes('127.0.0.1'));
  }
  await t.close();
});

test('admin : export CSV protégé, pseudonymisé par défaut, sans injection de formule', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr','=HYPERLINK("x")');
  await t.ask(student);
  await t.settle();
  assert.equal((await t.call('/api/admin/export?dataset=students',{cookie:student})).status,403);
  const plain=await t.call('/api/admin/export?dataset=students',{cookie:admin});
  assert.equal(plain.status,200);
  assert.ok(!plain.text.includes('eleve@ecole.fr'));
  const named=await t.call('/api/admin/export?dataset=students&email=1',{cookie:admin});
  assert.ok(named.text.includes('eleve@ecole.fr'));
  for(const d of ['overview','signups','requests','models','spending'])assert.equal((await t.call(`/api/admin/export?dataset=${d}`,{cookie:admin})).status,200,d);
  assert.equal((await t.call('/api/admin/export?dataset=passwords',{cookie:admin})).status,400);
  const exports=t.journal.data.events.filter(e=>e.type==='export');
  assert.ok(exports.length>=7&&exports.every(e=>e.actorId));
  await t.close();
});

test('mesure d’audience : chemins nettoyés, messages anonymisés, admins exclus', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const post=(events:unknown[],cookie?:string)=>t.call('/api/metrics',{cookie,body:{events}});
  assert.equal((await post([
    {t:'view',path:'/chat/3f2a-secret-id?q=mon%20email',first:true,device:'mobile',browser:'safari'},
    {t:'view',path:'/n-importe-quoi/lea@ecole.fr'},
    {t:'step',step:'arrive'},{t:'step',step:'pirate'},
    {t:'error',path:'/chat',kind:'js',message:'Cannot read "lea@ecole.fr" at https://x.y/z line 12345'},
    {t:'perf',path:'/',ms:4200},
  ])).status,204);
  await post([{t:'view',path:'/',first:true,device:'desktop',browser:'chrome'}],admin);
  const a=(await t.call('/api/admin/analytics',{cookie:admin})).json();
  const paths=a.pages.map((p:{path:string})=>p.path);
  assert.deepEqual(paths.sort(),['/','/autre','/chat','/chat/:id'].filter(p=>paths.includes(p)).sort());
  assert.ok(!JSON.stringify(a).includes('secret')&&!JSON.stringify(a).includes('lea@'));
  assert.equal(a.visits,1);// la visite de l’admin n’est pas comptée
  assert.equal(a.devices.find((d:{key:string})=>d.key==='mobile').count,1);
  assert.equal(a.funnel[0].count,1);
  assert.equal(a.errors.js,1);
  assert.equal(a.errors.slowPages[0].path,'/');
  assert.ok(!JSON.stringify(t.journal.data).includes('lea@'));
  await t.close();
});

test('fidélisation et prévision : pas de taux ni de prévision sans données suffisantes', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  await t.ask(student);
  await t.settle();
  const act=(await t.call('/api/admin/activity',{cookie:admin})).json();
  assert.equal(act.retention.d7,null);// inscrit aujourd’hui : cohorte trop récente
  assert.equal(act.retention.d30,null);
  assert.equal(act.heatmap.flat().reduce((x:number,y:number)=>x+y,0),1);
  const b=(await t.call('/api/admin/budget',{cookie:admin})).json();
  assert.equal(b.forecast.last7.daysLeft,null);
  assert.equal(b.forecast.last7.reliable,false);
  const u=(await t.call(`/api/admin/users/${t.store.data.users.find(x=>x.email==='eleve@ecole.fr')!.id}`,{cookie:admin})).json();
  assert.equal(u.consumption.detailedRequests,1);
  assert.equal(u.activity.activeDays,1);
  await t.close();
});

test('admin : bannir affiche un message clair, l’ancienne session ne sert plus', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const student=await t.account('eleve@ecole.fr');
  const id=t.store.data.users.find(u=>u.email==='eleve@ecole.fr')!.id;
  await t.call(`/api/admin/users/${id}`,{method:'PATCH',cookie:admin,body:{status:'suspended',reason:'Test'}});
  const login=await t.call('/api/auth/login',{body:{email:'eleve@ecole.fr',password:'motdepasse123'}});
  assert.equal(login.status,403);assert.match(login.json().error,/Ton compte a été suspendu/);
  assert.equal((await t.call('/api/auth/me',{cookie:student})).json().user,null,'session coupée');
  assert.equal((await t.ask(student)).status,401);
  assert.equal((await t.call(`/api/admin/users/${id}`,{cookie:admin})).json().user.suspensionReason,'Test');
  await t.close();
});

test('admin : historique des demandes, recherche, filtre, pagination, accès réservé, conservation', async()=>{
  const t=await setup();
  const admin=await t.account('admin@ecole.fr');
  const lea=await t.account('lea@ecole.fr','Léa');
  const tom=await t.account('tom@ecole.fr','Tom');
  t.store.data.settings={...t.store.data.settings,dailyLimit:100};
  for(let i=1;i<=27;i++)assert.equal((await t.ask(lea,`Question numéro ${i} sur la photosynthèse`)).status,200);
  assert.equal((await t.ask(tom,'Rédige un mail pour mon banquier')).status,200);
  await t.settle();
  // Réservé à l’administrateur, vérifié par le serveur.
  assert.equal((await t.call('/api/admin/requests',{cookie:lea})).status,403);
  assert.equal((await t.call('/api/admin/requests')).status,401);
  const all=(await t.call('/api/admin/requests',{cookie:admin})).json();
  assert.equal(all.total,28);assert.equal(all.items.length,25);assert.equal(all.retentionDays,90);
  assert.equal(all.items[0].prompt,'Rédige un mail pour mon banquier','la plus récente d’abord');
  assert.equal(all.items[0].response,'Bonjour, voici la réponse.');assert.equal(all.items[0].status,'success');
  assert.equal(all.items[0].email,'tom@ecole.fr');
  assert.equal((await t.call('/api/admin/requests?page=2',{cookie:admin})).json().items.length,3);
  const leaId=t.store.data.users.find(u=>u.email==='lea@ecole.fr')!.id;
  assert.equal((await t.call(`/api/admin/requests?user=${leaId}`,{cookie:admin})).json().total,27);
  assert.equal((await t.call('/api/admin/requests?q=BANQUIER',{cookie:admin})).json().total,1);
  // Conservation réglable ; les demandes plus anciennes sont supprimées.
  t.store.data.requestLogs![0].at=Date.now()-10*86_400_000;
  assert.equal((await t.call('/api/admin/request-retention',{method:'PUT',cookie:admin,body:{days:0}})).status,400);
  assert.equal((await t.call('/api/admin/request-retention',{method:'PUT',cookie:lea,body:{days:7}})).status,403);
  assert.equal((await t.call('/api/admin/request-retention',{method:'PUT',cookie:admin,body:{days:7}})).json().days,7);
  assert.equal((await t.call('/api/admin/requests',{cookie:admin})).json().total,27);
  await t.close();
});

test('historique des demandes : une erreur du service est enregistrée comme échouée', async()=>{
  const t=await setup({fail:true});
  const admin=await t.account('admin@ecole.fr');
  const lea=await t.account('lea@ecole.fr');
  assert.equal((await t.ask(lea,'Bonjour')).status,502);
  const r=(await t.call('/api/admin/requests',{cookie:admin})).json();
  assert.equal(r.total,1);assert.equal(r.items[0].status,'error');assert.equal(r.items[0].prompt,'Bonjour');
  await t.close();
});
