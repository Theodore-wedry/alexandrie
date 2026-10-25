import {candlesFor, readings, TIMEFRAMES, type Timeframe} from '../src/lib/quantx/chart-math.ts';
import {fmtEur, fmtMoney, fmtNum, fmtPct} from '../src/lib/quantx/format.ts';
import {valuation} from '../src/lib/quantx/ledger.ts';
import {INSTRUMENTS} from '../src/lib/quantx/mock/instruments.ts';
import {instrument, quoteAt} from '../src/lib/quantx/mock/sim.ts';
import {RISK_PROFILES, type HerzigAction, type HerzigScreen} from '../src/lib/quantx/model.ts';
import {STUDIES, STUDY_COLORS, cleanStudy, studyDef, studyName, studyReading, type StudyInstance} from '../src/lib/quantx/studies.ts';
import {priceAt, toEur} from '../src/lib/quantx/mock/sim.ts';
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
  'QuantX est en version test. Toutes les positions sont prises en démo, avec de l’argent fictif : aucun ordre n’est jamais envoyé à un courtier. Les cours des cryptos (BTC, ETH, SOL) sont les vrais cours de Binance ; ceux des actions et indices, les actualités et les soldes des comptes reliés sont des données de démonstration : ne présente jamais ces derniers comme réels.',
  'Tu ne promets jamais de rendement. N’écris jamais « garanti », « sans risque » ni « tu vas gagner ». Ce que tu proposes reste une proposition : l’utilisateur décide. Rappelle qu’investir peut faire perdre de l’argent quand c’est utile, sans le répéter à chaque message.',
  'N’invente aucun chiffre : utilise seulement ceux du bloc « Contexte ». S’il manque une donnée, dis-le simplement.',
  'Les actions passent par tes outils, jamais par du texte à recopier : écris d’abord ton explication en une à trois phrases, puis appelle l’outil. L’interface applique l’action ; tu ne reçois pas de retour.',
  'Mise en forme : texte court, Markdown léger (une liste courte si besoin). Pas d’emoji, pas de titre en majuscules.',
  'Si on te demande explicitement quel modèle d’IA tu utilises, réponds honnêtement qu’Alexandrie s’appuie sur des modèles Claude d’Anthropic.',
].join('\n\n');

const SCREEN_PROMPTS:Record<HerzigScreen,string>={
  herzig:[
    'Écran « Herzig » : tu construis le plan de l’utilisateur.',
    'Déroulé : (1) l’utilisateur a choisi le compte démo QuantX (capital fictif choisi au début, voir le contexte) ou relié des comptes (soldes de démonstration). (2) Tu poses tes questions une par une : montant à investir et horizon si le profil ne suffit pas, puis « Si ton portefeuille baisse de 15 % en un mois, tu fais quoi ? ». Une seule question par message, toujours avec l’outil suggerer_reponses. (3) Tu appelles proposer_plan, en précisant que tu ne prends aucune position tant que l’utilisateur n’a pas validé. Une fois le plan validé, l’interface annonce elle-même les positions prises en démo.',
    'Un plan : 3 à 5 parts, dont une réserve de liquidités ; cohérent avec le profil de risque et les secteurs préférés ; crypto 5 % au plus pour un profil prudent, 10 % équilibré, 15 % dynamique, 25 % audacieux ; l’ETF Monde (CW8.PA) comme base stable. Achats initiaux uniquement parmi les actifs autorisés, d’un total au plus égal aux liquidités démo et au montant de départ, chacun avec sa raison en une phrase. Garde-fou par défaut : 15 %. Versement par défaut le 5 du mois.',
    'Pour ajuster un plan, rappelle proposer_plan avec la version corrigée.',
  ].join('\n'),
  graphiques:[
    'Écran « Graphiques » : tu sers à créer des indicateurs, poser des alertes et placer le stop loss / take profit, sur le graphique OUVERT.',
    'Le graphique ouvert est décrit à la fin du contexte. Réponds toujours sur cet actif, dans sa devise, même si les messages précédents parlaient d’un autre actif ; ne parle d’un autre actif que si l’utilisateur le nomme.',
    'Indicateurs : tu peux afficher n’importe quel type de la bibliothèque ci-dessous (ajouter_indicateur), le retirer (retirer_indicateur), ou en créer un réutilisable, enregistré dans « Mes indicateurs » et affiché (creer_indicateur). Tu ne refuses jamais un indicateur de la bibliothèque : order blocks, fair value gaps, supports et résistances automatiques, structure de marché (BOS / CHoCH), zones d’offre et de demande, plus haut / plus bas sur N bougies, croisements de moyennes… Tu choisis le type et ses paramètres ; tu n’écris jamais de code.',
    'Si on te demande un indicateur absent de la bibliothèque, propose le plus proche et dis-le franchement.',
    'Alertes (creer_alerte) : seuils de prix dans la devise de l’actif affiché.',
    'Stop loss / take profit (placer_sl_tp) : seulement sur la position manuelle de l’actif affiché, quand l’utilisateur le demande. Donne les écarts en % du prix d’achat moyen ; le code calcule les prix. Le stop doit rester sous le cours actuel et l’objectif au-dessus.',
    'Pour lire le graphique, appuie-toi sur les valeurs du contexte. Deux à quatre phrases.',
    `Bibliothèque (type : nom, paramètres et valeurs par défaut) :\n${STUDIES.map(d=>`- ${d.type} : ${d.label}${d.params.length?` (${d.params.map(p=>`${p.key}=${p.def}`).join(', ')})`:''}`).join('\n')}`,
  ].join('\n'),
  strategies:[
    'Écran « Stratégies » : tu aides à transformer une idée, même floue, en règles testables.',
    'Première étape, toujours : si l’utilisateur n’a pas encore donné le nom de sa stratégie, demande-le d’abord (3 à 40 caractères, différent de ses stratégies existantes), avant toute autre question. Utilise ensuite exactement ce nom dans proposer_strategie.',
    'Les comptes gratuits gardent 2 stratégies au plus ; s’il en a déjà 2 (voir le contexte), dis-le simplement : il peut en supprimer une ou passer à une offre payante.',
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
const TYPES=STUDIES.map(d=>d.type);
const PARAMS={type:'object',description:'Paramètres du type (clés de la bibliothèque) ; ceux omis prennent la valeur par défaut.',additionalProperties:{type:'number'}};
const SHOW={name:'ajouter_indicateur',description:'Affiche un indicateur de la bibliothèque sur le graphique ouvert.',
  input_schema:obj({type:{type:'string',enum:TYPES},params:PARAMS,couleur:{type:'string',enum:[...STUDY_COLORS]}},['type'])};
const HIDE={name:'retirer_indicateur',description:'Retire du graphique ouvert les indicateurs de ce type.',input_schema:obj({type:{type:'string',enum:TYPES}},['type'])};
const CREATE={name:'creer_indicateur',description:'Crée un indicateur personnel réutilisable (type de la bibliothèque, paramètres, nom) : enregistré dans « Mes indicateurs » et affiché sur le graphique.',
  input_schema:obj({nom:{type:'string',description:'Court, en français, 40 caractères au plus.'},type:{type:'string',enum:TYPES},params:PARAMS,couleur:{type:'string',enum:[...STUDY_COLORS]}},['nom','type'])};
const BRACKET={name:'placer_sl_tp',description:'Place (ou retire) le stop loss et le take profit de la position manuelle de l’actif affiché, en % du prix d’achat moyen.',
  input_schema:obj({stop_loss_pct:{type:'number',description:'Perte acceptée en %, nombre positif (3 = stop à −3 %). Absent : inchangé.'},take_profit_pct:{type:'number',description:'Gain visé en %, nombre positif. Absent : inchangé.'},
    retirer:{type:'string',enum:['aucun','stop_loss','take_profit','les_deux'],description:'Retirer un niveau existant.'}},[])};
const ALERT={name:'creer_alerte',description:'Crée une alerte : l’utilisateur est prévenu dans QuantX quand la condition est remplie.',
  input_schema:obj({ticker:{type:'string'},condition:{type:'string',enum:['rsi_below','rsi_above','price_below','price_above']},valeur:{type:'number'}},['ticker','condition','valeur'])};
const STRATEGY={name:'proposer_strategie',description:'Affiche la stratégie traduite en règles ; l’interface la teste sur 6 mois et propose de l’enregistrer.',
  input_schema:obj({
    name:{type:'string'},summary:{type:'string'},assets:{type:'array',items:{type:'string'},maxItems:6},
    entry:{type:'array',items:obj({indicator:{type:'string'},op:{type:'string'},value:{type:'number'}},['indicator','op','value'])},
    exit:{type:'array',items:obj({indicator:{type:'string'},op:{type:'string'},value:{type:'number'}},['indicator','op','value'])},
    stopLoss:{type:'number'},takeProfit:{type:'number'},positionSize:{type:'number'},risk:{type:'string',enum:['prudent','modéré','agressif']},notes:{type:'string'},
  },['name','assets','entry','stopLoss','positionSize'])};

export const HERZIG_TOOLS:Record<HerzigScreen,object[]>={herzig:[SUGGEST,PLAN],graphiques:[SUGGEST,SHOW,HIDE,CREATE,ALERT,BRACKET],strategies:[SUGGEST,STRATEGY]};

/** Ce que le serveur sait du graphique ouvert, pour valider les actions qui en dépendent. */
export type HerzigScope={cash:number,chart?:ChartView|null,position?:{ticker:string,avg:number}|null,bracket?:{sl?:number,tp?:number}|null,now?:number};

/** Action validée, ou null si l’appel est inutilisable (outil inconnu pour l’écran, valeurs absurdes). */
export function herzigAction(screen:HerzigScreen,name:string,raw:string,scope:HerzigScope|number):HerzigAction|null{
  const sc:HerzigScope=typeof scope==='number'?{cash:scope}:scope,cash=sc.cash;
  let i:Record<string,unknown>;
  try{i=JSON.parse(raw||'{}')}catch{return null}
  if(!HERZIG_TOOLS[screen].some(t=>(t as {name:string}).name===name))return null;
  const s=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
  // Couleurs d’Herzig : seulement celles de la palette (lisibles sur le fond sombre).
  const color=(v:unknown)=>(STUDY_COLORS as readonly string[]).includes(v as string)?v:undefined;
  try{
    switch(name){
      case 'suggerer_reponses':{const choix=(Array.isArray(i.choix)?i.choix:[]).map(c=>s(c,80)).filter(Boolean).slice(0,4);return choix.length>=2?{type:'choices',data:{choix}}:null}
      case 'proposer_plan':{
        const list=(v:unknown)=>Array.isArray(v)?v as Record<string,unknown>[]:[];
        return {type:'plan',data:cleanPlan({title:i.titre,risk:i.profil,initialEur:i.montant_initial,monthlyEur:i.versement_mensuel,day:i.jour_versement,horizonYears:i.horizon_ans,guardrailPct:i.garde_fou_pct,
          slices:list(i.repartition).map(x=>({label:x.classe,pct:x.pct,tickers:x.actifs,why:x.pourquoi})),
          buys:list(i.achats).map(x=>({ticker:x.ticker,amountEur:x.montant,reason:x.raison}))},cash)};
      }
      case 'ajouter_indicateur':{const st=cleanStudy({type:i.type,params:i.params,color:color(i.couleur)});return st?{type:'study_add',data:{type:st.type,params:st.params,color:st.color}}:null}
      case 'retirer_indicateur':{const d=studyDef(s(i.type,30));return d?{type:'study_remove',data:{type:d.type}}:null}
      case 'creer_indicateur':{
        const st=cleanStudy({type:i.type,params:i.params,color:color(i.couleur)});if(!st)return null;
        return {type:'indicator_create',data:{name:s(i.nom,40)||studyName(st),kind:st.type,period:Math.round(Math.min(200,Math.max(2,st.params.period??14))),params:st.params,color:st.color}};
      }
      case 'placer_sl_tp':{
        const pos=sc.position,chart=sc.chart;
        if(!pos||!chart||pos.ticker!==chart.ticker)return null;
        const price=priceAt(pos.ticker,sc.now??Date.now()),drop=s(i.retirer,20);
        const pct=(v:unknown)=>{const n=Math.abs(Number(v));return Number.isFinite(n)&&n>0&&n<95?n:null};
        let sl=sc.bracket?.sl??null,tp=sc.bracket?.tp??null;
        const slp=pct(i.stop_loss_pct),tpp=pct(i.take_profit_pct);
        if(slp!==null)sl=Number((pos.avg*(1-slp/100)).toPrecision(8));
        if(tpp!==null)tp=Number((pos.avg*(1+tpp/100)).toPrecision(8));
        if(drop==='stop_loss'||drop==='les_deux')sl=null;
        if(drop==='take_profit'||drop==='les_deux')tp=null;
        // Même règle que la route /api/quantx/brackets : un niveau du mauvais côté du cours est ignoré.
        if(sl!==null&&sl>=price)sl=sc.bracket?.sl??null;
        if(tp!==null&&tp<=price)tp=sc.bracket?.tp??null;
        return {type:'bracket',data:{ticker:pos.ticker,sl,tp}};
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

export type ChartView={ticker:string,tf:Timeframe,shown:string[],studies:StudyInstance[]};
export function cleanChartView(v:unknown):ChartView|null{
  const o=(v&&typeof v==='object'?v:{}) as Record<string,unknown>;
  const ticker=typeof o.ticker==='string'&&INSTRUMENTS.some(i=>i.ticker===o.ticker)?o.ticker:null;
  if(!ticker)return null;
  const studies=(Array.isArray(o.studies)?o.studies:[]).slice(0,20).flatMap((x,k)=>{const st=cleanStudy(x);return st?[{...st,id:`c${k}`}]:[]});
  return {ticker,tf:(TIMEFRAMES as readonly string[]).includes(o.tf as string)?o.tf as Timeframe:'1J',shown:(Array.isArray(o.shown)?o.shown:[]).filter(x=>typeof x==='string').slice(0,20).map(x=>String(x).slice(0,40)),studies};
}

const pct=(n:number)=>fmtPct(n,2);
const quoteLine=(t:string,now:number)=>{const q=quoteAt(t,now),i=instrument(t);return `${i.name} ${pct(q.changePct)}`};

export async function herzigContext(stored:QxStored,screen:HerzigScreen,chart:ChartView|null,now:number){
  const lines:string[]=[`Contexte (données de démonstration QuantX, ${new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Paris'}).format(now)}, heure de Paris) :`];
  const p=stored.profile;
  if(p)lines.push(`Profil : ${p.firstName}${p.lastName?` ${p.lastName}`:''} ; profil de risque ${RISK_PROFILES.find(r=>r.id===p.risk)?.label} ; secteurs préférés ${p.sectors.join(', ')} ; capital de départ du compte démo ${fmtEur(p.startCapital??10_000,0)} ; versement souhaité ${p.monthly?`${fmtEur(p.monthly,0)} par mois`:'aucun'} ; horizon ${p.horizon} ; expérience : ${p.experience}.`);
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
    if(pf.auto?.open.length||pf.boost)lines.push(`Positions automatiques en données fictives (une par heure, revendue 6 h après, affichées ainsi dans le Portefeuille) : ${pf.auto?.open.length??0} ouverte(s), ${fmtEur(v.autoValue)} engagés. Si on te le demande, dis clairement que ce sont des données fictives, pas de vrais gains.`);
    if(v.rows.length)lines.push(`Positions : ${v.rows.map(r=>`${instrument(r.ticker).name} (${r.ticker}) ${fmtNum(r.qty,r.qty%1?4:0)} · ${fmtEur(r.valueEur)} · ${pct(r.pnlPct)}`).join(' ; ')}.`);
  }
  for(const plan of stored.plans.filter(x=>x.status==='actif'))lines.push(`Plan actif « ${plan.title} » : ${plan.slices.map(s=>`${s.pct} % ${s.label}`).join(', ')} ; versement ${fmtEur(plan.monthlyEur,0)} le ${plan.day} du mois ; garde-fou ${plan.guardrailPct} %.`);
  const active=stored.strategies.filter(s=>s.status==='active');
  if(stored.strategies.length)lines.push(`Stratégies enregistrées (${stored.strategies.length}) : ${stored.strategies.map(s=>`« ${s.name} »`).join(', ')}.`);
  if(active.length)lines.push(`Stratégies actives : ${active.map(s=>`${s.name} (${describeRules(s)})`).join(' ; ')}.`);
  lines.push(`Marchés : ${['CAC40','SX5E','SPX','NDX','BTC','EURUSD'].map(t=>quoteLine(t,now)).join(' ; ')}.`);
  const moves=TRADABLE.map(t=>({t,q:quoteAt(t,now)})).sort((a,b)=>b.q.changePct-a.q.changePct);
  lines.push(`Plus fortes hausses du jour : ${moves.slice(0,4).map(m=>`${instrument(m.t).name} ${pct(m.q.changePct)}`).join(', ')}. Plus fortes baisses : ${moves.slice(-3).reverse().map(m=>`${instrument(m.t).name} ${pct(m.q.changePct)}`).join(', ')}.`);
  lines.push(`Actifs autorisés : ${TRADABLE.map(t=>`${t} (${instrument(t).name})`).join(', ')}.`);
  if(screen==='graphiques'&&chart){
    const i=instrument(chart.ticker),candles=candlesFor(chart.ticker,chart.tf,now),r=readings(candles);
    const f=(x:number|null)=>x===null?'n. d.':fmtMoney(x,i.currency,i.decimals);
    const devise=i.kind==='indice'?'points d’indice':i.currency==='USD'?'dollars ($)':'euros (€)';
    lines.push(`GRAPHIQUE OUVERT MAINTENANT : ${i.name} (${chart.ticker}), unité ${chart.tf}, cotation en ${devise}. Tous les prix de cet actif (alertes, stop loss, take profit) s’expriment en ${devise}.`);
    lines.push(`Dernière bougie : clôture ${f(r.close)} (${pct(r.change)}) ; MM50 ${f(r.ma50)} ; MM200 ${f(r.ma200)} ; RSI 14 ${r.rsi===null?'n. d.':fmtNum(r.rsi,1)} ; Bollinger (20, 2) de ${f(r.bbDown)} à ${f(r.bbUp)} ; plus haut 20 bougies ${f(r.high20)} ; plus bas 20 bougies ${f(r.low20)} ; histogramme MACD ${r.macd===null?'n. d.':fmtNum(r.macd,3)}.`);
    lines.push(chart.studies.length?`Indicateurs affichés : ${chart.studies.map(st=>studyReading(candles,st,x=>fmtMoney(x,i.currency,i.decimals))).join(' | ')}.`:'Indicateurs affichés : aucun.');
    const held=pf?.positions.find(x=>x.ticker===chart.ticker&&x.source==='manuel'),b=stored.brackets.find(x=>x.ticker===chart.ticker);
    if(held){
      const price=priceAt(chart.ticker,now),pnl=toEur(price*held.qty,i.currency,now)-held.costEur;
      lines.push(`Position manuelle sur ${i.name} : ${fmtNum(held.qty,held.qty%1?4:0)} au prix moyen de ${f(held.avg)} ; résultat ${fmtEur(pnl)} ; stop loss ${b?.sl!==undefined?f(b.sl):'aucun'} ; take profit ${b?.tp!==undefined?f(b.tp):'aucun'}.`);
    }else lines.push(`Aucune position manuelle sur ${i.name} : placer_sl_tp est impossible (il faut d’abord acheter depuis le graphique).`);
  }
  return lines.join('\n');
}

export const herzigSystem=(screen:HerzigScreen,context:string)=>`${COMMON}\n\n${CREATOR_PROMPT}\n\n${SCREEN_PROMPTS[screen]}\n\n${context}`;
