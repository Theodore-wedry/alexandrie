import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {createRecruitment, fileRecruitRepo, parseGrade, suspicionOf, type AnswerRow} from './recruitment.ts';
import {HttpError, type LlmClient} from './api.ts';

/** Faux modèle : note = longueur de la réponse (bornée), ou JSON invalide si la réponse contient « casse ». */
function fakeClient(calls:{n:number}):LlmClient{
  return {
    stream(p){
      calls.n++;
      const answer=String(p.messages[0].content).split('<reponse_candidat>\n')[1]?.split('\n</reponse_candidat>')[0]??'';
      const text=answer.includes('casse')?'pas du json':JSON.stringify({score:Math.min(100,answer.trim().length),points_justes:['ok'],erreurs_ou_manques:[],commentaire:'Bien.'});
      return {text:(async function*(){yield text})(),final:async()=>({model:'x',stopReason:'end_turn',usage:{input_tokens:0,output_tokens:0}}),abort(){}};
    },
    async checkModel(){return true},
  };
}

function setup(admin=true){
  const clock={t:Date.UTC(2026,9,15,10)};
  const calls={n:0};
  const r=createRecruitment({
    repo:fileRecruitRepo(null),apiKey:()=>'sk-ant-test',client:()=>fakeClient(calls),now:()=>clock.t,
    requireAdmin:()=>{if(!admin)throw new HttpError(403,'forbidden','Accès réservé à l’administrateur.')},
  });
  async function call(method:string,url:string,body?:unknown){
    const req=Object.assign(Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]),{
      method,url,headers:{'content-type':'application/json'},socket:{remoteAddress:'127.0.0.1'},
    }) as unknown as IncomingMessage;
    let status=0,out='';
    const res={statusCode:0,setHeader(){},getHeader(){},end(s:string){status=res.statusCode;out=s}} as unknown as ServerResponse&{statusCode:number};
    assert.equal(await r.handle(req,res),true);
    return {status,data:out.startsWith('﻿')?out:JSON.parse(out)};
  }
  return {clock,calls,call};
}
const identity={firstName:'Ada',lastName:'Lovelace',email:'Ada@Example.com',social:'@ada',confirm:true};

test('parcours complet : questions une à une, correction, score sans fuite vers le candidat',async()=>{
  const {clock,calls,call}=setup();
  const s=await call('POST','/api/recrutement/start',identity);
  assert.equal(s.status,201);
  assert.equal(s.data.question.index,0);
  assert.equal(s.data.question.total,20);
  assert.equal(s.data.question.remainingMs,60_000);
  assert.ok(!('criteria' in s.data.question));
  const token=s.data.token;
  let last=s.data;
  for(let i=0;i<20;i++){
    clock.t+=10_000;
    last=(await call('POST','/api/recrutement/answer',{token,index:i,text:i===3?'':'x'.repeat(90),signals:{keystrokes:90}})).data;
  }
  assert.deepEqual(last,{done:true,firstName:'Ada'});
  assert.equal(calls.n,19,'la réponse vide n’appelle pas le modèle');
  const list=(await call('GET','/api/admin/recrutement')).data;
  const c=list.candidates[0];
  assert.equal(c.email,'ada@example.com');
  assert.equal(c.finalScore,85.5);// 19 × 90 / 20
  assert.equal(c.status,'admitted');
  assert.equal(c.emptyAnswers,1);
  assert.equal(c.totalTimeS,200);
  const d=(await call('GET',`/api/admin/recrutement/${c.id}`)).data;
  assert.equal(d.answers.length,20);
  assert.equal(d.answers[3].score,0);
  assert.equal(d.answers[0].timeSpentS,10);
  // Une seule tentative par email.
  assert.equal((await call('POST','/api/recrutement/start',{...identity,email:'ada@example.com'})).status,409);
});

test('délai : réponse tardive refusée, brouillon reçu à temps conservé, reprise sans remise à zéro du chrono',async()=>{
  const {clock,call}=setup();
  const {token}=(await call('POST','/api/recrutement/start',identity)).data;
  clock.t+=20_000;
  assert.equal((await call('POST','/api/recrutement/draft',{token,index:0,text:'brouillon'})).data.ok,true);
  // Coupure : au retour, le chrono a continué.
  clock.t+=15_000;
  let st=(await call('POST','/api/recrutement/state',{token})).data;
  assert.equal(st.question.index,0);
  assert.equal(st.question.remainingMs,25_000);
  assert.equal(st.question.draft,'brouillon');
  // Réponse arrivée après 60 s + 3 s : refusée, le brouillon est gardé.
  clock.t+=30_000;
  st=(await call('POST','/api/recrutement/answer',{token,index:0,text:'texte final tardif'})).data;
  assert.equal(st.question.index,1);
  assert.equal(st.question.remainingMs,60_000,'le chrono de la question suivante démarre à son envoi');
  const id=(await call('GET','/api/admin/recrutement')).data.candidates[0].id;
  const d=(await call('GET',`/api/admin/recrutement/${id}`)).data;
  assert.equal(d.answers[0].answer,'brouillon');
  assert.equal(d.answers[0].late,true);
  assert.equal(d.answers[0].timeSpentS,60);
  // Onglet fermé longtemps : la question en cours est close, la suivante est servie.
  clock.t+=120_000;
  st=(await call('POST','/api/recrutement/state',{token})).data;
  assert.equal(st.question.index,2);
  // Tolérance réseau : 62 s, accepté.
  clock.t+=62_000;
  await call('POST','/api/recrutement/answer',{token,index:2,text:'juste à temps'});
  assert.equal((await call('GET',`/api/admin/recrutement/${id}`)).data.answers[2].answer,'juste à temps');
});

test('JSON invalide deux fois : score null et statut à corriger manuellement',async()=>{
  const {clock,calls,call}=setup();
  const {token}=(await call('POST','/api/recrutement/start',identity)).data;
  for(let i=0;i<20;i++){clock.t+=5000;await call('POST','/api/recrutement/answer',{token,index:i,text:i===0?'je casse':'court'})}
  const c=(await call('GET','/api/admin/recrutement')).data.candidates[0];
  assert.equal(c.status,'manual_review');
  assert.equal(calls.n,21);
  const d=(await call('GET',`/api/admin/recrutement/${c.id}`)).data;
  assert.equal(d.answers[0].score,null);
});

test('routes admin protégées, entrées refusées',async()=>{
  const {call}=setup(false);
  assert.equal((await call('GET','/api/admin/recrutement')).status,403);
  const {call:c2}=setup();
  assert.equal((await c2('POST','/api/recrutement/start',{...identity,confirm:false})).status,400);
  assert.equal((await c2('POST','/api/recrutement/start',{...identity,email:'pas-un-email'})).status,400);
  assert.equal((await c2('POST','/api/recrutement/state',{token:'faux'})).status,401);
});

test('indice de suspicion et validation du JSON de correction',()=>{
  const base:AnswerRow={candidate_id:'c',question_index:0,question_text:'',answer_text:'',sent_at:'',answered_at:'',time_spent_s:30,paste_attempts:0,tab_switches:0,keystrokes:0,max_single_insert:0,score:null,correct_points:[],errors:[],ai_comment:'',first_input_ms:null,pasted_chars:0};
  assert.equal(suspicionOf([{...base,answer_text:'abc',keystrokes:3}]).level,'low');
  assert.equal(suspicionOf([{...base,paste_attempts:1,tab_switches:2}]).level,'medium');
  const injected={...base,answer_text:'y'.repeat(400),keystrokes:5,max_single_insert:400,time_spent_s:10};
  const s=suspicionOf([injected]);
  assert.equal(s.level,'high');
  assert.equal(s.signals.length,3);
  assert.deepEqual(parseGrade('```json\n{"score": 72, "points_justes": ["a"], "erreurs_ou_manques": [], "commentaire": "ok"}\n```'),{score:72,points_justes:['a'],erreurs_ou_manques:[],commentaire:'ok'});
  assert.equal(parseGrade('{"score": 140, "points_justes": [], "erreurs_ou_manques": [], "commentaire": ""}'),null);
  assert.equal(parseGrade('rien'),null);
});

test('résultat montré au candidat : colonnes corrigées, score et verdict, sans critères ni commentaires',async()=>{
  const {clock,call}=setup();
  const {token}=(await call('POST','/api/recrutement/start',identity)).data;
  let r=(await call('POST','/api/recrutement/result',{token})).data;
  assert.equal(r.status,'in_progress');
  assert.equal(r.graded,0);
  assert.equal(r.admitted,null);
  for(let i=0;i<20;i++){clock.t+=5000;await call('POST','/api/recrutement/answer',{token,index:i,text:'x'.repeat(85)})}
  r=(await call('POST','/api/recrutement/result',{token})).data;
  assert.equal(r.graded,20);
  assert.equal(r.columns.length,20);
  assert.deepEqual(r.columns[0],{graded:true,score:85});
  assert.equal(r.finalScore,85);
  assert.equal(r.admitted,true);
  assert.equal(r.threshold,80);
  assert.ok(!JSON.stringify(r).includes('Bien.'),'pas de commentaire IA');
});

test('test rapide : réservé à l’administrateur, 3 questions, sans limite d’une tentative',async()=>{
  const {call:anon}=setup(false);
  assert.equal((await anon('POST','/api/recrutement/start',{quick:true})).status,403);
  const {clock,call}=setup();
  for(let n=0;n<2;n++){
    const s=(await call('POST','/api/recrutement/start',{quick:true})).data;
    assert.equal(s.question.total,3);
    assert.equal(s.question.text,'Quelle entreprise a créé ChatGPT ?');
    let last=s;
    for(let i=0;i<3;i++){clock.t+=3000;last=(await call('POST','/api/recrutement/answer',{token:s.token,index:i,text:'a'.repeat(90)})).data}
    assert.equal(last.done,true);
    const r=(await call('POST','/api/recrutement/result',{token:s.token})).data;
    assert.equal(r.total,3);
    assert.equal(r.finalScore,90);
  }
  const list=(await call('GET','/api/admin/recrutement')).data.candidates;
  assert.equal(list.length,2);
  assert.ok(list.every((c:{quick:boolean,total:number})=>c.quick&&c.total===3));
});
