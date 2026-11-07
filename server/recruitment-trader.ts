import {randomInt} from 'node:crypto';
import type {RecruitQuestion} from './recruitment-questions.ts';

/**
 * Test trader (/recrutement/trader) : 7 questions, niveau visé intermédiaire.
 * Fichier serveur uniquement : le navigateur reçoit une question à la fois, jamais la bonne réponse ni la grille.
 * Q1 et Q2 sont tirées au hasard pour chaque candidat (chiffres gardés dans `variant`) : partager les réponses ne sert à rien.
 */
export type TraderVariant={q1:{capital:number,risk:number,entry:number,stop:number},q2:{win:number,rr:number}};

/** Score total à partir duquel on propose un entretien, et seuil de « à discuter ». */
export const TRADER_INTERVIEW=70,TRADER_DISCUSS=50;

const pick=<T>(list:readonly T[])=>list[randomInt(list.length)];
const round2=(n:number)=>Math.round(n*100)/100;
const fr=(n:number,dec=0)=>n.toLocaleString('fr-FR',{minimumFractionDigits:dec,maximumFractionDigits:Math.max(dec,2)}).replace(/ /g,' ');
const eur=(n:number)=>`${fr(n,Number.isInteger(n)?0:2)} €`;
const pct=(n:number)=>`${fr(n)} %`;

/** Nombre d’actions : risque en euros / risque par action, arrondi à l’action inférieure. */
export const q1Expected=(v:TraderVariant['q1'])=>Math.floor(round2(v.capital*v.risk/100)/round2(v.entry-v.stop)+1e-9);
/** Espérance en R : gain × taux de réussite − perte × taux d’échec. */
export const q2Expected=(v:TraderVariant['q2'])=>Math.round((v.win/100*v.rr-(1-v.win/100))*100)/100;

/** Combinaisons de Q2 dont l’espérance tombe juste au dixième (et n’est pas nulle). */
const Q2_COMBOS=[30,35,40,45,50,55,60].flatMap(win=>[1.5,2,2.5,3].map(rr=>({win,rr})))
  .filter(v=>{const e=q2Expected(v)*10;return Math.abs(e-Math.round(e))<1e-9&&Math.round(e)!==0});

export function newTraderVariant():TraderVariant{
  for(;;){
    const capital=pick([5000,8000,10000,12000,15000,20000,25000]),risk=pick([0.5,1,1.5,2]);
    const entry=pick([20,35,42,50,64,80,96,120]),dist=pick([0.8,1.2,1.5,2,2.4,3,4]);
    const q1={capital,risk,entry,stop:round2(entry-dist)};
    // Stop à moins de 10 % de l’entrée et au moins 10 actions : un cas réaliste.
    if(dist<=entry*0.1&&q1Expected(q1)>=10)return {q1,q2:pick(Q2_COMBOS)};
  }
}

/** Premier nombre écrit par le candidat : « 66 actions », « +0,6R », « −0.1 R »… */
export function parseNumber(text:string):number|null{
  const m=text.replace(/[−–]/g,'-').replace(/\s/g,'').replace(/(\d),(\d)/g,'$1.$2').match(/[+-]?\d+(?:\.\d+)?/);
  return m?Number(m[0]):null;
}

export type TraderQuestion=RecruitQuestion&{
  kind:'number'|'choice'|'open',seconds:number,points:number,options?:string[],maxLength:number,
  /** Bonne réponse, affichée dans l’admin seulement. */
  expected?:string,
  /** Correction automatique (null : la question est notée par le modèle). */
  check?:(answer:string)=>boolean,
};

const LETTERS=['a','b','c','d'];
const choice=(text:string,options:string[],correct:string,level:string):TraderQuestion=>({
  level,kind:'choice',seconds:60,points:10,maxLength:1,text,options,criteria:'',
  expected:`${correct}) ${options[LETTERS.indexOf(correct)]}`,check:a=>a.trim().toLowerCase()===correct,
});

export function traderQuestions(v:TraderVariant):TraderQuestion[]{
  const e1=q1Expected(v.q1),e2=q2Expected(v.q2);
  const e2txt=`${e2>0?'+':''}${fr(e2,1)}R`;
  return [
    {level:'Gestion du risque',kind:'number',seconds:60,points:10,maxLength:40,criteria:'',
      text:`Compte de ${eur(v.q1.capital)}. Vous risquez ${pct(v.q1.risk)} par trade. Entrée à ${eur(v.q1.entry)}, stop à ${eur(v.q1.stop)}. Combien d’actions achetez-vous ?`,
      expected:`${e1} actions (risque ${eur(round2(v.q1.capital*v.q1.risk/100))} / ${eur(round2(v.q1.entry-v.q1.stop))} par action), tolérance ±1`,
      check:a=>{const n=parseNumber(a);return n!==null&&Math.abs(n-e1)<=1}},
    {level:'Espérance',kind:'number',seconds:60,points:10,maxLength:40,criteria:'',
      text:`Une stratégie gagne ${pct(v.q2.win)} du temps avec un ratio risque/rendement de 1:${fr(v.q2.rr)}. Quelle est l’espérance de gain par trade, exprimée en R ?`,
      expected:`${e2txt} (${fr(v.q2.win/100)} × ${fr(v.q2.rr)} − ${fr(round2(1-v.q2.win/100))} × 1), tolérance ±0,05`,
      check:a=>{const n=parseNumber(a);return n!==null&&Math.abs(n-e2)<=0.05+1e-9}},
    choice('Votre portefeuille perd 20 %. Quelle performance faut-il pour revenir à l’équilibre ?',['+20 %','+22 %','+25 %','+30 %'],'c','Drawdown'),
    choice('Vous êtes vendeur d’un put strike 100 encaissé à 2 €. À l’échéance, le sous-jacent cote 95. Quel est votre P&L par action ?',['+2 €','−3 €','−5 €','−7 €'],'b','Options'),
    choice('Vous avez un stop à 48 € sur une action qui ouvre en gap à 44 € après un résultat. Quelle affirmation est correcte ?',[
      'Un stop market est exécuté vers 44 €, un stop limit à 48 € risque de ne pas être exécuté du tout',
      'Les deux sont exécutés à 48 €',
      'Le stop limit protège mieux car il garantit le prix de sortie',
      'Le stop market garantit une sortie à 48 €',
    ],'a','Exécution'),
    {level:'Gestion d’événement',kind:'open',seconds:120,points:25,maxLength:1200,
      text:'Vous êtes long 3× levier sur un indice. Une publication macroéconomique majeure tombe dans 20 minutes. Décrivez précisément ce que vous faites, et pourquoi.',
      criteria:[
        '+8 : décide AVANT l’événement, avec un plan écrit à l’avance.',
        '+7 : parle de réduction de taille, de couverture, ou d’un stop élargi ou retiré en conscience du risque de slippage.',
        '+5 : mentionne l’élargissement des spreads et le risque de gap, pas seulement la direction.',
        '+5 : raisonne en risque exprimé en % du compte, pas en conviction.',
        'À pénaliser : prédire la direction de la publication, « je laisse courir, on verra », aucune mention du risque d’exécution.',
      ].join('\n')},
    {level:'Esprit critique',kind:'open',seconds:120,points:25,maxLength:1200,
      text:'Un développeur vous présente une stratégie backtestée sur 2020-2024 : 80 % de trades gagnants, Sharpe 2,5, drawdown maximum 4 %, 1 200 trades. Il veut y mettre de l’argent réel demain. Que lui répondez-vous ?',
      criteria:[
        '+7 : identifie le surapprentissage / l’optimisation sur l’historique.',
        '+6 : demande si les frais, spreads et slippage sont inclus.',
        '+6 : note que 2020-2024 est un régime très particulier et demande un test hors échantillon ou sur un autre régime.',
        '+6 : relève l’incohérence 80 % de réussite + drawdown de 4 % (profil typique d’une stratégie à queue de risque : vente de volatilité, martingale, moyenne à la baisse) et demande la distribution des pertes.',
        'À pénaliser : accepter les chiffres tels quels, ne parler que du Sharpe.',
      ].join('\n')},
  ];
}

/** Statut final d’un test trader noté. */
export const traderStatus=(score:number)=>score>=TRADER_INTERVIEW?'admitted' as const:score>=TRADER_DISCUSS?'discuss' as const:'rejected' as const;
