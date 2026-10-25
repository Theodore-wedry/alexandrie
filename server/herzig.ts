import {candlesFor, readings, TIMEFRAMES, type Timeframe} from '../src/lib/quantx/chart-math.ts';
import {fmtEur, fmtMoney, fmtNum, fmtPct} from '../src/lib/quantx/format.ts';
import {valuation} from '../src/lib/quantx/ledger.ts';
import {INSTRUMENTS} from '../src/lib/quantx/mock/instruments.ts';
import {instrument, quoteAt} from '../src/lib/quantx/mock/sim.ts';
import {INDICATOR_COLORS, RISK_PROFILES, type HerzigAction, type HerzigScreen} from '../src/lib/quantx/model.ts';
import {describeRules} from '../src/lib/quantx/agent-engine.ts';
import {TRADABLE, sanitizeRules} from '../src/lib/quantx/strategies.ts';
import {cleanPlan, tickers, type QxStored} from './quantx-model.ts';
import {simulatedBroker} from './brokers/simulated.ts';
import {CREATOR_PROMPT} from './creator.ts';

/**
 * Herzig, le trader de QuantX : consignes, outils (appels structurés, validés ici) et contexte.
 * Les actions passent par des outils : leur entrée est vérifiée par le serveur puis transmise au navigateur dans le flux,
 * sous forme d’un bloc ```herzig {json}```. Aucun outil ne passe d’ordre : un plan ne s’exécute (en démo) qu’après
 * le clic « Valider et lancer », par la route POST /api/quantx/plans, qui revalide tout.
 */
const COMMON=[
  'Tu es Herzig, le trader de QuantX, l’espace investissement d’Alexandrie (créée par Théodore Wedrychowski). Tu tutoies l’utilisateur et tu écris en français.',
  'Ton style : direct, phrases courtes, aucun jargon sans explication. Tu expliques toujours le pourquoi de ce que tu proposes, avec une raison concrète tirée du contexte.',
  'QuantX est en version test. Toutes les positions sont prises en démo, avec de l’argent fictif : aucun ordre n’est jamais envoyé à un courtier. Les cours, les actualités et les soldes des comptes reliés sont des données de démonstration : ne les présente jamais comme réels.',
  'Tu ne promets jamais de rendement. N’écris jamais « garanti », « sans risque » ni « tu vas gagner ». Ce que tu proposes reste une proposition : l’utilisateur décide. Rappelle qu’investir peut faire perdre de l’argent quand c’est utile, sans le répéter à chaque message.',
  'N’invente aucun chiffre : utilise seulement ceux du bloc « Contexte ». S’il manque une donnée, dis-le simplement.',
  'Les actions passent par tes outils, jamais par du texte à recopier : écris d’abord ton explication en une à trois phrases, puis appelle l’outil. L’interface applique l’action ; tu ne reçois pas de retour.',
  'Mise en forme : texte court, Markdown léger (une liste courte si besoin). Pas d’emoji, pas de titre en majuscules.',
  'Si on te demande explicitement quel modèle d’IA tu utilises, réponds honnêtement qu’Alexandrie s’appuie sur des modèles Claude d’Anthropic.',
].join('\n\n');

const SCREEN_PROMPTS:Record<HerzigScreen,string>={
  herzig:[
    'Écran « Herzig » : tu construis le plan de l’utilisateur.',
    'Déroulé : (1) l’utilisateur a choisi le compte démo QuantX (10 000 € fictifs) ou relié des comptes (soldes de démonstration). (2) Tu poses tes questions une par une : montant à investir et horizon si le profil ne suffit pas, puis « Si ton portefeuille baisse de 15 % en un mois, tu fais quoi ? ». Une seule question par message, toujours avec l’outil suggerer_reponses. (3) Tu appelles proposer_plan, en précisant que tu ne prends aucune position tant que l’utilisateur n’a pas validé. Une fois le plan validé, l’interface annonce elle-même les positions prises en démo.',
    'Un plan : 3 à 5 parts, dont une réserve de liquidités ; cohérent avec le profil de risque et les secteurs préférés ; crypto 5 % au plus pour un profil prudent, 10 % équilibré, 15 % dynamique, 25 % audacieux ; l’ETF Monde (CW8.PA) comme base stable. Achats initiaux uniquement parmi les actifs autorisés, d’un total au plus égal aux liquidités démo et au montant de départ, chacun avec sa raison en une phrase. Garde-fou par défaut : 15 %. Versement par défaut le 5 du mois.',
    'Pour ajuster un plan, rappelle proposer_plan avec la version corrigée.',
  ].join('\n'),
  graphiques:[
    'Écran « Graphiques » : tu aides à lire le graphique ouvert.',
    'Tu ajoutes ou retires un indicateur standard (afficher_indicateur), tu crées un indicateur personnel (creer_indicateur) et des alertes (creer_alerte). Pour lire le graphique, appuie-toi sur les valeurs du contexte : position du cours par rapport aux moyennes mobiles, zone du RSI (sous 30 : survente, au-dessus de 70 : surachat), largeur des bandes de Bollinger. Deux à quatre phrases.',
  ].join('\n'),
  strategies:[
    'Écran « Stratégies » : tu aides à transformer une idée, même floue, en règles testables.',
    'Pose au plus deux précisions à la fois, numérotées, avec suggerer_reponses (ex. « chuter trop », je le mesure avec le RSI sous 30 ?). Dès que c’est clair, appelle proposer_strategie. L’interface calcule alors elle-même le test sur 6 mois : n’annonce aucun chiffre de performance.',
    'Indicateurs disponibles : rsi (0 à 100), price_vs_sma50 et price_vs_sma200 (écart du prix à la moyenne mobile, en %), sma50_vs_sma200 (écart MM50 / MM200, en %), change_1d et change_5d (variation en %). Opérateurs : "<", ">", "crosses_below", "crosses_above". Les conditions d’une liste se cumulent.',
  ].join('\n'),
};

/* ───────── Outils ───────── */

const obj=(props:Record<string,unknown>,required:string[])=>({type:'object' as const,properties:props,required});
const SUGGEST={name:'suggerer_reponses',description:'Affiche 2 à 4 réponses courtes sous ton message, que l’utilisateur peut toucher pour te répondre. À utiliser chaque fois que tu poses une question.',
  input_schema:obj({choix:{type:'array',items:{type:'string'},minItems:2,maxItems:4}},['choix'])};
const PLAN={name:'proposer_plan',description:'Affiche ton plan d’investissement dans une carte que l’utilisateur peut valider. Rien n’est acheté tant qu’il ne clique pas sur « Valider et lancer ».',
  input_schema:obj({
    titre:{type:'string',description:'Ex. « Plan 5 ans dynamique ».'},
    profil:{type:'string',enum:RISK_PROFILES.map(r=>r.id)},
    montant_initial:{type:'number',description:'En euros.'},versement_mensuel:{type:'number',description:'En euros, 0 si aucun.'},
    jour_versement:{type:'integer',minimum:1,maximum:28},horizon_ans:{type:'integer',minimum:1,maximum:40},garde_fou_pct:{type:'integer',minimum:5,maximum:50},
    repartition:{type:'array',minItems:2,maxItems:6,items:obj({classe:{type:'string'},pct:{type:'number'},actifs:{type:'array',items:{type:'string'}},pourquoi:{type:'string'}},['classe','pct','pourquoi'])},
    achats:{type:'array',maxItems:12,items:obj({ticker:{type:'string'},montant:{type:'number',description:'En euros.'},raison:{type:'string',description:'Une phrase.'}},['ticker','montant','raison'])},
  },['titre','profil','montant_initial','versement_mensuel','repartition','achats'])};
const SHOW={name:'afficher_indicateur',description:'Ajoute ou retire un indicateur standard du graphique.',
  input_schema:obj({indicateur:{type:'string',enum:['ma50','ma200','bb','rsi','macd','vol'],description:'ma50, ma200 : moyennes mobiles ; bb : bandes de Bollinger ; vol : volume.'},visible:{type:'boolean'}},['indicateur','visible'])};
const CREATE={name:'creer_indicateur',description:'Crée un indicateur personnel, dessiné sur le prix et enregistré dans le menu Indicateurs.',
  input_schema:obj({nom:{type:'string'},calcul:{type:'string',enum:['ema','sma','high','low'],description:'ema : moyenne exponentielle ; sma : moyenne simple ; high / low : plus haut / plus bas sur N bougies.'},periode:{type:'integer',minimum:2,maximum:200},couleur:{type:'string',enum:[...INDICATOR_COLORS]}},['calcul','periode'])};
const ALERT={name:'creer_alerte',description:'Crée une alerte : l’utilisateur est prévenu dans QuantX quand la condition est remplie.',
  input_schema:obj({ticker:{type:'string'},condition:{type:'string',enum:['rsi_below','rsi_above','price_below','price_above']},valeur:{type:'number'}},['ticker','condition','valeur'])};
const STRATEGY={name:'proposer_strategie',description:'Affiche la stratégie traduite en règles ; l’interface la teste sur 6 mois et propose de l’enregistrer.',
  input_schema:obj({
    name:{type:'string'},summary:{type:'string'},assets:{type:'array',items:{type:'string'},maxItems:6},
    entry:{type:'array',items:obj({indicator:{type:'string'},op:{type:'string'},value:{type:'number'}},['indicator','op','value'])},
    exit:{type:'array',items:obj({indicator:{type:'string'},op:{type:'string'},value:{type:'number'}},['indicator','op','value'])},
    stopLoss:{type:'number'},takeProfit:{type:'number'},positionSize:{type:'number'},risk:{type:'string',enum:['prudent','modéré','agressif']},notes:{type:'string'},
  },['name','assets','entry','stopLoss','positionSize'])};

export const HERZIG_TOOLS:Record<HerzigScreen,object[]>={herzig:[SUGGEST,PLAN],graphiques:[SUGGEST,SHOW,CREATE,ALERT],strategies:[SUGGEST,STRATEGY]};

/** Action validée, ou null si l’appel est inutilisable (outil inconnu pour l’écran, valeurs absurdes). */
export function herzigAction(screen:HerzigScreen,name:string,raw:string,cash:number):HerzigAction|null{
  let i:Record<string,unknown>;
  try{i=JSON.parse(raw||'{}')}catch{return null}
  if(!HERZIG_TOOLS[screen].some(t=>(t as {name:string}).name===name))return null;
  const s=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
  try{
    switch(name){
      case 'suggerer_reponses':{const choix=(Array.isArray(i.choix)?i.choix:[]).map(c=>s(c,80)).filter(Boolean).slice(0,4);return choix.length>=2?{type:'choices',data:{choix}}:null}
      case 'proposer_plan':{
        const list=(v:unknown)=>Array.isArray(v)?v as Record<string,unknown>[]:[];
        return {type:'plan',data:cleanPlan({title:i.titre,risk:i.profil,initialEur:i.montant_initial,monthlyEur:i.versement_mensuel,day:i.jour_versement,horizonYears:i.horizon_ans,guardrailPct:i.garde_fou_pct,
          slices:list(i.repartition).map(x=>({label:x.classe,pct:x.pct,tickers:x.actifs,why:x.pourquoi})),
          buys:list(i.achats).map(x=>({ticker:x.ticker,amountEur:x.montant,reason:x.raison}))},cash)};
      }
      case 'afficher_indicateur':{const key=s(i.indicateur,8);return ['ma50','ma200','bb','rsi','macd','vol'].includes(key)?{type:'indicator_toggle',data:{key:key as 'ma50',visible:i.visible!==false}}:null}
      case 'creer_indicateur':{
        const kind=(['ema','sma','high','low'] as const).find(k=>k===i.calcul)??'ema',period=Math.round(Math.min(200,Math.max(2,Number(i.periode)||21)));
        const color=(INDICATOR_COLORS as readonly string[]).includes(i.couleur as string)?i.couleur as string:INDICATOR_COLORS[0];
        const names={ema:'EMA',sma:'MM',high:'Plus haut',low:'Plus bas'};
        return {type:'indicator_create',data:{name:s(i.nom,40)||`${names[kind]} ${period}`,kind,period,color}};
      }
      case 'creer_alerte':{
        const ticker=tickers([i.ticker],1)[0],kind=(['rsi_below','rsi_above','price_below','price_above'] as const).find(k=>k===i.condition),value=Number(i.valeur);
        if(!ticker||!kind||!Number.isFinite(value)||value<=0||(kind.startsWith('rsi')&&value>=100))return null;
        return {type:'alert',data:{ticker,kind,value}};
      }
      case 'proposer_strategie':{const r=sanitizeRules(i);return r?{type:'strategy',data:r}:null}
    }
  }catch{return null}
  return null;
}
export const actionBlock=(a:HerzigAction)=>`\n\n\`\`\`herzig\n${JSON.stringify(a)}\n\`\`\`\n`;

/* ───────── Contexte ───────── */

export type ChartView={ticker:string,tf:Timeframe,shown:string[]};
export function cleanChartView(v:unknown):ChartView|null{
  const o=(v&&typeof v==='object'?v:{}) as Record<string,unknown>;
  const ticker=typeof o.ticker==='string'&&INSTRUMENTS.some(i=>i.ticker===o.ticker)?o.ticker:null;
  if(!ticker)return null;
  return {ticker,tf:(TIMEFRAMES as readonly string[]).includes(o.tf as string)?o.tf as Timeframe:'1J',shown:(Array.isArray(o.shown)?o.shown:[]).filter(x=>typeof x==='string').slice(0,12).map(x=>String(x).slice(0,40))};
}

const pct=(n:number)=>fmtPct(n,2);
const quoteLine=(t:string,now:number)=>{const q=quoteAt(t,now),i=instrument(t);return `${i.name} ${pct(q.changePct)}`};

export async function herzigContext(stored:QxStored,screen:HerzigScreen,chart:ChartView|null,now:number){
  const lines:string[]=[`Contexte (données de démonstration QuantX, ${new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Paris'}).format(now)}, heure de Paris) :`];
  const p=stored.profile;
  if(p)lines.push(`Profil : ${p.firstName}${p.lastName?` ${p.lastName}`:''} ; profil de risque ${RISK_PROFILES.find(r=>r.id===p.risk)?.label} ; secteurs préférés ${p.sectors.join(', ')} ; budget de départ « ${p.startBand} » ; versement souhaité ${p.monthly?`${fmtEur(p.monthly,0)} par mois`:'aucun'} ; horizon ${p.horizon} ; expérience : ${p.experience}.`);
  else lines.push('Profil : pas encore rempli.');
  if(stored.accounts.length){
    const parts=await Promise.all(stored.accounts.map(async a=>`${simulatedBroker.describe(a.provider).name} ${fmtEur((await simulatedBroker.balances(a.provider)).totalEur,0)}`));
    lines.push(`Comptes reliés (connexion simulée, soldes de démonstration) : ${parts.join(' ; ')}.`);
  }
  if(stored.viaApp)lines.push('Choix : passer par le compte démo QuantX.');
  const pf=stored.portfolio;
  if(pf){
    const v=valuation(pf,now);
    lines.push(`Portefeuille démo : valeur ${fmtEur(v.value)}, liquidités ${fmtEur(v.cash)}, capital apporté ${fmtEur(v.capital)}, performance ${pct(v.pnlPct)}.`);
    if(pf.boost)lines.push('Les positions sont valorisées en données fictives (affiché ainsi dans le Portefeuille) : si on te le demande, dis-le clairement.');
    if(v.rows.length)lines.push(`Positions : ${v.rows.map(r=>`${instrument(r.ticker).name} (${r.ticker}) ${fmtNum(r.qty,r.qty%1?4:0)} · ${fmtEur(r.valueEur)} · ${pct(r.pnlPct)}`).join(' ; ')}.`);
  }
  for(const plan of stored.plans.filter(x=>x.status==='actif'))lines.push(`Plan actif « ${plan.title} » : ${plan.slices.map(s=>`${s.pct} % ${s.label}`).join(', ')} ; versement ${fmtEur(plan.monthlyEur,0)} le ${plan.day} du mois ; garde-fou ${plan.guardrailPct} %.`);
  const active=stored.strategies.filter(s=>s.status==='active');
  if(active.length)lines.push(`Stratégies actives : ${active.map(s=>`${s.name} (${describeRules(s)})`).join(' ; ')}.`);
  lines.push(`Marchés : ${['CAC40','SX5E','SPX','NDX','BTC','EURUSD'].map(t=>quoteLine(t,now)).join(' ; ')}.`);
  const moves=TRADABLE.map(t=>({t,q:quoteAt(t,now)})).sort((a,b)=>b.q.changePct-a.q.changePct);
  lines.push(`Plus fortes hausses du jour : ${moves.slice(0,4).map(m=>`${instrument(m.t).name} ${pct(m.q.changePct)}`).join(', ')}. Plus fortes baisses : ${moves.slice(-3).reverse().map(m=>`${instrument(m.t).name} ${pct(m.q.changePct)}`).join(', ')}.`);
  lines.push(`Actifs autorisés : ${TRADABLE.map(t=>`${t} (${instrument(t).name})`).join(', ')}.`);
  if(screen==='graphiques'&&chart){
    const i=instrument(chart.ticker),r=readings(candlesFor(chart.ticker,chart.tf,now));
    const f=(x:number|null)=>x===null?'n. d.':fmtMoney(x,i.currency,i.decimals);
    lines.push(`Graphique ouvert : ${i.name} (${chart.ticker}) en unité ${chart.tf}. Dernier cours ${f(r.close)} (${pct(r.change)} sur la dernière bougie) ; MM50 ${f(r.ma50)} ; MM200 ${f(r.ma200)} ; RSI 14 ${r.rsi===null?'n. d.':fmtNum(r.rsi,1)} ; Bollinger (20, 2) de ${f(r.bbDown)} à ${f(r.bbUp)} ; plus haut 20 bougies ${f(r.high20)} ; plus bas 20 bougies ${f(r.low20)} ; histogramme MACD ${r.macd===null?'n. d.':fmtNum(r.macd,3)}.`);
    lines.push(`Indicateurs affichés : ${chart.shown.join(', ')||'aucun'}.`);
  }
  return lines.join('\n');
}

export const herzigSystem=(screen:HerzigScreen,context:string)=>`${COMMON}\n\n${CREATOR_PROMPT}\n\n${SCREEN_PROMPTS[screen]}\n\n${context}`;
