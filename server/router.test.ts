import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SETTINGS} from './config.ts';
import {classify, type RouteInput} from './router.ts';

const route=(text:string,extra:Partial<RouteInput>={},settings=DEFAULT_SETTINGS)=>classify({text,attachments:[],historyTurns:0,...extra},settings).tier;

test('questions simples → Haiku', ()=>{
  assert.equal(route('Quelle est la définition de la photosynthèse ?'),'haiku');
  assert.equal(route('Que veut dire « procrastiner » ?'),'haiku');
  assert.equal(route('Traduis « good morning, how are you » en espagnol'),'haiku');
  assert.equal(route('Qui a écrit Les Misérables ?'),'haiku');
  assert.equal(route('Donne-moi un synonyme de rapide'),'haiku');
});

test('la longueur ne décide pas : une longue correction d’orthographe reste simple', ()=>{
  const paragraph='Hier je suis aller au marcher avec mes amis et nous avons acheter des pomme. '.repeat(25);
  assert.equal(route(`Corrige les fautes d’orthographe de ce texte : ${paragraph}`),'haiku');
});

test('la longueur ne décide pas : une demande courte mais avancée va à Opus', ()=>{
  assert.equal(route('Démontre par récurrence que 2^n > n, puis en déduire la limite.'),'opus');
  assert.equal(route('Diagonalise A et démontre que A est inversible.'),'opus');
});

test('explications, exercices, rédaction → Sonnet (par défaut)', ()=>{
  assert.equal(route('Explique-moi la photosynthèse'),'sonnet');
  assert.equal(route('Résous cet exercice : f(x) = x² + 3x, calcule la dérivée et le tableau de variations.'),'sonnet');
  assert.equal(route('Aide-moi à rédiger l’introduction de ma dissertation sur la liberté'),'sonnet');
  assert.equal(route('Comment fonctionne une pile en chimie ?'),'sonnet');
  assert.equal(route('Fais-moi une fiche de révision sur la Révolution française'),'sonnet');
  // Cas ambigu : en cas de doute, Sonnet.
  assert.equal(route('J’ai un contrôle demain sur les fractions'),'sonnet');
});

test('raisonnements avancés → Opus', ()=>{
  assert.equal(route('Résous l’équation différentielle y\'\' + 4y = sin(x) et étudie la convergence de la série entière associée.'),'opus');
  assert.equal(route('Exercice de prépa : 1) montrer que f est continue 2) en déduire que la suite converge 3) calculer la limite'),'opus');
  assert.equal(route('Explique le mécanisme réactionnel de la substitution nucléophile et démontre la loi de vitesse.'),'opus');
});

test('une demande de réponse simple fait baisser le score', ()=>{
  assert.equal(route('Explique simplement ce qu’est une limite en une phrase'),'sonnet');
});

test('un document joint n’est jamais confié à Haiku', ()=>{
  assert.equal(route('Quelle est la définition donnée dans ce document ?',{attachments:[{kind:'pdf',bytes:200_000}]}),'sonnet');
  assert.equal(route('Fais une analyse approfondie de ce document et compare les documents',{attachments:[{kind:'pdf',bytes:200_000},{kind:'pdf',bytes:300_000}]}),'sonnet');
  assert.equal(route('Fais une analyse approfondie et critique, en justifiant chaque étape, de cette démonstration',{attachments:[{kind:'pdf',bytes:200_000}]}),'opus');
});

test('le contexte de la conversation compte', ()=>{
  assert.equal(route('Je comprends pas l’étape 2',{previousTier:'opus',historyTurns:2}),'opus');
  assert.equal(route('Et pour la question 3 ?',{previousTier:'sonnet',historyTurns:2}),'sonnet');
  assert.equal(route('Merci !',{previousTier:'opus',historyTurns:2}),'haiku');
  // Sans conversation en cours, pas d’héritage.
  assert.equal(route('Je comprends pas l’étape 2'),'sonnet');
});

test('les mots-clés et le seuil réglés par l’admin sont appliqués', ()=>{
  const s={...DEFAULT_SETTINGS,extraOpusKeywords:['théorème de stokes'],opusThreshold:2};
  assert.equal(route('Applique le théorème de Stokes à ce champ',{},s),'opus');
  const h={...DEFAULT_SETTINGS,extraHaikuKeywords:['date de']};
  assert.equal(route('La date de la bataille de Marignan ?',{},h),'haiku');
});

test('niveau par défaut réglé par l’admin pour les cas sans signal net', ()=>{
  const s={...DEFAULT_SETTINGS,defaultTier:'haiku' as const};
  assert.equal(route('J’ai un contrôle demain sur les fractions',{},s),'haiku');
  // Un signal de complexité garde au moins Sonnet.
  assert.equal(route('Explique les limites et les asymptotes',{},s),'sonnet');
});
