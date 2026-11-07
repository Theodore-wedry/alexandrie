import {randomBytes, randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {HttpError, readBody, send} from './api.ts';
import type {Mailer} from './two-factor.ts';
import {SERVICE, type Supabase} from './supabase.ts';
import {CLASS_A, CLASS_B, THEMES, verdictOf, type TradingTheme} from '../src/lib/recruitment/trading-grades.ts';

/**
 * Test de recrutement « Pupitre trading » (/rejoindre/trading) : 20 questions à choix unique, entièrement
 * déterministe (aucun appel au modèle, aucun quota IA consommé). Moteur séparé du test IA et du test trader
 * existants (server/recruitment*.ts) : barème, chrono et stockage différents, routes propres sous
 * /api/recrutement/trading/*. Ne casse pas les tests existants de /rejoindre.
 *
 * Les bonnes réponses, les explications et l'ordre mélangé des propositions ne quittent jamais le serveur :
 * le navigateur ne reçoit que l'énoncé et les 4 propositions nettoyées.
 */
export const TOTAL_SECONDS=25*60;
/** Tolérance réseau après les 25 minutes : au-delà, la soumission est refusée (le serveur fait foi pour le temps). */
export const GRACE_SECONDS=60;
/** Délai avant de pouvoir repasser le test après un échec (une tentative gardée par adresse, sinon). */
export const RETEST_DAYS=90;

type Q={theme:TradingTheme,coef:1|2|3|4,text:string,options:readonly [string,string,string,string],correct:0|1|2|3,explanation:string};

/** Les 20 questions, dans l'ordre d'affichage (paliers de difficulté croissante, un thème après l'autre). Jamais envoyées en entier au navigateur. */
export const QUESTIONS:readonly Q[]=[
  // Palier 1 — faciles (coef 1)
  {theme:'marches',coef:1,text:'Les taux du marché montent de 100 points de base. Que fait le prix d’une obligation à taux fixe déjà émise ?',
    options:['Il monte','Il baisse','Il ne bouge pas, le coupon est fixe','Cela dépend uniquement de la notation de l’émetteur'],correct:1,
    explanation:'Le prix d’une obligation varie à l’inverse des taux. Le coupon étant figé, c’est le prix qui s’ajuste pour que le rendement rejoigne le marché.'},
  {theme:'probas',coef:1,text:'On lance deux dés à six faces équilibrés. Quelle est la probabilité que la somme fasse 7 ?',
    options:['1/9','5/36','1/6','1/8'],correct:2,
    explanation:'6 combinaisons sur 36, soit 1/6. C’est la somme la plus probable.'},
  {theme:'options',coef:1,text:'Un call très dans la monnaie, proche de l’échéance. Son delta vaut approximativement :',
    options:['0','0,5','1','−1'],correct:2,
    explanation:'Quasi certain d’être exercé, il se comporte comme le sous-jacent : delta ≈ 1.'},
  {theme:'risque',coef:1,text:'Le carnet affiche 99,98 / 100,02. Tu achètes 100 titres au marché puis tu les revends immédiatement au marché, hors commissions. Combien as-tu perdu ?',
    options:['2 €','4 €','0,04 €','400 €'],correct:1,
    explanation:'Tu paies le spread complet, 0,04 € × 100 titres = 4 €.'},
  {theme:'decision',coef:1,text:'Un actif fait +50 % une année, puis −50 % l’année suivante. Performance cumulée ?',
    options:['0 %','−25 %','−50 %','+25 %'],correct:1,
    explanation:'1,5 × 0,5 = 0,75. Les rendements se multiplient, ils ne s’additionnent pas.'},
  // Palier 2 — moyennes (coef 2)
  {theme:'marches',coef:2,text:'Tu es payeur du taux fixe et receveur du variable sur un swap de taux 5 ans. Les taux montent brutalement. Ta position :',
    options:['Gagne de la valeur','Perd de la valeur','Ne bouge pas, les deux jambes se compensent','Dépend seulement de la pente de la courbe'],correct:0,
    explanation:'Tu paies un fixe devenu bon marché et reçois un variable plus élevé. La valeur du swap devient positive pour le payeur de fixe.'},
  {theme:'probas',coef:2,text:'Deux actifs, volatilité annuelle 20 % chacun, corrélation 0,5, pondérés 50/50. Volatilité du portefeuille ?',
    options:['20,0 %','17,3 %','14,1 %','10,0 %'],correct:1,
    explanation:'σ² = 0,25·0,04 + 0,25·0,04 + 2·0,25·0,5·0,04 = 0,03 → σ = 17,32 %.'},
  {theme:'options',coef:2,text:'Sous-jacent à 100, strike 100, échéance 1 an, taux sans risque 2 %, pas de dividende. Le call européen vaut 8,00. Combien vaut le put européen de même strike et même échéance ?',
    options:['8,00','6,02','9,98','10,02'],correct:1,
    explanation:'Parité call-put, C − P = S − K·e^(−rT) = 100 − 98,02 = 1,98, donc P = 8,00 − 1,98 = 6,02.'},
  {theme:'risque',coef:2,text:'Position de 10 M€, volatilité annuelle 16 %, 256 jours de bourse, rendements supposés normaux. VaR 1 jour à 99 % ?',
    options:['160 k€','233 k€','330 k€','1 600 k€'],correct:1,
    explanation:'Volatilité journalière = 16 % / √256 = 1 %. VaR = 2,33 × 1 % × 10 M€ ≈ 233 k€.'},
  {theme:'decision',coef:2,text:'Tu cotes 48 / 52 sur un instrument que tu ne connais pas parfaitement. Un intervenant mieux informé que toi prend immédiatement toute ton offre à 52. Que fais-tu dans la seconde qui suit ?',
    options:['Tu laisses ta cotation inchangée, le marché revient toujours','Tu baisses ta cotation pour racheter moins cher','Tu déplaces ta cotation vers le haut, par exemple 50 / 54','Tu doubles ta taille au même prix pour te refaire'],correct:2,
    explanation:'Un flux agressif sur ton offre est une information. Tu es court face à quelqu’un qui en sait plus : tu remontes ton marché (et tu l’élargis) avant de te faire laver.'},
  // Palier 3 — difficiles (coef 3)
  {theme:'marches',coef:3,text:'Obligation zéro-coupon à 10 ans, rendement 3 %. Les taux montent de 25 points de base. Variation approximative du prix ?',
    options:['−0,25 %','−2,43 %','−2,50 %','−9,71 %'],correct:1,
    explanation:'Duration de Macaulay = 10, duration modifiée = 10 / 1,03 = 9,71. 9,71 × 0,25 % ≈ 2,43 %.'},
  {theme:'probas',coef:3,text:'Un prix part de 100 et suit une marche aléatoire symétrique (pas de dérive). Quelle est la probabilité qu’il touche 110 avant de toucher 80 ?',
    options:['1/2','1/3','2/3','3/4'],correct:2,
    explanation:'Ruine du joueur. P = (100 − 80) / (110 − 80) = 20/30 = 2/3.'},
  {theme:'options',coef:3,text:'Tu vends un straddle à la monnaie et tu le couvres en delta en continu jusqu’à l’échéance. La volatilité implicite à la vente était de 25 %, la volatilité réalisée ressort à 15 %. Ton résultat :',
    options:['Positif','Négatif','Nul, la couverture delta neutralise tout','Dépend uniquement du sens final du sous-jacent'],correct:0,
    explanation:'Court gamma, tu encaisses le theta et tu paies moins cher en rebalancement que ce que l’implicite facturait. Vendre 25 et réaliser 15 est gagnant.'},
  {theme:'risque',coef:3,text:'Pourquoi un risk manager préfère-t-il l’Expected Shortfall à la VaR ?',
    options:['Elle est plus simple à calculer','Elle est sous-additive et mesure la perte moyenne au-delà du seuil','Elle donne toujours un chiffre plus petit, donc moins de capital immobilisé','Elle ne suppose aucune distribution des rendements'],correct:1,
    explanation:'La VaR n’est pas une mesure de risque cohérente (elle peut ne pas être sous-additive) et ne dit rien de ce qui se passe dans la queue. L’ES corrige les deux.'},
  {theme:'decision',coef:3,text:'Un pari paie 2 contre 1 et tu estimes ta probabilité de gain à 40 %. Quelle fraction de ton capital miser selon le critère de Kelly ?',
    options:['5 %','10 %','20 %','40 %'],correct:1,
    explanation:'f = (b·p − q) / b = (2 × 0,4 − 0,6) / 2 = 0,10.'},
  // Palier 4 — très difficiles (coef 4)
  {theme:'marches',coef:4,text:'EUR/USD au comptant à 1,1000. Taux 1 an : 2 % en EUR, 5 % en USD. Quel est le forward 1 an théorique, sans opportunité d’arbitrage ?',
    options:['1,1000','1,0686','1,1324','1,1550'],correct:2,
    explanation:'Parité des taux couverte. F = 1,1000 × 1,05 / 1,02 = 1,1324. La devise au taux le plus élevé se déprécie à terme.'},
  {theme:'probas',coef:4,text:'Un signal détecte 90 % des journées de hausse et se déclenche à tort 10 % des journées sans hausse. 20 % des journées sont des hausses. Le signal vient de se déclencher : quelle est la probabilité d’une hausse ?',
    options:['18 %','45 %','69 %','90 %'],correct:2,
    explanation:'Bayes. (0,9 × 0,2) / (0,9 × 0,2 + 0,1 × 0,8) = 0,18 / 0,26 = 69,2 %.'},
  {theme:'options',coef:4,text:'Comment réplique-t-on au mieux une option binaire (digitale) avec des options vanille ?',
    options:['Un call long seul, de strike identique','Un call spread resserré autour du strike','Un straddle à la monnaie','Un collar financé'],correct:1,
    explanation:'Un call spread de strikes K et K+ε, de taille 1/ε, converge vers la digitale quand ε tend vers 0. C’est aussi pour ça qu’une digitale est sensible au skew.'},
  {theme:'risque',coef:4,text:'Tu dois exécuter un ordre représentant 10 % du volume quotidien moyen du titre. Quel poste de coût domine ?',
    options:['Le spread bid-ask','Les commissions de courtage','L’impact de marché','Les frais de garde'],correct:2,
    explanation:'Au-delà de quelques pourcents du volume, l’impact (permanent + temporaire) écrase le spread et les commissions. C’est tout l’objet des algorithmes d’exécution.'},
  {theme:'decision',coef:4,text:'On t’oblige à coter un prix d’achat et un prix de vente sur une quantité inconnue de toi, et ta contrepartie choisit librement d’acheter ou de vendre. Quelle est ta protection principale ?',
    options:['Coter au milieu de ton estimation, le plus serré possible, pour paraître crédible','Élargir ton spread à proportion de ton incertitude et de l’asymétrie d’information','Réduire ta taille sans toucher au prix','Refuser de coter'],correct:1,
    explanation:'Face à une contrepartie qui a le choix du sens, tu perds en moyenne si ton spread ne paie pas l’anti-sélection. Le spread est le prix de ton ignorance, pas une marge commerciale.'},
];
const TOTAL=QUESTIONS.length;

/* ───────── Mélange des propositions, par tentative et par question (graine stockée, jamais recalculée côté client) ───────── */

/** PRNG déterministe (xmur3 + mulberry32), suffisant pour un mélange non critique sur le plan cryptographique. */
function prng(seed:string){
  let h=1779033703^seed.length;
  for(let i=0;i<seed.length;i++){h=Math.imul(h^seed.charCodeAt(i),3432918353);h=h<<13|h>>>19}
  return ()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);h^=h>>>16;return (h>>>0)/4294967296};
}
/** `perm[position affichée]` = index d’origine de la proposition montrée à cette position. */
export function permutation(seed:string,questionIndex:number):[number,number,number,number]{
  const rnd=prng(`${seed}:${questionIndex}`);
  const arr=[0,1,2,3];
  for(let i=arr.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]]}
  return arr as [number,number,number,number];
}
const shuffledOptions=(q:Q,seed:string,index:number)=>permutation(seed,index).map(i=>q.options[i]);

/* ───────── Barème ───────── */

type ThemeScores=Record<TradingTheme,number>;
export function scoreAttempt(seed:string,answers:(number|null)[]){
  const points:Record<TradingTheme,number>={marches:0,probas:0,options:0,risque:0,decision:0};
  let elite=0;
  QUESTIONS.forEach((q,i)=>{
    const chosen=answers[i];
    const correctDisplayIndex=permutation(seed,i).indexOf(q.correct);
    const correct=chosen!==null&&chosen===correctDisplayIndex;
    if(correct){points[q.theme]+=q.coef;if(q.coef===4)elite++}
  });
  const themePct=Object.fromEntries(THEMES.map(t=>[t.id,Math.round(points[t.id]/10*100)])) as ThemeScores;
  const globalPct=Math.round(THEMES.reduce((s,t)=>s+points[t.id],0)/50*100);
  return {themePct,globalPct,elite};
}

/* ───────── Stockage : Supabase (production) ou fichier JSON local ───────── */

export type Candidacy={firstName:string,lastName:string,email:string,link:string,note:string,sentAt:string};
export type TradingAttempt={
  id:string,email:string,seed:string,started_at:string,deadline_at:string,submitted_at:string|null,
  answers:(number|null)[]|null,theme_scores:ThemeScores|null,final_score:number|null,elite:number|null,
  admitted:boolean|null,grade:'A'|'B'|null,expired:boolean,candidacy:Candidacy|null,
};

export type TradingRepo={
  byId:(id:string)=>Promise<TradingAttempt|null>,
  /** Dernière tentative pour cette adresse (une par adresse à un instant donné, retentable après 90 jours si refusé). */
  latestByEmail:(email:string)=>Promise<TradingAttempt|null>,
  insert:(row:TradingAttempt)=>Promise<TradingAttempt>,
  update:(id:string,patch:Partial<TradingAttempt>)=>Promise<void>,
  list:()=>Promise<TradingAttempt[]>,
};

export function supabaseTradingRepo(sb:Supabase):TradingRepo{
  const T='trading_test_attempts';
  const eq=(v:string)=>`eq.${encodeURIComponent(v)}`;
  return {
    async byId(id){return (await sb.rest.select<TradingAttempt>(T,`select=*&id=${eq(id)}&limit=1`,SERVICE))[0]??null},
    async latestByEmail(email){return (await sb.rest.select<TradingAttempt>(T,`select=*&email=${eq(email)}&order=started_at.desc&limit=1`,SERVICE))[0]??null},
    async insert(row){return (await sb.rest.insert<TradingAttempt>(T,row,SERVICE))[0]},
    async update(id,patch){await sb.rest.update(T,`id=${eq(id)}`,patch,SERVICE)},
    async list(){return sb.rest.select<TradingAttempt>(T,'select=*&order=started_at.desc&limit=5000',SERVICE)},
  };
}

export function fileTradingRepo(file:string|null):TradingRepo{
  let attempts:TradingAttempt[]=[];
  if(file)try{attempts=JSON.parse(readFileSync(file,'utf8')).attempts??[]}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
  const save=()=>{if(file){mkdirSync(dirname(file),{recursive:true});writeFileSync(file,JSON.stringify({attempts}))}};
  const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
  return {
    async byId(id){return copy(attempts.find(a=>a.id===id)??null)},
    async latestByEmail(email){
      const rows=attempts.filter(a=>a.email===email).sort((a,b)=>b.started_at.localeCompare(a.started_at));
      return copy(rows[0]??null);
    },
    async insert(row){attempts.push(copy(row));save();return copy(row)},
    async update(id,patch){const a=attempts.find(x=>x.id===id);if(a){Object.assign(a,copy(patch));save()}},
    async list(){return copy([...attempts].sort((a,b)=>b.started_at.localeCompare(a.started_at)))},
  };
}

/* ───────── Routes ───────── */

export type TradingDeps={repo:TradingRepo,requireAdmin:(req:IncomingMessage)=>unknown,mailer?:()=>Mailer|null,now?:()=>number};

const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean=(v:unknown,max:number)=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max):'';
const iso=(ms:number)=>new Date(ms).toISOString();
const ms=(s:string)=>Date.parse(s);
const DAY=86_400_000;

export function createTradingTest(deps:TradingDeps){
  const {repo}=deps;
  const now=()=>deps.now?.()??Date.now();

  const cleanedQuestions=(seed:string)=>QUESTIONS.map((q,i)=>({index:i,theme:q.theme,text:q.text,options:shuffledOptions(q,seed,i)}));

  function payloadFor(a:TradingAttempt){
    return {
      attemptId:a.id,totalSeconds:TOTAL_SECONDS,
      startedAt:ms(a.started_at),deadlineAt:ms(a.deadline_at),
      questions:cleanedQuestions(a.seed),
    };
  }

  /** Clôt une tentative dont le temps est écoulé sans soumission : comptée non admise, pour le délai de 90 jours. */
  async function finalizeExpired(a:TradingAttempt){
    await repo.update(a.id,{submitted_at:a.deadline_at,answers:[],theme_scores:{marches:0,probas:0,options:0,risque:0,decision:0},final_score:0,elite:0,admitted:false,grade:null,expired:true});
  }

  async function start(body:Record<string,unknown>){
    const email=clean(body.email,120).toLowerCase();
    if(!EMAIL.test(email))throw new HttpError(400,'email','Adresse email invalide.');
    let existing=await repo.latestByEmail(email);
    // Une tentative en cours n'est jamais renvoyée à partir du seul email (ça laisserait n'importe qui reprendre
    // le test ou la tentative de quelqu'un d'autre) : le navigateur garde le nécessaire pour reprendre dans
    // sessionStorage (voir TradingTest.tsx) ; sans lui, impossible de continuer avant la fin du délai.
    if(existing&&!existing.submitted_at){
      if(now()<=ms(existing.deadline_at)+GRACE_SECONDS*1000)throw new HttpError(409,'already','Un test est déjà en cours pour cette adresse.');
      await finalizeExpired(existing);
      existing={...existing,submitted_at:existing.deadline_at,admitted:false};
    }
    if(existing){
      if(existing.admitted)throw new HttpError(409,'already','Vous avez déjà passé ce test et avez été admis(e). On revient vers vous.');
      const sinceDays=(now()-ms(existing.started_at))/DAY;
      if(sinceDays<RETEST_DAYS)throw new HttpError(409,'retest',`Vous avez déjà passé ce test. Vous pourrez le repasser dans ${Math.ceil(RETEST_DAYS-sinceDays)} jour(s).`);
    }
    const seed=randomBytes(16).toString('hex');
    const startedAt=now();
    const row:TradingAttempt={
      id:randomUUID(),email,seed,started_at:iso(startedAt),deadline_at:iso(startedAt+TOTAL_SECONDS*1000),submitted_at:null,
      answers:null,theme_scores:null,final_score:null,elite:null,admitted:null,grade:null,expired:false,candidacy:null,
    };
    const saved=await repo.insert(row);
    return payloadFor(saved);
  }

  function parseAnswers(body:Record<string,unknown>):(number|null)[]{
    const raw=Array.isArray(body.answers)?body.answers:[];
    return Array.from({length:TOTAL},(_,i)=>{
      const v=raw[i];
      return typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=3?v:null;
    });
  }

  async function submit(body:Record<string,unknown>){
    const id=clean(body.attemptId,100);
    const a=await repo.byId(id);
    if(!a)throw new HttpError(404,'not_found','Tentative introuvable.');
    if(a.submitted_at)return result(a);
    // Le serveur est seul juge du temps : une soumission arrivée trop tard est refusée (pas de retour en arrière possible de toute façon).
    if(now()>ms(a.deadline_at)+GRACE_SECONDS*1000){
      await finalizeExpired(a);
      throw new HttpError(410,'late','Temps écoulé : votre réponse est arrivée trop tard. Le test ne peut pas être repassé avant 90 jours.');
    }
    const answers=parseAnswers(body);
    const {themePct,globalPct,elite}=scoreAttempt(a.seed,answers);
    const verdict=verdictOf(globalPct,themePct,elite);
    const patch:Partial<TradingAttempt>={
      submitted_at:iso(now()),answers,theme_scores:themePct,final_score:globalPct,elite,
      admitted:verdict.admitted,grade:verdict.grade,
    };
    await repo.update(id,patch);
    return result({...a,...patch});
  }

  /** Résultat envoyé au candidat (et à la page partageable par lien) : jamais la bonne réponse brute, mais le corrigé complet (attendu après le test). */
  function result(a:TradingAttempt){
    if(!a.submitted_at)return {done:false};
    const themePct=a.theme_scores!,globalPct=a.final_score!,elite=a.elite!;
    const verdict=verdictOf(globalPct,themePct,elite);
    return {
      done:true,attemptId:a.id,globalPct,themePct,elite,admitted:verdict.admitted,grade:verdict.grade,className:verdict.className,
      retestInDays:verdict.admitted?null:Math.max(0,Math.ceil(RETEST_DAYS-(now()-ms(a.started_at))/DAY)),
      candidacySent:Boolean(a.candidacy),
      detail:QUESTIONS.map((q,i)=>{
        const perm=permutation(a.seed,i);
        const chosen=a.answers?.[i]??null;
        return {
          index:i,theme:q.theme,text:q.text,options:perm.map(o=>q.options[o]),
          chosen,correctIndex:perm.indexOf(q.correct),correct:chosen!==null&&chosen===perm.indexOf(q.correct),
          explanation:q.explanation,
        };
      }),
    };
  }

  async function getResult(id:string){
    const a=await repo.byId(clean(id,100));
    if(!a)throw new HttpError(404,'not_found','Résultat introuvable.');
    return result(a);
  }

  function confirmCandidacy(email:string,firstName:string){
    const mailer=deps.mailer?.();
    if(!mailer)return;
    const line=`Ta candidature pour rejoindre l’équipe (Pupitre trading) est enregistrée. On revient vers toi rapidement.`;
    const html=`<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px 24px;color:#121413">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Alexandrie<span style="color:#1f7a47">.</span></p>
<p style="font-size:15px;margin:0 0 12px">Bonjour ${firstName.replace(/[<>&"]/g,'')},</p>
<p style="font-size:15px;line-height:1.6;margin:0">${line}</p></div>`;
    mailer.send(email,'Candidature Pupitre trading · Alexandrie',line,html)
      .catch(e=>console.error('[alexandrie] email de candidature trading non envoyé :',e instanceof Error?e.message:e));
  }

  async function candidacy(body:Record<string,unknown>){
    const id=clean(body.attemptId,100);
    const a=await repo.byId(id);
    if(!a)throw new HttpError(404,'not_found','Tentative introuvable.');
    if(!a.submitted_at||!a.admitted)throw new HttpError(409,'not_admitted','Cette candidature n’est pas disponible pour cette tentative.');
    if(a.candidacy)return {ok:true};
    const firstName=clean(body.firstName,60),lastName=clean(body.lastName,60),email=clean(body.email,120)||a.email,link=clean(body.link,300),note=clean(body.note,600);
    if(!firstName||!lastName)throw new HttpError(400,'name','Indique ton prénom et ton nom.');
    if(!EMAIL.test(email))throw new HttpError(400,'email','Adresse email invalide.');
    const row:Candidacy={firstName,lastName,email,link,note,sentAt:iso(now())};
    await repo.update(id,{candidacy:row});
    // Confirmation envoyée à l'adresse de la tentative elle-même, jamais à l'adresse de contact tapée dans le
    // formulaire : sinon n'importe qui pourrait se servir de ce formulaire pour faire écrire Alexandrie à un tiers.
    confirmCandidacy(a.email,firstName);
    return {ok:true};
  }

  /* ——— Administration ——— */

  const STATUS=(a:TradingAttempt)=>!a.submitted_at?'En cours':a.expired?'Hors délai':a.admitted?`Admis (${a.grade})`:'Non admis';
  function summary(a:TradingAttempt){
    return {
      id:a.id,email:a.email,startedAt:ms(a.started_at),submittedAt:a.submitted_at?ms(a.submitted_at):null,
      globalPct:a.final_score,themePct:a.theme_scores,elite:a.elite,admitted:a.admitted,grade:a.grade,expired:a.expired,
      status:STATUS(a),candidacy:a.candidacy,
    };
  }
  async function list(){return {total:TOTAL,themes:THEMES,classes:{A:CLASS_A,B:CLASS_B},attempts:(await repo.list()).map(summary)}}

  const csvCell=(v:unknown)=>{const s=v===null||v===undefined?'':String(v);return /[",;\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
  async function csv(){
    const {attempts}=await list();
    const head=['Email','Date','Score global','Marchés','Probas','Options','Risque','Décision','Élite (/5)','Classe','Statut','Candidature'];
    const rows=attempts.map(a=>[a.email,new Date(a.startedAt).toISOString(),a.globalPct??'',a.themePct?.marches??'',a.themePct?.probas??'',a.themePct?.options??'',a.themePct?.risque??'',a.themePct?.decision??'',a.elite??'',a.grade??'',a.status,a.candidacy?'oui':'non']);
    return '﻿'+[head,...rows].map(r=>r.map(csvCell).join(';')).join('\r\n');
  }

  async function handle(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
    const url=(req.url??'').split('?')[0];
    const method=req.method??'GET';
    const pub=url.startsWith('/api/recrutement/trading/');
    const admin=url==='/api/admin/trading'||url.startsWith('/api/admin/trading/');
    if(!pub&&!admin)return false;
    try{
      if(pub){
        if(url==='/api/recrutement/trading/resultat'&&method==='GET'){
          const id=new URL(req.url??'',`http://x`).searchParams.get('id')??'';
          return send(res,200,await getResult(id)),true;
        }
        if(method!=='POST')throw new HttpError(405,'method','Méthode non autorisée.');
        const body=(await readBody(req)??{}) as Record<string,unknown>;
        if(url==='/api/recrutement/trading/debut')return send(res,201,await start(body)),true;
        if(url==='/api/recrutement/trading/reponses')return send(res,200,await submit(body)),true;
        if(url==='/api/recrutement/trading/candidature')return send(res,200,await candidacy(body)),true;
        throw new HttpError(404,'not_found','Ressource introuvable.');
      }
      deps.requireAdmin(req);
      if(url==='/api/admin/trading'&&method==='GET')return send(res,200,await list()),true;
      if(url==='/api/admin/trading/export'&&method==='GET'){
        res.statusCode=200;
        res.setHeader('Content-Type','text/csv; charset=utf-8');
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Content-Disposition',`attachment; filename="alexandrie-trading-${new Date(now()).toISOString().slice(0,10)}.csv"`);
        res.end(await csv());
        return true;
      }
      throw new HttpError(404,'not_found','Ressource introuvable.');
    }catch(error){
      if(error instanceof HttpError)return send(res,error.status,{error:error.message,code:error.code}),true;
      const status=(error as {status?:number}).status;
      if(status&&status<500)return send(res,status,{error:(error as Error).message}),true;
      console.error('[alexandrie] Pupitre trading :',error);
      return send(res,500,{error:'Erreur du serveur. Réessaie dans un instant.',code:'server'}),true;
    }
  }

  return {handle};
}
