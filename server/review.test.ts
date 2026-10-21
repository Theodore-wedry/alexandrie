import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diffLines, languageOf, linesOf, parseReview} from '../src/lib/review.ts';

test('revue : code corrigé et corrections lus dans la réponse', ()=>{
  const r=parseReview('```html\n<p>Bonjour</p>\n```\n```json\n{"resume":"Bien.","corrections":[{"lignes":"1","probleme":"Balise non fermée","correction":"Ajout de </p>","pourquoi":"Une balise ouverte se ferme."}]}\n```');
  assert.ok(r);
  assert.equal(r.corrected,'<p>Bonjour</p>');
  assert.equal(r.language,'html');
  assert.equal(r.summary,'Bien.');
  assert.deepEqual(r.corrections,[{lines:'1',problem:'Balise non fermée',fix:'Ajout de </p>',why:'Une balise ouverte se ferme.'}]);
});

test('revue : JSON illisible → corrections vides, sans planter ; aucune réponse exploitable → null', ()=>{
  assert.deepEqual(parseReview('```css\na{}\n```\n```json\n{oups\n```')?.corrections,[]);
  assert.equal(parseReview('Pas de code ici.'),null);
});

test('revue : lignes concernées', ()=>{
  assert.deepEqual(linesOf('3'),[3]);
  assert.deepEqual(linesOf('12-14'),[12,13,14]);
  assert.deepEqual(linesOf('2, 5'),[2,5]);
});

test('revue : différence côte à côte (modifiée, ajoutée, identique)', ()=>{
  const rows=diffLines('a\nb\nc','a\nB\nc\nd');
  assert.deepEqual(rows.map(r=>r.kind),['same','changed','same','added']);
  assert.equal(rows[1].left?.text,'b');
  assert.equal(rows[1].right?.text,'B');
  assert.equal(rows[3].right?.n,4);
});

test('revue : langage deviné par l’extension', ()=>{
  assert.equal(languageOf('index.PHP'),'php');
  assert.equal(languageOf('notes'),'');
});
