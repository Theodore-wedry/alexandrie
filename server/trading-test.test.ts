import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {createTradingTest, fileTradingRepo, permutation, QUESTIONS, scoreAttempt, TOTAL_SECONDS} from './trading-test.ts';
import {verdictOf} from '../src/lib/recruitment/trading-grades.ts';
import {HttpError} from './api.ts';

function setup(admin=true,mails:{to:string,subject:string}[]=[]){
  const clock={t:Date.UTC(2026,10,7,10)};
  const repo=fileTradingRepo(null);
  const t=createTradingTest({
    repo,now:()=>clock.t,
    requireAdmin:()=>{if(!admin)throw new HttpError(403,'forbidden','Accès réservé à l’administrateur.')},
    mailer:()=>({send:async(to,subject)=>{mails.push({to,subject})}}),
  });
  async function call(method:string,url:string,body?:unknown){
    const req=Object.assign(Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]),{
      method,url,headers:{'content-type':'application/json'},socket:{remoteAddress:'127.0.0.1'},
    }) as unknown as IncomingMessage;
    let status=0,out='';
    const res={statusCode:0,setHeader(){},getHeader(){},end(s:string){status=res.statusCode;out=s}} as unknown as ServerResponse&{statusCode:number};
    assert.equal(await t.handle(req,res),true);
    return {status,data:out.startsWith('﻿')?out:JSON.parse(out)};
  }
  return {clock,call,repo};
}

/** Réponses (index affiché 0-3) qui donnent toutes les bonnes réponses, en retrouvant l’index affiché depuis la graine. */
const allCorrect=(seed:string)=>QUESTIONS.map((q,i)=>permutation(seed,i).indexOf(q.correct));

test('barème : 50/50 bonnes réponses donne 100 % partout et elite = 5',()=>{
  const seed='abc';
  const {themePct,globalPct,elite}=scoreAttempt(seed,allCorrect(seed));
  assert.equal(globalPct,100);
  assert.equal(elite,5);
  for(const v of Object.values(themePct))assert.equal(v,100);
});

test('barème : aucune bonne réponse donne 0 partout',()=>{
  const seed='xyz';
  const {themePct,globalPct,elite}=scoreAttempt(seed,QUESTIONS.map(()=>null));
  assert.equal(globalPct,0);
  assert.equal(elite,0);
  for(const v of Object.values(themePct))assert.equal(v,0);
});

test('verdict : 80 % partout, tous thèmes ≥ 50 %, elite ≥ 2 → Classe A',()=>{
  const v=verdictOf(80,{marches:50,probas:50,options:50,risque:50,decision:100},2);
  assert.equal(v.admitted,true);assert.equal(v.grade,'A');
});

test('verdict : 79 % (juste sous 80) ne donne pas la Classe A',()=>{
  const v=verdictOf(79,{marches:80,probas:80,options:80,risque:80,decision:80},5);
  assert.notEqual(v.grade,'A');
  // 79 % ≥ 65 % et tous les thèmes ≥ 40 % : admis en Classe B.
  assert.equal(v.admitted,true);assert.equal(v.grade,'B');
});

test('verdict : un thème à 49 % (sous 50 %) fait tomber de la Classe A à la Classe B',()=>{
  const v=verdictOf(90,{marches:49,probas:90,options:90,risque:90,decision:90},5);
  assert.notEqual(v.grade,'A');
  assert.equal(v.admitted,true);assert.equal(v.grade,'B');
});

test('verdict : elite à 1 (sous le seuil de 2) empêche la Classe A',()=>{
  const v=verdictOf(90,{marches:90,probas:90,options:90,risque:90,decision:90},1);
  assert.notEqual(v.grade,'A');
  assert.equal(v.admitted,true);assert.equal(v.grade,'B');
});

test('verdict : sous les deux seuils → non admis',()=>{
  const v=verdictOf(50,{marches:50,probas:50,options:50,risque:50,decision:50},0);
  assert.equal(v.admitted,false);assert.equal(v.grade,null);
});

test('la charge utile envoyée au navigateur ne contient aucune bonne réponse',async()=>{
  const {call}=setup();
  const {data}=await call('POST','/api/recrutement/trading/debut',{email:'candidat@exemple.fr'});
  const raw=JSON.stringify(data);
  assert.equal(data.questions.length,20);
  for(const q of data.questions){
    assert.equal(Object.keys(q).sort().join(','),'index,options,text,theme');
    assert.equal(q.options.length,4);
  }
  // Aucune des bonnes réponses (texte exact de l’option correcte) ne doit fuiter nommément hors de la liste des options déjà envoyées.
  assert.equal(/correct|explanation|explication/i.test(raw),false);
});

test('un test en cours ne peut pas être repris ni relancé à partir du seul email (quelqu’un d’autre le connaît peut-être)',async()=>{
  const {call}=setup();
  const email='deuxieme@exemple.fr';
  const started=await call('POST','/api/recrutement/trading/debut',{email});
  const again=await call('POST','/api/recrutement/trading/debut',{email});
  assert.equal(again.status,409);
  await call('POST','/api/recrutement/trading/reponses',{attemptId:started.data.attemptId,answers:QUESTIONS.map(()=>0)});
  const afterSubmit=await call('POST','/api/recrutement/trading/debut',{email});
  assert.equal(afterSubmit.status,409);
});

test('une soumission arrivée après 26 minutes est refusée',async()=>{
  const {call,clock}=setup();
  const started=await call('POST','/api/recrutement/trading/debut',{email:'retard@exemple.fr'});
  clock.t+=(TOTAL_SECONDS+61)*1000; // 25 min + 61 s : au-delà de la minute de tolérance.
  const r=await call('POST','/api/recrutement/trading/reponses',{attemptId:started.data.attemptId,answers:QUESTIONS.map(()=>0)});
  assert.equal(r.status,410);
});

test('une soumission dans la minute de tolérance après 25 minutes est acceptée',async()=>{
  const {call,clock}=setup();
  const started=await call('POST','/api/recrutement/trading/debut',{email:'juste-a-temps@exemple.fr'});
  clock.t+=(TOTAL_SECONDS+30)*1000;
  const r=await call('POST','/api/recrutement/trading/reponses',{attemptId:started.data.attemptId,answers:QUESTIONS.map(()=>0)});
  assert.equal(r.status,200);
});

test('résultat : non soumis avant la fin, puis verdict et corrigé complet après la réponse',async()=>{
  const {call}=setup();
  const started=await call('POST','/api/recrutement/trading/debut',{email:'parfait@exemple.fr'});
  const before=await call('GET',`/api/recrutement/trading/resultat?id=${started.data.attemptId}`);
  assert.equal(before.data.done,false);
  const r=await call('POST','/api/recrutement/trading/reponses',{attemptId:started.data.attemptId,answers:QUESTIONS.map(()=>0)});
  assert.equal(r.status,200);
  assert.equal(typeof r.data.globalPct,'number');
  assert.equal(typeof r.data.admitted,'boolean');
  assert.equal(r.data.detail.length,20);
  for(const d of r.data.detail)assert.equal(typeof d.explanation,'string');
  const after=await call('GET',`/api/recrutement/trading/resultat?id=${started.data.attemptId}`);
  assert.equal(after.data.done,true);
  assert.equal(after.data.globalPct,r.data.globalPct);
});

test('la confirmation de candidature part toujours vers l’adresse de la tentative, jamais vers une adresse tapée dans le formulaire',async()=>{
  const mails:{to:string,subject:string}[]=[];
  const {call,repo}=setup(true,mails);
  const email='admise@exemple.fr';
  const started=await call('POST','/api/recrutement/trading/debut',{email});
  const attempt=(await repo.byId(started.data.attemptId))!;
  const answers=QUESTIONS.map((q,i)=>permutation(attempt.seed,i).indexOf(q.correct));
  const r=await call('POST','/api/recrutement/trading/reponses',{attemptId:started.data.attemptId,answers});
  assert.equal(r.data.admitted,true);
  const c=await call('POST','/api/recrutement/trading/candidature',{attemptId:started.data.attemptId,firstName:'Ada',lastName:'Lovelace',email:'autre-adresse@ailleurs.fr',link:'',note:''});
  assert.equal(c.status,200);
  assert.equal(mails.length,1);
  assert.equal(mails[0].to,email);
});
