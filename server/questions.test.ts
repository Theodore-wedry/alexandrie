import {test} from 'node:test';
import assert from 'node:assert/strict';
import {questionBlock} from './questions.ts';

test('poser_question : bloc transmis au navigateur', ()=>{
  const block=questionBlock(JSON.stringify({question:' Quel est le nom du site ? ',choix:['Paris Foot','Mon site',' ','Autre idée','E','F']}));
  assert.ok(block);
  const json=JSON.parse(block.match(/```question\n(.*)\n```/)![1]);
  assert.deepEqual(json,{question:'Quel est le nom du site ?',choix:['Paris Foot','Mon site','Autre idée','E']});
});

test('poser_question : appel inutilisable ignoré', ()=>{
  assert.equal(questionBlock('{"question":"Oui ?","choix":["seul"]}'),null);
  assert.equal(questionBlock('{"choix":["a","b"]}'),null);
  assert.equal(questionBlock('{pas du json'),null);
});
