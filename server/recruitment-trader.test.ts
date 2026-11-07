import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {createRecruitment, fileRecruitRepo, parseTraderGrade} from './recruitment.ts';
import {newTraderVariant, parseNumber, q1Expected, q2Expected, traderQuestions} from './recruitment-trader.ts';
import {HttpError, type LlmClient} from './api.ts';

/** Faux correcteur : questions ouvertes notées 20/25 (ou JSON invalide si la réponse contient « casse »). */
function fakeClient(calls:{n:number,systems:string[]}):LlmClient{
  return {
    stream(p){
      calls.n++;calls.systems.push(String(p.system));
      const answer=String(p.messages[0].content).split('<reponse_candidat>\n')[1]?.split('\n</reponse_candidat>')[0]??'';
      const text=answer.includes('casse')?'pas du json':JSON.stringify({score:20,justification:'Plan clair.',points_forts:['taille'],points_faibles:['spreads']});
      return {text:(async function*(){yield text})(),final:async()=>({model:'x',stopReason:'end_turn',usage:{input_tokens:0,output_tokens:0}}),abort(){}};
    },
    async checkModel(){return true},
  };
}

function setup(admin=true){
  const clock={t:Date.UTC(2026,10,6,10)};
  const calls={n:0,systems:[] as string[]};
  const r=createRecruitment({
    repo:fileRecruitRepo(null),apiKey:()=>'sk-ant-test',client:()=>fakeClient(calls),now:()=>clock.t,
    requireAdmin:()=>{if(!admin)throw new HttpError(403,'forbidden','Accès réservé à l’administrateur.')},
  });
  async function call(method:string,url:string,body?:unknown,ip='10.0.0.1'){
    const req=Object.assign(Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]),{
      method,url,headers:{'content-type':'application/json','x-forwarded-for':ip},socket:{remoteAddress:'127.0.0.1'},
    }) as unknown as IncomingMessage;
    let status=0,out='';
    const res={statusCode:0,setHeader(){},getHeader(){},end(s:string){status=res.statusCode;out=s}} as unknown as ServerResponse&{statusCode:number};
    assert.equal(await r.handle(req,res),true);
    return {status,data:out.startsWith('﻿')?out:JSON.parse(out)};
  }
  return {clock,calls,call};
}
const identity={test:'trader',firstName:'Grace',lastName:'Hopper',email:'grace@example.com',social:'https://linkedin.com/in/grace',confirm:true};

/** Bonnes réponses de Q1 et Q2 pour ce candidat, lues dans l’admin (le candidat ne les voit jamais). */
async function expectedFor(call:ReturnType<typeof setup>['call']){
  const id=(await call('GET','/api/admin/recrutement')).data.candidates.find((c:{test:string,status:string})=>c.test==='trader'&&c.status==='in_progress').id;
  const d=(await call('GET',`/api/admin/recrutement/${id}`)).data;
  return {id,q1:String(parseNumber(d.answers[0].expected)),text:d.answers[0].question as string};
}

test('calculs de Q1 et Q2, lecture des nombres écrits par le candidat',()=>{
  assert.equal(q1Expected({capital:10000,risk:1,entry:50,stop:48.5}),66);
  assert.equal(q2Expected({win:40,rr:3}),0.6);
  assert.equal(q2Expected({win:30,rr:2}),-0.1);
  assert.equal(parseNumber('66 actions'),66);
  assert.equal(parseNumber('+0,6R'),0.6);
  assert.equal(parseNumber('−0.1 R'),-0.1);
  assert.equal(parseNumber('rien'),null);
  for(let i=0;i<200;i++){
    const v=newTraderVariant(),[q1,q2]=traderQuestions(v);
    assert.ok(q1Expected(v.q1)>=10);
    assert.ok(q1.check!(String(q1Expected(v.q1)+1))&&!q1.check!(String(q1Expected(v.q1)+2)),'tolérance ±1');
    const e=q2Expected(v.q2);
    assert.ok(Math.abs(e*10-Math.round(e*10))<1e-9&&e!==0,'espérance au dixième près');
    assert.ok(q2.check!(String(e).replace('.',','))&&!q2.check!(String(e+0.1)));
  }
  const qs=traderQuestions(newTraderVariant());
  assert.deepEqual(qs.map(q=>q.points),[10,10,10,10,10,25,25]);
  assert.deepEqual(qs.map(q=>q.seconds),[60,60,60,60,60,120,120]);
  assert.equal(qs.reduce((s,q)=>s+q.seconds,0),540,'environ 9 minutes');
  assert.ok(qs[2].check!('c')&&qs[3].check!('b')&&qs[4].check!('a')&&!qs[4].check!('c'));
});

test('parcours trader : chrono par question, aucune bonne réponse ni score envoyés au candidat, total sur 100',async()=>{
  const {clock,calls,call}=setup();
  const s=await call('POST','/api/recrutement/start',identity);
  assert.equal(s.status,201);
  const token=s.data.token;
  const q0=s.data.question;
  assert.equal(q0.total,7);
  assert.equal(q0.seconds,60);
  assert.equal(q0.kind,'number');
  assert.equal(q0.pasteAllowed,true);
  assert.ok(!('expected' in q0)&&!('check' in q0)&&!('criteria' in q0));
  const {id,q1}=await expectedFor(call);
  const answers=[q1,'0','c','b','c','Je réduis ma taille avant la publication.','Surapprentissage probable, frais inclus ?'];
  let last=s.data;
  for(let i=0;i<7;i++){
    if(i===2)assert.deepEqual(last.question.options.length,4);
    if(i===5){assert.equal(last.question.seconds,120);assert.equal(last.question.kind,'open');assert.equal(last.question.maxLength,1200)}
    clock.t+=30_000;
    last=(await call('POST','/api/recrutement/answer',{token,index:i,text:answers[i],signals:{keystrokes:40,firstInputMs:1500,pasteAttempts:i===6?1:0,pastedChars:i===6?42:0}})).data;
  }
  assert.deepEqual(last,{done:true,firstName:'Grace'});
  assert.equal(calls.n,2,'seules les deux questions ouvertes passent par le modèle');
  assert.ok(calls.systems.every(x=>x.includes('sur 25 points')));
  // Le candidat voit son résultat à la fin (décision de Théodore, 06/11/2026), sans les bonnes réponses.
  const r=(await call('POST','/api/recrutement/result',{token})).data;
  assert.equal(r.finalScore,70);
  assert.equal(r.threshold,70);
  assert.equal(r.admitted,true);
  assert.deepEqual(r.columns[5],{graded:true,score:80});
  assert.ok(!JSON.stringify(r).includes('Attendu'));
  const d=(await call('GET',`/api/admin/recrutement/${id}`)).data;
  // Q1 juste (10), Q2 fausse, Q3 juste, Q4 juste, Q5 fausse, Q6 et Q7 20/25 : 70 → entretien.
  assert.deepEqual(d.answers.map((a:{score:number})=>a.score),[10,0,10,10,0,20,20]);
  assert.equal(d.candidate.finalScore,70);
  assert.equal(d.candidate.status,'admitted');
  assert.equal(d.answers[0].timeSpentS,30);
  assert.equal(d.answers[5].firstInputMs,1500);
  assert.equal(d.answers[6].pastedChars,42);
  assert.equal(d.answers[6].comment,'Plan clair.');
  assert.deepEqual(d.answers[6].correctPoints,['taille']);
  assert.match(d.answers[2].expected,/^c\) \+25 %$/);
});

test('trader : délai de 120 s sur les questions ouvertes, question non répondue = 0, verdicts',async()=>{
  const {clock,call}=setup();
  const {token}=(await call('POST','/api/recrutement/start',identity)).data;
  const {id}=await expectedFor(call);
  // 5 questions fermées laissées sans réponse : chaque délai passe, le serveur enchaîne.
  for(let i=0;i<5;i++){clock.t+=64_000;await call('POST','/api/recrutement/state',{token})}
  let st=(await call('POST','/api/recrutement/state',{token})).data;
  assert.equal(st.question.index,5);
  // 90 s sur une question à 120 s : encore dans le délai.
  clock.t+=90_000;
  assert.equal((await call('POST','/api/recrutement/draft',{token,index:5,text:'brouillon\nsur deux lignes'})).data.ok,true);
  clock.t+=40_000;// 130 s : hors délai, le texte final est refusé.
  st=(await call('POST','/api/recrutement/answer',{token,index:5,text:'texte tardif'})).data;
  assert.equal(st.question.index,6);
  clock.t+=10_000;
  await call('POST','/api/recrutement/answer',{token,index:6,text:''});
  const d=(await call('GET',`/api/admin/recrutement/${id}`)).data;
  assert.equal(d.answers[5].answer,'brouillon\nsur deux lignes');
  assert.equal(d.answers[5].late,true);
  assert.equal(d.answers[5].timeSpentS,120);
  assert.equal(d.candidate.finalScore,20);
  assert.equal(d.candidate.status,'rejected');
});

test('trader : une tentative par email et par IP, sauf invitation ; le même email peut passer le test IA',async()=>{
  const {call}=setup();
  assert.equal((await call('POST','/api/recrutement/start',identity)).status,201);
  const again=await call('POST','/api/recrutement/start',identity,'10.0.0.9');
  assert.equal(again.status,409);
  assert.equal(again.data.code,'already');
  const sameIp=await call('POST','/api/recrutement/start',{...identity,email:'autre@example.com'});
  assert.equal(sameIp.status,409);
  assert.equal(sameIp.data.code,'already_ip');
  // Même adresse, autre test : autorisé.
  assert.equal((await call('POST','/api/recrutement/start',{...identity,test:'ia'})).status,201);
  // Invitation : passe outre l’IP, une seule fois.
  const {invites}=(await call('POST','/api/admin/recrutement/invitations',{note:'Pour Linus'})).data;
  const code=invites[0].code;
  assert.equal((await call('POST','/api/recrutement/invite',{code})).data.test,'trader');
  const invited=await call('POST','/api/recrutement/start',{...identity,email:'linus@example.com',invite:code});
  assert.equal(invited.status,201);
  assert.equal((await call('POST','/api/recrutement/invite',{code})).status,410);
  assert.equal((await call('POST','/api/recrutement/start',{...identity,email:'x@example.com',invite:code},'10.0.0.5')).status,410);
  const list=(await call('GET','/api/admin/recrutement/invitations')).data.invites;
  assert.equal(list[0].candidate,'Grace Hopper');
  assert.ok(list[0].usedAt);
  // Suppression d’une invitation.
  assert.equal((await call('DELETE',`/api/admin/recrutement/invitations/${code}`)).data.invites.length,0);
});

test('trader : routes d’invitation réservées à l’admin, test rapide admin sans limite',async()=>{
  const {call:anon}=setup(false);
  assert.equal((await anon('GET','/api/admin/recrutement/invitations')).status,403);
  assert.equal((await anon('POST','/api/recrutement/start',{test:'trader',quick:true})).status,403);
  const {call}=setup();
  for(let n=0;n<2;n++){
    const s=(await call('POST','/api/recrutement/start',{test:'trader',quick:true})).data;
    assert.equal(s.question.total,7);
  }
  const list=(await call('GET','/api/admin/recrutement')).data.candidates;
  assert.ok(list.every((c:{quick:boolean,test:string})=>c.quick&&c.test==='trader'));
});

test('correction des questions ouvertes : JSON validé, note bornée, échec → à corriger',async()=>{
  assert.deepEqual(parseTraderGrade('{"score":18,"justification":"ok","points_forts":["a"],"points_faibles":[]}',25),{score:18,points_justes:['a'],erreurs_ou_manques:[],commentaire:'ok'});
  assert.equal(parseTraderGrade('{"score":30,"justification":"ok","points_forts":[],"points_faibles":[]}',25),null);
  const {clock,call}=setup();
  const {token}=(await call('POST','/api/recrutement/start',identity)).data;
  const {id}=await expectedFor(call);
  for(let i=0;i<7;i++){clock.t+=5000;await call('POST','/api/recrutement/answer',{token,index:i,text:i===5?'je casse':''})}
  const d=(await call('GET',`/api/admin/recrutement/${id}`)).data;
  assert.equal(d.candidate.status,'manual_review');
  assert.equal(d.answers[5].score,null);
});
