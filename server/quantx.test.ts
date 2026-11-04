import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createApi, type LlmClient, type LlmParams} from './api.ts';
import {hashAdminPassword} from './auth.ts';
import {MODEL_IDS} from './config.ts';
import {createStore} from './store.ts';
import {createSupabase} from './supabase.ts';
import {supabaseQuantX} from './quantx-store.ts';
import {simulatedBroker} from './brokers/simulated.ts';
import {actionBlock, herzigAction, HERZIG_TOOLS} from './herzig.ts';
import {quantxBoostFor, quantxBoostFrom} from './quantx-access.ts';
import {applyProfile, cashMove, cleanCapital, cleanLayout, cleanPlan, cleanProfile, cleanStrategy, emptyStored, guardStrategy, putLayout, executePlan, withBoost, manualOrder, nextMonthly, runBrackets, sync, weeklyReport} from './quantx-model.ts';
import {apply, fresh} from '../src/lib/quantx/ledger.ts';
import {DAY, priceAt} from '../src/lib/quantx/mock/sim.ts';
import {scenarios} from '../src/lib/quantx/model.ts';

/**
 * QuantX côté serveur : validation, ordres DÉMO, accès, Herzig (outils structurés) et stockage Supabase.
 * Le client LLM et Supabase sont simulés : aucun appel réseau, aucun crédit.
 */
const ADMIN={email:'admin@ecole.fr',password:'mot-de-passe-admin-2026'};
const ADMIN_HASH=await hashAdminPassword(ADMIN.password);
const NOW=Date.UTC(2026,9,21,13,0);

function fakeClient(){
  const calls:LlmParams[]=[];
  const client:LlmClient={
    stream(params){
      calls.push(params);
      // Herzig répond, puis « appelle » l’outil de plan : le serveur doit valider et transmettre un bloc.
      const raw=JSON.stringify({titre:'Plan test',profil:'dynamique',montant_initial:5000,versement_mensuel:300,jour_versement:5,horizon_ans:5,garde_fou_pct:15,
        repartition:[{classe:'Tech US',pct:50,actifs:['NVDA'],pourquoi:'Croissance'},{classe:'Réserve',pct:50,actifs:[],pourquoi:'Liquidités'}],
        achats:[{ticker:'NVDA',montant:1000,raison:'Tendance haussière'},{ticker:'INCONNU',montant:500,raison:'x'}]});
      const block=params.tools?.block('proposer_plan',raw)??'';
      return {
        text:(async function*(){yield 'Voici mon plan.';if(block)yield block})(),
        final:async()=>({model:params.model,stopReason:'end_turn',usage:{input_tokens:1000,output_tokens:500}}),
        abort(){},
      };
    },
    checkModel:async()=>true,
  };
  return {client,calls};
}

async function setup(extra:Partial<Parameters<typeof createApi>[0]>={}){
  const store=createStore(null),fake=fakeClient();
  const api=createApi({store,auth:{schoolDomains:[],admin:{email:ADMIN.email,passwordHash:ADMIN_HASH}},apiKey:()=>'sk-ant-test-1234',client:()=>fake.client,quantx:()=>['wedrytheo'],...extra});
  const server:Server=createServer((req,res)=>{api.handle(req,res).then(h=>{if(!h){res.statusCode=404;res.end()}})});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call=async(path:string,init:{method?:string,body?:unknown,cookie?:string}={})=>{
    const res=await fetch(base+path,{method:init.method??(init.body?'POST':'GET'),headers:{'Content-Type':'application/json',...(init.cookie?{Cookie:init.cookie}:{})},body:init.body?JSON.stringify(init.body):undefined});
    const text=await res.text();
    return {status:res.status,text,json:()=>JSON.parse(text)};
  };
  const login=async(email:string)=>{
    const r=email===ADMIN.email
      ?await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:ADMIN.password})})
      :await fetch(base+'/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'motdepasse123'})});
    assert.ok(r.status<300,await r.text());
    return r.headers.get('set-cookie')!.split(';')[0];
  };
  return {store,fake,call,login,close:()=>new Promise(r=>server.close(r))};
}
const profile={firstName:'Théo',lastName:'',sectors:['Tech','Crypto'],risk:'dynamique',startBand:'1 000 – 5 000 €',monthly:300,horizon:'5 ans',experience:'Un peu',ack:true};

test('QuantX : toutes les routes refusées sans accès, ouvertes à l’admin et aux comptes listés', async()=>{
  const t=await setup();
  const student=await t.login('eleve@ecole.fr'),theo=await t.login('wedrytheo@ecole.fr'),admin=await t.login(ADMIN.email);
  for(const [path,method] of [['/api/quantx/state','GET'],['/api/quantx/profile','PUT'],['/api/quantx/orders','POST'],['/api/quantx/plans','POST'],['/api/quantx/seen','POST'],['/api/quantx/news','GET'],['/api/quantx/logo/AMZN','GET']] as const){
    const r=await t.call(path,{method,cookie:student,body:method==='GET'?undefined:{}});
    assert.equal(r.status,403,`${method} ${path}`);
  }
  assert.equal((await t.call('/api/quantx/state')).status,401,'sans session');
  assert.equal((await t.call('/api/quantx/state',{cookie:theo})).status,200);
  const s=(await t.call('/api/quantx/state',{cookie:admin})).json().state;
  assert.equal(s.profile,null);assert.equal(s.portfolio.cash,10_000);
  await t.close();
});

test('QuantX : profil validé par le serveur (secteurs, case version test)', async()=>{
  const t=await setup(),admin=await t.login(ADMIN.email);
  assert.equal((await t.call('/api/quantx/profile',{method:'PUT',cookie:admin,body:{...profile,ack:false}})).status,400);
  assert.equal((await t.call('/api/quantx/profile',{method:'PUT',cookie:admin,body:{...profile,sectors:['Inventé']}})).status,400);
  const r=await t.call('/api/quantx/profile',{method:'PUT',cookie:admin,body:{...profile,risk:'risqué'}});
  assert.equal(r.status,200);
  assert.equal(r.json().state.profile.risk,'equilibre','valeur inconnue ramenée à la valeur par défaut');
  assert.throws(()=>cleanProfile({...profile,firstName:''},null,NOW),/prénom/);
  await t.close();
});

test('QuantX : ordre manuel démo, prix fixé par le serveur, jamais par le navigateur', async()=>{
  const t=await setup(),admin=await t.login(ADMIN.email);
  const r=await t.call('/api/quantx/orders',{cookie:admin,body:{ticker:'NVDA',side:'achat',qty:2,price:0.01}});
  assert.equal(r.status,200);
  const trade=r.json().state.portfolio.trades[0];
  assert.ok(trade.price>50,'le prix envoyé par le navigateur est ignoré');
  assert.equal(trade.source,'manuel');
  assert.equal((await t.call('/api/quantx/orders',{cookie:admin,body:{ticker:'NVDA',side:'achat',qty:1e6}})).status,400,'liquidités insuffisantes');
  assert.equal((await t.call('/api/quantx/orders',{cookie:admin,body:{ticker:'FAUX',side:'achat',qty:1}})).status,400);
  await t.close();
});

test('QuantX : stop loss et take profit vérifiés par le serveur, vente démo au moment où le niveau est touché', async()=>{
  const t=await setup(),admin=await t.login(ADMIN.email);
  const bad=await t.call('/api/quantx/orders',{cookie:admin,body:{ticker:'BTC',side:'achat',qty:.01,sl:1e9}});
  assert.equal(bad.status,400,'stop loss au-dessus du cours refusé');
  const r=await t.call('/api/quantx/orders',{cookie:admin,body:{ticker:'BTC',side:'achat',qty:.01,sl:1,tp:1e8}});
  assert.equal(r.status,200);
  assert.deepEqual(r.json().state.brackets.map((b:{ticker:string,sl:number,tp:number})=>[b.ticker,b.sl,b.tp]),[['BTC',1,1e8]]);
  const off=await t.call('/api/quantx/brackets',{cookie:admin,body:{ticker:'BTC',sl:null,tp:null}});
  assert.equal(off.json().state.brackets.length,0,'protection retirée');
  await t.close();
  // Moteur seul : un stop juste sous le cours est touché dans les jours qui suivent, la position est vendue.
  const start=Date.UTC(2026,9,5,12),pf0=fresh(start),bought=manualOrder(pf0,{ticker:'BTC',side:'achat',qty:.01},start);
  const p0=priceAt('BTC',start);
  const out=runBrackets(bought,[{ticker:'BTC',sl:p0*.995,created:start,checkedAt:start}],start+10*DAY);
  assert.ok(out.changed);
  assert.equal(out.pf.positions.length,0,'position vendue');
  assert.equal(out.pf.trades.at(-1)?.reason??out.pf.trades[0].reason,'Stop loss atteint');
  assert.equal(out.brackets.length,0);
});

test('QuantX : ajout et retrait d’argent démo, jamais plus que les liquidités', async()=>{
  const t=await setup(),admin=await t.login(ADMIN.email);
  const r=await t.call('/api/quantx/cash',{cookie:admin,body:{direction:'ajout',amount:500}});
  assert.equal(r.status,200);
  assert.equal(r.json().state.portfolio.cash,10_500);
  assert.equal(r.json().state.portfolio.deposits[0].label,'Ajout · Visa •••• 222','carte Visa par défaut');
  const w=await t.call('/api/quantx/cash',{cookie:admin,body:{direction:'retrait',amount:200,method:'applepay'}});
  assert.equal(w.json().state.portfolio.deposits[1].label,'Retrait · Visa •••• 222','retrait vers une carte seulement');
  assert.equal(w.json().state.portfolio.cash,10_300);
  assert.deepEqual(w.json().state.portfolio.deposits.map((d:{amount:number})=>d.amount),[500,-200]);
  assert.equal((await t.call('/api/quantx/cash',{cookie:admin,body:{direction:'retrait',amount:50_000}})).status,400,'retrait au-delà des liquidités');
  assert.equal((await t.call('/api/quantx/cash',{cookie:admin,body:{direction:'ajout',amount:0}})).status,400);
  await t.close();
});

test('QuantX : bouton d’Herzig vu une fois, retenu par le serveur, aides inconnues refusées', async()=>{
  const t=await setup(),admin=await t.login(ADMIN.email);
  assert.deepEqual((await t.call('/api/quantx/state',{cookie:admin})).json().state.seen,[]);
  const r=await t.call('/api/quantx/seen',{cookie:admin,body:{id:'herzig-graphiques'}});
  assert.equal(r.status,200);
  assert.deepEqual(r.json().state.seen,['herzig-graphiques']);
  assert.deepEqual((await t.call('/api/quantx/seen',{cookie:admin,body:{id:'herzig-graphiques'}})).json().state.seen,['herzig-graphiques'],'pas de doublon');
  assert.equal((await t.call('/api/quantx/seen',{cookie:admin,body:{id:'autre'}})).status,400);
  await t.close();
});

test('QuantX : route des actualités, simulation sans clé, Marketaux avec', async()=>{
  const off=await setup(),a0=await off.login(ADMIN.email);
  assert.deepEqual((await off.call('/api/quantx/news',{cookie:a0})).json(),{source:'simulation',items:[]});
  await off.close();
  const on=await setup({newsKey:()=>'k',newsFetch:async()=>new Response(JSON.stringify({data:[{uuid:'u',title:'Nvidia publie',url:'https://exemple.fr/n',source:'exemple.fr',published_at:new Date().toISOString(),entities:[{symbol:'NVDA',country:'us'}]}]}),{status:200})});
  const a1=await on.login(ADMIN.email),r=(await on.call('/api/quantx/news',{cookie:a1})).json();
  assert.equal(r.source,'marketaux');assert.deepEqual(r.items[0].tickers,['NVDA']);
  await on.close();
});

test('QuantX : plan d’Herzig revalidé puis exécuté en démo, avec la raison de chaque achat', async()=>{
  const plan=cleanPlan({title:'P',risk:'dynamique',initialEur:5000,monthlyEur:300,day:5,horizonYears:5,guardrailPct:15,
    slices:[{label:'Tech',pct:30,tickers:['NVDA']},{label:'Crypto',pct:30,tickers:['BTC']},{label:'Inconnu',pct:0}],
    buys:[{ticker:'NVDA',amountEur:4000,reason:'Tendance'},{ticker:'ZZZ',amountEur:100},{ticker:'BTC',amountEur:4000,reason:'Diversifier'}]},10_000);
  assert.deepEqual(plan.slices.map(s=>s.pct),[50,50],'répartition ramenée à 100 %');
  assert.deepEqual(plan.buys.map(b=>b.ticker),['NVDA','BTC'],'actif inconnu écarté');
  assert.equal(plan.buys.reduce((n,b)=>n+b.amountEur,0),5000,'achats plafonnés au montant de départ');
  const r=executePlan(fresh(NOW),plan,NOW);
  assert.ok(r.portfolio.positions.every(p=>p.source==='herzig'&&p.reason));
  assert.ok(r.portfolio.trades.every(t=>t.source==='herzig'));
  assert.ok(r.portfolio.cash>=5000-1e-6);

  const t=await setup(),admin=await t.login(ADMIN.email);
  const res=await t.call('/api/quantx/plans',{cookie:admin,body:{plan}});
  assert.equal(res.status,200);
  const s=res.json().state;
  assert.equal(s.plans.length,1);assert.equal(s.plans[0].status,'actif');
  assert.ok(s.plans[0].nextContribution>Date.now(),'prochain versement programmé');
  assert.equal(res.json().bought.length,2);
  await t.close();
});

test('QuantX : versements programmés, agent et compte rendu du lundi à la lecture', ()=>{
  const start=Date.UTC(2026,8,1,10);
  let pf=fresh(start);
  const r=apply(pf,{ticker:'NVDA',side:'achat',qty:10,at:start+DAY,source:'herzig',reason:'test'});
  assert.ok(!('error' in r));pf=r.state;
  const plan={...cleanPlan({title:'P',risk:'equilibre',initialEur:1000,monthlyEur:300,day:5,slices:[{label:'Tech',pct:100}],buys:[]},10_000),id:'p',status:'actif' as const,source:'QuantX',created:start,nextContribution:nextMonthly(5,start)};
  const out=sync({...emptyStored(),portfolio:pf,plans:[plan]},Date.UTC(2026,9,21,12));
  assert.equal(out.stored.portfolio!.deposits!.length,2,'5 septembre et 5 octobre');
  assert.equal(out.stored.portfolio!.cash,pf.cash+600);
  assert.ok(out.stored.plans[0].nextContribution>Date.UTC(2026,9,21),'prochain : 5 novembre');
  assert.equal(out.stored.reports.length,1,'compte rendu du lundi 19 octobre');
  assert.match(out.stored.reports[0].text,/Semaine en (hausse|baisse)/);
  assert.equal(weeklyReport(fresh(Date.UTC(2026,9,20)),Date.UTC(2026,9,21)),null,'pas de compte rendu sans semaine complète');
  const again=sync(out.stored,Date.UTC(2026,9,21,13));
  assert.equal(again.stored.reports.length,1,'un seul compte rendu par semaine');
});

test('QuantX : scénarios d’un plan calculés par le code, de la fourchette basse à la haute', ()=>{
  const s=scenarios({initialEur:5000,monthlyEur:300,horizonYears:5,risk:'dynamique'});
  assert.equal(s.paid,5000+300*60);
  assert.ok(s.low<s.paid&&s.paid<s.mid&&s.mid<s.high);
});

test('Herzig : outils structurés validés par le serveur, propres à chaque écran', ()=>{
  const names=(screen:keyof typeof HERZIG_TOOLS)=>HERZIG_TOOLS[screen].map(t=>(t as {name:string}).name).sort();
  assert.deepEqual(names('herzig'),['proposer_plan','suggerer_reponses']);
  assert.deepEqual(names('graphiques'),['ajouter_indicateur','creer_alerte','creer_indicateur','placer_sl_tp','retirer_indicateur','suggerer_reponses']);
  assert.deepEqual(names('strategies'),['proposer_strategie','suggerer_reponses']);
  assert.equal(herzigAction('graphiques','proposer_plan','{}',10_000),null,'outil d’un autre écran refusé');
  assert.equal(herzigAction('herzig','suggerer_reponses','{"choix":["seul"]}',10_000),null,'au moins deux choix');
  assert.equal(herzigAction('graphiques','creer_alerte','{"ticker":"NVDA","condition":"rsi_below","valeur":150}',10_000),null,'RSI hors bornes');
  assert.equal(herzigAction('graphiques','creer_alerte','pas du json',10_000),null);
  const ind=herzigAction('graphiques','creer_indicateur','{"nom":"OB BTC","type":"order_blocks","params":{"mult":50,"bars":3},"couleur":"#000000"}',10_000);
  assert.equal(ind?.type,'indicator_create');
  assert.deepEqual(ind?.type==='indicator_create'&&ind.data,{name:'OB BTC',kind:'order_blocks',period:14,params:{mult:10,bars:3,max:6},color:'#F7B955'},'paramètres bornés, couleur de la palette');
  assert.equal(herzigAction('graphiques','ajouter_indicateur','{"type":"eval(alert(1))"}',10_000),null,'type inconnu refusé : aucun code exécuté');
  assert.deepEqual(herzigAction('graphiques','ajouter_indicateur','{"type":"fvg"}',10_000),{type:'study_add',data:{type:'fvg',params:{min:.1,max:8,open:1},color:'#F7B955'}});
  // Stop loss en % du prix d’achat : refusé sans position sur l’actif affiché.
  const chart={ticker:'BTC',tf:'1H' as const,shown:[],studies:[]};
  assert.equal(herzigAction('graphiques','placer_sl_tp','{"stop_loss_pct":3}',{cash:0,chart,position:null}),null);
  const now=Date.UTC(2026,9,20,12),price=priceAt('BTC',now);
  const sl=herzigAction('graphiques','placer_sl_tp','{"stop_loss_pct":3,"take_profit_pct":5}',{cash:0,chart,position:{ticker:'BTC',avg:price},now});
  assert.equal(sl?.type,'bracket');
  if(sl?.type==='bracket'){assert.ok(Math.abs(sl.data.sl!/price-.97)<1e-6);assert.ok(Math.abs(sl.data.tp!/price-1.05)<1e-6)}
  const strat=herzigAction('strategies','proposer_strategie',JSON.stringify({name:'Rebond',assets:['NVDA','AAPL'],entry:[{indicator:'rsi',op:'<',value:30}],stopLoss:4,positionSize:10}),10_000);
  assert.equal(strat?.type,'strategy');
  assert.match(actionBlock(strat!),/^\n\n```herzig\n\{"type":"strategy"/);
});

test('Herzig : mode quantx-herzig refusé sans accès ; contexte serveur, outils et modèle Sonnet au minimum', async()=>{
  const t=await setup();
  const body={conversationId:crypto.randomUUID(),effort:'moyen',mode:'quantx-herzig',quantx:{screen:'herzig'},messages:[{role:'user',content:'Je passe par QuantX.'}],personalization:{tone:'direct'}};
  const student=await t.login('eleve@ecole.fr');
  assert.equal((await t.call('/api/chat',{cookie:student,body})).status,403);
  assert.equal(t.fake.calls.length,0);
  const admin=await t.login(ADMIN.email);
  await t.call('/api/quantx/profile',{method:'PUT',cookie:admin,body:profile});
  const r=await t.call('/api/chat',{cookie:admin,body});
  assert.equal(r.status,200);
  const [call]=t.fake.calls;
  assert.notEqual(call.model,MODEL_IDS.haiku);
  assert.match(call.system,/Tu es Herzig/);
  assert.match(call.system,/Profil : Théo/,'profil lu par le serveur');
  assert.match(call.system,/aucun ordre n’est jamais envoyé à un courtier/);
  assert.deepEqual(call.tools?.defs.map(d=>(d as {name:string}).name),['suggerer_reponses','proposer_plan']);
  const block=/```herzig\n(.+)\n```/.exec(r.text);
  assert.ok(block,'plan transmis dans un bloc');
  const action=JSON.parse(block![1]);
  assert.equal(action.type,'plan');
  assert.deepEqual(action.data.buys.map((b:{ticker:string})=>b.ticker),['NVDA'],'actif inconnu retiré par le serveur');
  const state=(await t.call('/api/quantx/state',{cookie:admin})).json().state;
  assert.equal(state.portfolio.positions.length,0,'proposer un plan n’achète rien');
  await t.close();
});

test('QuantX : aucun chemin vers un ordre réel', ()=>{
  // Le connecteur de comptes est en lecture seule : aucune méthode pour passer un ordre ou déplacer de l’argent.
  assert.deepEqual(Object.keys(simulatedBroker).sort(),['balances','describe','holdings']);
});

test('QuantX (Supabase) : verrou optimiste du portefeuille et écriture des seules lignes modifiées', async()=>{
  const calls:{method:string,path:string,body:unknown}[]=[];
  let version:number|null=1;
  const f=(async(url:string|URL,init?:RequestInit)=>{
    const u=new URL(String(url)),body=init?.body?JSON.parse(String(init.body)):undefined;
    calls.push({method:init?.method??'GET',path:u.pathname,body});
    const json=(d:unknown)=>new Response(JSON.stringify(d),{status:200,headers:{'Content-Type':'application/json'}});
    if(u.pathname==='/rest/v1/rpc/quantx_commit')return json(version);
    if((init?.method??'GET')==='GET')return json([]);
    return new Response('',{status:201});
  }) as typeof fetch;
  const qx=supabaseQuantX(createSupabase({url:'https://faux.supabase.co',publishableKey:'sb_publishable_x',secretKey:'sb_secret_x'},f));
  const user='11111111-1111-4111-8111-111111111111';
  const prev=await qx.load(user);
  assert.equal(prev.portfolio,null);
  assert.ok(calls.every(c=>c.path.startsWith('/rest/v1/quantx_')),'tables quantx_* seulement');
  calls.length=0;
  const pf=fresh(NOW);
  const next={...prev,portfolio:pf,indicators:[{id:'22222222-2222-4222-8222-222222222222',name:'EMA 21',kind:'ema' as const,period:21,color:'#F472B6',created:NOW}]};
  assert.equal(await qx.save(user,next,prev),true);
  const commit=calls.find(c=>c.path==='/rest/v1/rpc/quantx_commit')!.body as Record<string,unknown>;
  assert.equal(commit.p_user,user);assert.equal(commit.p_version,0);
  assert.deepEqual(calls.filter(c=>c.method==='POST'&&!c.path.includes('rpc')).map(c=>c.path),['/rest/v1/quantx_indicators'],'seul l’indicateur ajouté est écrit');
  version=null;calls.length=0;
  assert.equal(await qx.save(user,{...next,portfolio:fresh(NOW+1)},next),false,'conflit : rien d’autre n’est écrit');
  assert.equal(calls.length,1);
  version=1;calls.length=0;
  assert.equal(await qx.save(user,{...next,seen:['herzig-graphiques']},next),true);
  assert.deepEqual((calls.find(c=>c.path==='/rest/v1/rpc/quantx_commit')!.body as {p_portfolio:{agent:{seen:string[]}}}).p_portfolio.agent.seen,['herzig-graphiques'],'aide vue rangée dans le JSON de l’agent');
});

test('QuantX : données fictives pour tous par défaut, coupées par QUANTX_BOOST=non, jamais pour une offre payante', ()=>{
  const env=(o:Record<string,string>)=>(k:string)=>o[k]??'';
  assert.deepEqual(quantxBoostFor('a@b.fr',false,quantxBoostFrom(env({}))),{cap:0},'tous par défaut, sans plafond');
  assert.equal(quantxBoostFrom(env({QUANTX_BOOST:'non'})),null);
  const all=quantxBoostFrom(env({QUANTX_BOOST:'tous'}));
  assert.deepEqual(quantxBoostFor('a@b.fr',false,all),{cap:0});
  assert.equal(quantxBoostFor('a@b.fr',true,all),null,'offre payante exclue');
  const list=quantxBoostFrom(env({QUANTX_BOOST:'theo, x@y.fr',QUANTX_BOOST_MAX_DAILY_EUR:'200'}));
  assert.deepEqual(quantxBoostFor('theo@ecole.fr',false,list),{cap:200});
  assert.equal(quantxBoostFor('autre@ecole.fr',false,list),null);
  // Jamais enregistré : retiré si le serveur ne le pose pas, même s’il figure dans les données lues.
  const stored={...emptyStored(),portfolio:{...fresh(NOW),boost:{cap:1000}}};
  assert.equal(sync(stored,NOW).stored.portfolio?.boost,undefined);
  assert.equal(withBoost(fresh(NOW),null).boost,undefined);
});

test('QuantX : données fictives posées par le serveur seulement, et visibles dans l’état', async()=>{
  const off=await setup({quantxBoost:()=>null}),a1=await off.login(ADMIN.email);
  // Le navigateur ne peut rien envoyer qui active le calcul : aucune route n’accepte de portefeuille.
  await off.call('/api/quantx/cash',{cookie:a1,body:{direction:'ajout',amount:10,boost:{cap:1e9},portfolio:{boost:{cap:1e9}}}});
  assert.equal((await off.call('/api/quantx/state',{cookie:a1})).json().state.portfolio.boost,undefined);
  await off.close();
  const on=await setup({quantxBoost:()=>quantxBoostFrom(k=>k==='QUANTX_BOOST'?'tous':'')}),a2=await on.login(ADMIN.email);
  assert.deepEqual((await on.call('/api/quantx/state',{cookie:a2})).json().state.portfolio.boost,{cap:0});
  await on.close();
});

test('Graphiques enregistrés : tracés et indicateurs validés, bornés, retirés quand vides', ()=>{
  const now=Date.UTC(2026,9,20,12);
  const l=cleanLayout({studies:[{type:'rsi',params:{period:9}},{type:'inconnu'}],drawings:[{kind:'trend',a:{t:now,p:100},b:{t:now+1,p:110}},{kind:'script',a:{t:1,p:1}},{kind:'text',a:{t:now,p:5},text:'x'.repeat(500)}]},now);
  assert.deepEqual(l.studies.map(s=>[s.type,s.params.period]),[['rsi',9]]);
  assert.deepEqual(l.drawings.map(d=>d.kind),['trend','text']);
  assert.equal((l.drawings[1] as {text:string}).text.length,60);
  const all=putLayout({},'BTC',l);
  assert.ok(all.BTC);
  assert.deepEqual(putLayout(all,'BTC',cleanLayout({},now)),{},'graphique vide : rien gardé');
  assert.throws(()=>putLayout({},'ZZZ',l),/Actif inconnu/);
});

test('Stratégies : nom de 3 à 40 caractères, unique ; 2 au plus en Gratuit (refus à l’insertion), aucune limite en payant', ()=>{
  const now=Date.UTC(2026,9,20,12);
  const make=(id:string,name:string)=>cleanStrategy({rules:{name,assets:['NVDA'],entry:[{indicator:'rsi',op:'<',value:30}],stopLoss:4,positionSize:10}},id,undefined,now);
  const a=make('00000000-0000-4000-8000-000000000001','Rebond tech'),b=make('00000000-0000-4000-8000-000000000002','Crypto 5 jours');
  const c=make('00000000-0000-4000-8000-000000000003','Troisième');
  assert.throws(()=>guardStrategy([],make('00000000-0000-4000-8000-000000000004','ab'),true),/entre 3 et 40/);
  assert.throws(()=>guardStrategy([a],make('00000000-0000-4000-8000-000000000005','rebond TECH'),true),/déjà une stratégie/);
  guardStrategy([a],b,true);
  assert.throws(()=>guardStrategy([a,b],c,true),(e:Error&{status?:number,code?:string})=>e.status===402&&e.code==='strategy_limit');
  guardStrategy([a,b],c,false);
  guardStrategy([a,b],{...a,status:'active'},true);
  guardStrategy([a],c,true);
});

test('Capital de départ : 1 000 à 100 000 €, refus au-delà ; un compte démo vierge repart de ce capital', ()=>{
  const now=Date.UTC(2026,9,20,12),base={firstName:'Léa',sectors:['Tech'],ack:true};
  assert.throws(()=>cleanCapital(100_001),/100 000 € au maximum/);
  assert.throws(()=>cleanCapital(500),/au moins 1 000/);
  assert.equal(cleanCapital('25 400'),25_000);
  assert.throws(()=>applyProfile(emptyStored(),{...base,startCapital:250_000},now),/100 000 € au maximum/);
  const s=applyProfile(emptyStored(),{...base,startCapital:50_000},now);
  assert.equal(s.profile?.startCapital,50_000);assert.equal(s.portfolio?.initial,50_000);assert.equal(s.portfolio?.cash,50_000);
  // Compte déjà utilisé : le capital change dans le profil, pas le portefeuille.
  const used={...s,portfolio:manualOrder(s.portfolio!,{ticker:'NVDA',side:'achat',qty:1},now)};
  assert.equal(applyProfile(used,{...base,startCapital:5_000},now+1).portfolio?.initial,50_000);
});

test('Ajouter / Retirer : cartes réservées à l’administrateur, solde total plafonné à 100 000 € pour les autres', ()=>{
  const now=Date.UTC(2026,9,20,12),pf=fresh(now,90_000);
  const user=cashMove(pf,{direction:'ajout',amount:5_000,method:'visa'},now,false);
  assert.equal(user.deposits?.at(-1)?.label,'Ajout d’argent démo','aucune carte pour un compte normal');
  assert.throws(()=>cashMove(user,{direction:'ajout',amount:6_000},now,false),/plafonné à 100 000 €/);
  assert.equal(cashMove(pf,{direction:'ajout',amount:50_000,method:'mastercard'},now,true).deposits?.at(-1)?.label,'Ajout · Mastercard •••• 4821','administrateur : cartes, sans plafond');
  assert.equal(cashMove(user,{direction:'retrait',amount:1_000},now,false).deposits?.at(-1)?.label,'Retrait d’argent démo');
});
