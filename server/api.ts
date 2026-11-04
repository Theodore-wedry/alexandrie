import {createHash, createHmac, timingSafeEqual} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {EFFORTS, MODEL_IDS, sanitizeSettings, TIERS, type Effort, type Settings, type Tier} from './config.ts';
import {AuthError, createAuth, publicUser, SESSION_COOKIE, type AuthEnv} from './auth.ts';
import {budgetState, costUsd, decide, estimateInputTokens, worstCaseUsd, type BudgetState, type UsageLike} from './budget.ts';
import {classify, maxTier, type RouteAttachment} from './router.ts';
import {emptyTier, nextParisMidnight, parisDay, type Store, type User} from './store.ts';
import {clearSessionCookies, DataError, sessionCookies, SUSPENDED, type DataStore, type UserContext} from './supabase-store.ts';
import type {AuthSession} from './supabase.ts';
import {ALMA_PROMPT, OPENMIND_PROMPT} from './alma-prompt.ts';
import {REVIEW_PROMPT} from './review-prompt.ts';
import {withCreator} from './creator.ts';
import {OPENMIND_FREE_DAILY, type OpenMindQuota} from './openmind-workspace.ts';
import {normalAccess, priceLabel, type OpenMindPricing} from './openmind-pricing.ts';
import {QUANTX_ASK_PROMPT, QUANTX_RULES_PROMPT} from './quantx-prompt.ts';
import {quantxAllowed, quantxBoostFor, type QuantXBoost} from './quantx-access.ts';
import {freshAgent} from '../src/lib/quantx/agent-engine.ts';
import {CAPITAL, fresh} from '../src/lib/quantx/ledger.ts';
import {BROKERS, type HerzigScreen} from '../src/lib/quantx/model.ts';
import {actionBlock, cleanChartView, HERZIG_TOOLS, herzigAction, herzigContext, herzigSystem} from './herzig.ts';
import {applyProfile, cleanAlert, cleanIndicator, cleanPlan, cleanStrategy, cleanThread, cashMove, cleanBracket, executePlan, guardStrategy, putBracket, cleanLayout, putLayout, id as qxId, manualOrder, markSeen, nextMonthly, QuantXError, SCREENS, sync, syncAgent, tickers, toState, withBoost, type QxStored} from './quantx-model.ts';
import {fileQuantX} from './quantx-store.ts';
import {createLogoService} from './quantx-logos.ts';
import {createNewsService} from './quantx-news.ts';
import {cleanCode, cleanQty, fileShares, firstNameOf, intentsCsv, makeInvites, publicState, SharesError} from './shares.ts';
import type {Mailer} from './two-factor.ts';
import {euros} from '../src/lib/shares/config.ts';
import {MODEL_NAMES, MODEL_PRONUNCIATION, MODEL_VARIANTS, OPENMIND_MODES} from '../src/lib/brand/models.ts';

/**
 * API du serveur Alexandrie : comptes, quotas, routage automatique des modèles, budget et tableau de bord admin.
 * Le client LLM est injecté, ce qui permet de tout tester sans appeler l’API ni dépenser de crédit.
 */
export type LlmContent=
  |{type:'text',text:string}
  |{type:'image',source:{type:'base64',media_type:'image/png'|'image/jpeg'|'image/gif'|'image/webp',data:string}}
  |{type:'document',source:{type:'base64',media_type:'application/pdf',data:string}};
export type LlmMessage={role:'user'|'assistant',content:string|LlmContent[]};
export type LlmParams={model:string,maxTokens:number,effort:Effort,system:string,messages:LlmMessage[],fallbacks:boolean,cache:boolean,
  /** OpenMind : le modèle peut poser une question à choix (outil poser_question), rendue en carte cliquable. */
  questions?:boolean,
  /** Outils propres à un écran (Herzig) : définitions, et conversion d’un appel validé en bloc transmis au navigateur (null : ignoré). */
  tools?:{defs:object[],block:(name:string,input:string)=>string|null}};
export type LlmFinal={model:string,stopReason:string|null,usage:UsageLike};
export type LlmStream={text:AsyncIterable<string>,final:()=>Promise<LlmFinal>,abort:()=>void};
export type LlmClient={stream:(params:LlmParams)=>LlmStream,checkModel:(id:string)=>Promise<boolean>};

/**
 * `db` : base Supabase (comptes étudiants, quotas, requêtes IA, historique). Absente : tout reste dans `store` (fichier JSON).
 * L'administrateur garde dans les deux cas sa connexion par .env.local (ADMIN_EMAIL + ADMIN_PASSWORD_HASH).
 */
/** Connexion validée par mot de passe, en attente du code envoyé par email (double authentification). */
export type PendingLogin={kind:'admin'}|{kind:'file',userId:string}|{kind:'supabase',session:AuthSession};
export type TwoFactorGate={
  /** Comptes soumis à la double authentification (admin, adresses « theo… »). */
  required:(email:string)=>boolean,
  start:(email:string,pending:PendingLogin)=>Promise<{challenge:string,email:string,expiresIn:number,method:'email'|'personal'}>,
  verify:(challenge:unknown,code:unknown)=>Promise<PendingLogin>,
  resend:(challenge:unknown)=>Promise<{challenge:string,email:string,expiresIn:number,method:'email'|'personal'}>,
};
/** `twoFactor` absent : pas de double authentification (tests). Les serveurs Vite et Vercel la branchent toujours. */
export type ApiDeps={store:Store,auth:AuthEnv,apiKey:()=>string,client:(key:string)=>LlmClient,now?:()=>Date,db?:DataStore|null,twoFactor?:TwoFactorGate|null,
  /** Comptes ayant accès à QuantX en plus de l’administrateur ; absent : l’administrateur seul. */
  quantx?:()=>string[],
  /** Données fictives des positions d’Herzig (QUANTX_BOOST), null : coupé. */
  quantxBoost?:()=>QuantXBoost|null,
  /** Vrais cours des cryptos (Binance, src/lib/quantx/live.ts) rafraîchis avant chaque lecture QuantX ; absent : cours simulés (tests). */
  marketFeed?:()=>Promise<void>,
  /** Clé du fournisseur de logos (LOGO_DEV_KEY) et requêtes vers lui (remplaçables dans les tests). */
  logoKey?:()=>string,logoFetch?:typeof fetch,
  /** Clé de l’API d’actualités Marketaux (MARKETAUX_API_KEY) et requêtes vers elle (remplaçables dans les tests). */
  newsKey?:()=>string,newsFetch?:typeof fetch,
  /** Comptes débloqués à la main pour le mode Normal d’OpenMind (en plus de l’offre payante lue côté serveur). */
  openmind?:()=>OpenMindPricing|null,
  /** Envoi d’emails (Resend) pour la confirmation des intentions d’actions ; absent ou null : aucun email. */
  mailer?:()=>Mailer|null,
};

type ChatAttachment={name?:unknown,type?:unknown,data?:unknown,text?:unknown};
type ChatBody={
  conversationId?:unknown,
  messages?:{role?:unknown,content?:unknown,attachments?:ChatAttachment[]}[],
  effort?:unknown,
  personalization?:{name?:unknown,aboutMe?:unknown,responseStyle?:unknown,tone?:unknown},
  memory?:unknown,
  project?:{name?:unknown,instructions?:unknown},
  /** 'openmind' : agent de code ; 'alma' : mode guidé d’OpenMind, affiché Alex 2 (ouvert à tous) ; 'review' : revue de code d’OpenMind.
   * Mode guidé et revue : compteur propre en plan Gratuit (OPENMIND_FREE_DAILY par jour).
   * 'quantx-ask' / 'quantx-rules' / 'quantx-herzig' : onglet QuantX, réservé à l’administrateur et aux comptes de QUANTX_ACCOUNTS (refusé sinon). */
  mode?:unknown,
  /** Herzig : écran (herzig, graphiques, strategies) et graphique ouvert. Le reste du contexte est lu par le serveur. */
  quantx?:{screen?:unknown,chart?:unknown},
};

const IMAGE_TYPES=['image/png','image/jpeg','image/gif','image/webp'] as const;
const MAX_BODY=40*1024*1024;
const str=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';

export class HttpError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}

/** Clé API absente ou refusée : message clair pour l'utilisateur, détail pour l'administrateur dans le terminal du serveur. */
export const MISSING_KEY='Le service de réponses n’est pas configuré : la clé API est absente du serveur. Préviens l’administrateur.';
export const INVALID_KEY='Le service de réponses est mal configuré : la clé API a été refusée. Préviens l’administrateur.';
export function apiKeyProblem(key:string):string|null{
  if(!key)return 'ANTHROPIC_API_KEY est vide : colle ta clé dans .env.local (en local) ou dans les variables d’environnement Vercel, puis relance.';
  if(!key.startsWith('sk-ant-'))return 'ANTHROPIC_API_KEY ne ressemble pas à une clé Anthropic (elle doit commencer par sk-ant-). Vérifie le copier-coller.';
  return null;
}
function requireApiKey(deps:{apiKey:()=>string}){
  const key=deps.apiKey().trim();
  const problem=apiKeyProblem(key);
  if(problem){console.error('[alexandrie] Clé API :',problem);throw new HttpError(503,'api_key',MISSING_KEY)}
  return key;
}

/** Consigne système courte et stable : identité, créateur, format. */
const BASE_PROMPT=[
  `Tu es ${MODEL_NAMES.main}, le modèle d’IA d’Alexandrie : une intelligence artificielle généraliste de haut niveau, au service de tous les usages : travail, création, analyse, code, projets personnels. Tu tutoies l’utilisateur et réponds en français, sauf s’il écrit dans une autre langue.`,
  'Priorité : la justesse et la qualité. Adapte le niveau d’expertise à ton interlocuteur. Pour un problème ou un raisonnement complexe, procède avec méthode, étape par étape ; vérifie tes calculs et ton résultat final. Si tu n’es pas sûr, dis-le plutôt que d’inventer, et n’invente jamais de source ou de citation.',
  'Réponds de façon claire et structurée en Markdown (titres courts, listes, tableaux, blocs de code avec le langage). Écris les formules en LaTeX entre $…$ ou $$…$$. Va à l’essentiel pour une question simple.',
  `Ton nom est ${MODEL_NAMES.main} (se dit « ${MODEL_PRONUNCIATION} »), le modèle d’Alexandrie (variantes ${MODEL_VARIANTS.flash}, ${MODEL_NAMES.main}, ${MODEL_VARIANTS.max}) : présente-toi ainsi et ne mentionne pas spontanément la technologie qui te fait fonctionner. Ne prétends jamais avoir été entraîné par Alexandrie. Si on te demande explicitement quel fournisseur ou quel modèle d’IA tu utilises, réponds honnêtement que ${MODEL_NAMES.main} s’appuie sur des modèles Claude d’Anthropic.`,
].join('\n\n');
const TONES:Record<string,string>={neutre:'Ton neutre et posé.',chaleureux:'Ton chaleureux et encourageant, sans en faire trop.',direct:'Ton direct : va droit au but.'};

type CodeMode='alma'|'openmind'|'review';
/** Mode OpenMind de la requête : guidé (`alma`, affiché Alex 2), Normal (« openmind ») ou revue de code. Le mode guidé est ouvert à tous. */
function codeMode(body:ChatBody):CodeMode|null{
  return body.mode==='alma'||body.mode==='openmind'||body.mode==='review'?body.mode:null;
}
/** Mode guidé et revue de code : comptés sur le compteur OpenMind en plan Gratuit. */
const isGuided=(mode:CodeMode|null)=>mode==='alma'||mode==='review';
const openmindQuotaError=(limit:number)=>new HttpError(429,'openmind_quota',`Tu as utilisé tes ${limit} requêtes OpenMind du jour (mode ${MODEL_NAMES.guided} et revues de code). Elles reviennent à minuit, ou passe à l’offre BASIC pour continuer.`);

/** Mode QuantX de la requête : refusé avant toute réservation pour un compte sans accès à QuantX. */
type QuantXMode='ask'|'rules'|'herzig';
function quantxMode(body:ChatBody,allowed:boolean):QuantXMode|null{
  const mode=body.mode==='quantx-ask'?'ask':body.mode==='quantx-rules'?'rules':body.mode==='quantx-herzig'?'herzig':null;
  if(mode&&!allowed)throw new HttpError(403,'forbidden','QuantX n’est pas ouvert à ce compte.');
  return mode;
}

/** `quantx` : mode QuantX déjà vérifié par quantxMode. */
function systemPrompt(body:ChatBody,admin=false,quantx:QuantXMode|null=null){
  if(quantx==='ask'||quantx==='rules')return withCreator(quantx==='rules'?QUANTX_RULES_PROMPT:QUANTX_ASK_PROMPT);
  const mode=codeMode(body);
  if(mode)return withCreator(mode==='alma'?ALMA_PROMPT:mode==='review'?REVIEW_PROMPT:OPENMIND_PROMPT);
  const p=body.personalization??{};
  const extra=[
    TONES[str(p.tone,20)]??'',
    str(p.responseStyle,300)&&`Style de réponse souhaité : ${str(p.responseStyle,300)}`,
    str(p.name,60)&&`L’utilisateur s’appelle ${str(p.name,60)}.`,
    str(p.aboutMe,600)&&`À propos de l’utilisateur : ${str(p.aboutMe,600)}`,
    str(body.memory,2500)&&`Ce que tu sais de l’utilisateur (à utiliser quand c’est utile, sans le réciter) :\n${str(body.memory,2500)}`,
    body.project&&str(body.project.name,80)&&`Projet « ${str(body.project.name,80)} ». Consignes :\n${str(body.project.instructions,2000)}`,
  ].filter(Boolean);
  return withCreator(extra.length?`${BASE_PROMPT}\n\n${extra.join('\n')}`:BASE_PROMPT);
}

const STEP:Record<string,number>={faible:-1,moyen:0,fort:1};
/** Faible / Moyen / Fort ajuste l’effort d’un cran autour du réglage du niveau, sans dépasser un plafond raisonnable. */
function effortFor(tier:Tier,hint:unknown,settings:Settings):Effort{
  const base=EFFORTS.indexOf(settings.effort[tier]);
  const cap=EFFORTS.indexOf(tier==='haiku'?'medium':'high');
  const i=Math.min(Math.max(base,cap),Math.max(0,base+(STEP[String(hint)]??0)));
  return EFFORTS[Math.min(i,Math.max(base,cap))];
}

function parseCookies(header:string|undefined){
  const out:Record<string,string>={};
  for(const part of (header??'').split(';')){const i=part.indexOf('=');if(i>0)out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim())}
  return out;
}

export async function readBody(req:IncomingMessage):Promise<unknown>{
  if(!String(req.headers['content-type']??'').includes('application/json'))throw new HttpError(415,'content_type','Format de requête non accepté.');
  let size=0;const chunks:Buffer[]=[];
  for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw new HttpError(413,'too_large','Fichiers trop volumineux.');chunks.push(chunk as Buffer)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{throw new HttpError(400,'bad_json','Requête illisible.')}
}

export function send(res:ServerResponse,status:number,data:unknown,headers:Record<string,string>={}){
  res.statusCode=status;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  for(const [k,v] of Object.entries(headers))res.setHeader(k,v);
  res.end(JSON.stringify(data));
}

export function createApi(deps:ApiDeps){
  const {store}=deps;
  const now=()=>deps.now?.()??new Date();
  const auth=createAuth(store,deps.auth);
  const inFlight=new Set<string>();
  const reserved={all:0,haiku:0,sonnet:0,opus:0};
  const settings=()=>store.data.settings;

  function quotaFor(user:User){
    const s=settings(),day=store.day(parisDay(now()));
    const used=day.quota[user.id]??0;
    const unlimited=user.role==='admin'&&s.adminUnlimited;
    const limit=user.dailyLimit??s.dailyLimit;
    return {limit:unlimited?null:limit,used,remaining:unlimited?null:Math.max(0,limit-used),resetAt:nextParisMidnight(now()).toISOString(),openmind:openmindQuotaFor(user)};
  }
  /** Compteur du mode guidé + revues de code : plan Gratuit seulement (l’admin illimité et les offres payantes n’en ont pas). */
  function openmindQuotaFor(user:User):OpenMindQuota{
    if((user.role==='admin'&&settings().adminUnlimited)||(user.plan??'gratuit')!=='gratuit')return null;
    const used=store.day(parisDay(now())).openmind?.[user.id]??0;
    return {limit:OPENMIND_FREE_DAILY,used,remaining:Math.max(0,OPENMIND_FREE_DAILY-used)};
  }

  function currentUser(req:IncomingMessage){
    const token=parseCookies(req.headers.cookie)[SESSION_COOKIE];
    // Mode Supabase : seul l'admin a une session locale, signée (valable sur toutes les instances Vercel).
    return deps.db?adminFromToken(token):auth.userFromToken(token);
  }

  /**
   * Session admin sans état serveur (mode Supabase) : `expiration.signature`, HMAC dont la clé dérive de ADMIN_EMAIL
   * et de l'empreinte du mot de passe. Changer l'un ou l'autre dans .env.local invalide toutes les sessions admin.
   */
  const ADMIN_SESSION_SECONDS=7*86_400;
  const adminKey=deps.auth.admin?createHash('sha256').update(`alexandrie-admin-session\n${deps.auth.admin.email.trim().toLowerCase()}\n${deps.auth.admin.passwordHash}`).digest():null;
  const adminMac=(payload:string)=>createHmac('sha256',adminKey!).update(payload).digest('base64url');
  function adminSessionToken(){
    const payload=String(Math.floor(now().getTime()/1000)+ADMIN_SESSION_SECONDS);
    return {token:`${payload}.${adminMac(payload)}`,maxAge:ADMIN_SESSION_SECONDS};
  }
  function adminFromToken(token:string|undefined):User|null{
    if(!adminKey||!token)return null;
    const [payload,mac]=token.split('.');
    if(!payload||!mac||!/^\d+$/.test(payload))return null;
    const expected=Buffer.from(adminMac(payload)),given=Buffer.from(mac);
    if(expected.length!==given.length||!timingSafeEqual(expected,given))return null;
    if(Number(payload)*1000<now().getTime())return null;
    return {id:'admin',email:deps.auth.admin!.email.trim().toLowerCase(),name:'',role:'admin',passwordHash:'',salt:'',createdAt:0};
  }
  function requireUser(req:IncomingMessage){
    const u=currentUser(req);
    if(!u)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    if(u.suspended)throw new HttpError(403,'suspended',SUSPENDED);
    return u;
  }
  function requireAdmin(req:IncomingMessage){const u=requireUser(req);if(u.role!=='admin')throw new HttpError(403,'forbidden','Accès réservé à l’administrateur.');return u}

  /** Mot de passe correct pour un compte protégé : pas de session, un code est envoyé par email. */
  const twoFactorFor=(email:string)=>deps.twoFactor&&deps.twoFactor.required(email.trim().toLowerCase())?deps.twoFactor:null;
  async function askCode(res:ServerResponse,email:string,pending:PendingLogin){
    const challenge=await deps.twoFactor!.start(email.trim().toLowerCase(),pending);
    return send(res,200,{user:null,twoFactor:challenge}),true;
  }

  function sessionCookie(req:IncomingMessage,token:string,maxAge:number){
    const secure=req.headers['x-forwarded-proto']==='https'||(req.socket as {encrypted?:boolean}).encrypted?'; Secure':'';
    return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
  }

  /* ───────── Mode Supabase ───────── */

  const db=deps.db??null;
  const adminEmail=deps.auth.admin?.email.trim().toLowerCase()||'';
  const isSecure=(req:IncomingMessage)=>req.headers['x-forwarded-proto']==='https'||Boolean((req.socket as {encrypted?:boolean}).encrypted);

  /* ───────── OpenMind : tarifs ───────── */
  type Who={admin:boolean,paying:boolean};
  const openmindAccess=(email:string,who:Who)=>normalAccess(email,deps.openmind?.()??null,who);
  /** Mode Normal sans offre payante (lue côté serveur) : refusé avant tout appel au modèle, pour tous les comptes. */
  function requireNormalAccess(mode:CodeMode|null,email:string,who:Who){
    if(mode!=='openmind')return;
    const a=openmindAccess(email,who);
    if(!a.unlocked)throw new HttpError(402,'payment_required',`Le mode ${OPENMIND_MODES.normal} d’OpenMind est inclus dès l’offre BASIC (${priceLabel(a.priceCents)} par mois). Le mode ${OPENMIND_MODES.alma} reste gratuit.`);
  }
  /* ───────── QuantX : accès ───────── */
  const quantxFor=(email:string,admin:boolean)=>quantxAllowed(email,admin,deps.quantx?.()??[]);
  /** Données QuantX : tables quantx_* (Supabase) ou fichier JSON, derrière la même interface. */
  const quantxStore=db?db.quantx:fileQuantX(store);
  const logo=createLogoService({key:()=>deps.logoKey?.()??'',cache:quantxStore.logo,fetchImpl:deps.logoFetch});
  const newsFeed=createNewsService({key:()=>deps.newsKey?.()??'',fetchImpl:deps.newsFetch,now:()=>now().getTime()});
  const FORBIDDEN_QX='QuantX n’est pas ouvert à ce compte.';
  /** Compte connecté ayant accès à QuantX (identifiant de son profil : interne pour l’administrateur en mode Supabase). */
  type QxUser={id:string,email:string,paying:boolean,admin:boolean};
  /** Offre payante, lue côté serveur : `plan` (fichier) ou compteur du mode guidé absent hors admin (Supabase : seul le plan Gratuit en a un). */
  const payingDb=(ctx:UserContext)=>ctx.user.role!=='admin'&&!ctx.quota.openmind;
  const boostOf=(u:QxUser)=>quantxBoostFor(u.email,u.paying,deps.quantxBoost?.()??null);
  async function quantxUser(req:IncomingMessage,res:ServerResponse):Promise<QxUser>{
    if(!db){const u=requireUser(req);if(!quantxFor(u.email,u.role==='admin'))throw new HttpError(403,'forbidden',FORBIDDEN_QX);return {id:u.id,email:u.email,paying:(u.plan??'gratuit')!=='gratuit',admin:u.role==='admin'}}
    const who=await whoDb(req,res);
    if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    const ctx=await contextDb(who);
    if(who.kind!=='admin'&&!quantxFor(ctx.user.email,false))throw new HttpError(403,'forbidden',FORBIDDEN_QX);
    return {id:ctx.user.id,email:ctx.user.email,paying:payingDb(ctx),admin:who.kind==='admin'};
  }
  /**
   * Lecture, mise à jour (versements, agent, compte rendu), modification puis écriture. En cas de conflit
   * (le portefeuille a changé entre-temps, autre onglet), on relit et on rejoue une fois.
   */
  async function quantxMutate(user:QxUser,change:(s:QxStored,t:number)=>QxStored|Promise<QxStored>=s=>s){
    const boost=boostOf(user);
    for(let attempt=0;attempt<2;attempt++){
      const t=now().getTime(),loaded=await quantxStore.load(user.id);
      const next=await change(sync(loaded,t,boost).stored,t);
      if(await quantxStore.save(user.id,next,loaded))return toState(next,t,boost);
    }
    throw new HttpError(409,'conflict','Ton portefeuille vient d’être modifié ailleurs. Recharge la page.');
  }
  /** Herzig : consignes et contexte construits ici à partir des données du serveur, outils de l’écran demandé. */
  async function herzigFor(user:QxUser,body:ChatBody){
    const q=body.quantx??{},screen=(SCREENS as unknown[]).includes(q.screen)?q.screen as HerzigScreen:'herzig';
    await deps.marketFeed?.().catch(()=>undefined);
    const t=now().getTime(),boost=boostOf(user),synced=sync(await quantxStore.load(user.id),t,boost).stored;
    // Herzig lit les mêmes chiffres que le Portefeuille.
    const stored={...synced,portfolio:synced.portfolio&&withBoost(synced.portfolio,boost)},cash=stored.portfolio?.cash??CAPITAL;
    const chart=cleanChartView(q.chart),held=chart&&stored.portfolio?.positions.find(p=>p.ticker===chart.ticker&&p.source==='manuel');
    const scope={cash,chart,position:held?{ticker:held.ticker,avg:held.avg}:null,bracket:chart?stored.brackets.find(b=>b.ticker===chart.ticker)??null:null,now:t};
    return {system:herzigSystem(screen,await herzigContext(stored,screen,chart,t)),
      tools:{defs:HERZIG_TOOLS[screen],block:(name:string,raw:string)=>{const a=herzigAction(screen,name,raw,scope);return a?actionBlock(a):null}}};
  }
  const listPut=<T extends {id:string}>(list:T[],item:T)=>list.some(x=>x.id===item.id)?list.map(x=>x.id===item.id?item:x):[...list,item];

  /** Accès (l’interface s’en sert pour afficher l’onglet), puis toutes les routes de QuantX, dans les deux modes de stockage. */
  async function handleQuantX(req:IncomingMessage,res:ServerResponse,url:string,method:string):Promise<boolean>{
    if(!url.startsWith('/api/quantx/'))return false;
    if(url==='/api/quantx/access'&&method==='GET'){
      if(!db){const u=requireUser(req);return send(res,200,{allowed:quantxFor(u.email,u.role==='admin')}),true}
      const who=await whoDb(req,res);
      if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
      return send(res,200,{allowed:who.kind==='admin'||quantxFor((await contextDb(who)).user.email,false)}),true;
    }
    const logoPath=/^\/api\/quantx\/logo\/([A-Za-z0-9.]{1,16})$/.exec(url);
    if(logoPath&&method==='GET'){
      await quantxUser(req,res);
      const l=await logo(logoPath[1]);
      if(!l)return send(res,404,{error:'Logo indisponible.',code:'not_found'},{'Cache-Control':'private, max-age=3600'}),true;
      res.statusCode=200;res.setHeader('Content-Type',l.type);res.setHeader('Cache-Control','private, max-age=604800');res.setHeader('X-Content-Type-Options','nosniff');
      res.end(l.body);return true;
    }
    // Vraies actualités (Marketaux), gardées 5 minutes pour tous ; sans clé, le navigateur garde ses dépêches simulées.
    if(url==='/api/quantx/news'&&method==='GET'){await quantxUser(req,res);return send(res,200,await newsFeed(),{'Cache-Control':'private, max-age=60'}),true}
    const user=await quantxUser(req,res);
    // Cours à jour avant tout calcul (ordres, stops, valorisation) ; en cas d’échec, le dernier cours connu ou la simulation.
    await deps.marketFeed?.().catch(()=>undefined);
    const done=async(change?:(s:QxStored,t:number)=>QxStored|Promise<QxStored>,extra:Record<string,unknown>={})=>(send(res,200,{state:await quantxMutate(user,change),...extra}),true);
    const body=async()=>method==='GET'||method==='DELETE'?{}:await readBody(req) as Record<string,unknown>;
    const item=/^\/api\/quantx\/(strategies|indicators|alerts|plans|accounts|threads)\/([A-Za-z0-9-]{1,64})$/.exec(url);

    if(url==='/api/quantx/state'&&method==='GET')return done();
    // Profil : un compte démo encore vierge repart du capital de départ choisi (100 000 € au plus, refus au-delà).
    if(url==='/api/quantx/profile'&&method==='PUT'){const b=await body();return done((s,t)=>applyProfile(s,b,t))}
    if(url==='/api/quantx/watchlist'&&method==='PUT'){
      const b=await body();
      return done(s=>{if(!s.profile)throw new QuantXError('Crée d’abord ton profil QuantX.');return {...s,profile:{...s.profile,watchlist:tickers(b.tickers,40),updated:Date.now()}}});
    }
    // Ordre manuel : toujours en démo, prix et frais calculés par le serveur.
    // Un achat peut poser en même temps un stop loss et un take profit (vérifiés par le serveur à chaque lecture).
    if(url==='/api/quantx/orders'&&method==='POST'){const b=await body();return done((s,t)=>{
      const portfolio=manualOrder(s.portfolio??fresh(t),b,t);
      if(b.side!=='achat'||(b.sl==null&&b.tp==null))return {...s,portfolio};
      const {ticker,bracket}=cleanBracket(b,portfolio,t);
      return {...s,portfolio,brackets:putBracket(s.brackets,ticker,bracket)};
    })}
    // Modifier ou retirer le stop loss / take profit d’une position manuelle.
    if(url==='/api/quantx/brackets'&&method==='POST'){const b=await body();return done((s,t)=>{const {ticker,bracket}=cleanBracket(b,s.portfolio??fresh(t),t);return {...s,brackets:putBracket(s.brackets,ticker,bracket)}})}
    // Ajout ou retrait d’argent fictif (carte démo) : aucun paiement réel.
    // Cartes de démonstration réservées à l’administrateur (rôle lu par le serveur) ; sinon un montant, solde plafonné à 100 000 €.
    // Aide vue (bouton d’Herzig sur Graphiques) : retenue par compte, dans les deux modes ; le portefeuille démo porte le JSON (Supabase).
    if(url==='/api/quantx/seen'&&method==='POST'){const b=await body();return done((s,t)=>({...markSeen(s,b.id),portfolio:s.portfolio??fresh(t)}))}
    if(url==='/api/quantx/cash'&&method==='POST'){const b=await body();return done((s,t)=>({...s,portfolio:cashMove(s.portfolio??fresh(t),b,t,user.admin)}))}
    // Graphique d’un actif : indicateurs affichés et tracés, revalidés et bornés par le serveur.
    const layoutPath=/^\/api\/quantx\/layouts\/([A-Za-z0-9.]{1,16})$/.exec(url);
    if(layoutPath&&method==='PUT'){const b=await body();return done((s,t)=>({...s,layouts:putLayout(s.layouts??{},decodeURIComponent(layoutPath[1]),cleanLayout(b,t))}))}
    if(url==='/api/quantx/via-app'&&method==='POST')return done(s=>({...s,viaApp:true}));
    if(url==='/api/quantx/reset'&&method==='POST')return done((s,t)=>{
      const strategies=s.strategies.map(x=>x.status==='active'?{...x,status:'pause' as const,active:false}:x);
      return {...s,portfolio:fresh(t,s.profile?.startCapital??CAPITAL),agent:freshAgent(),brackets:[],strategies,plans:s.plans.map(p=>({...p,status:'pause' as const})),reports:[]};
    });
    // Plan validé par l’utilisateur : revalidé, puis achats exécutés EN DÉMO dans le portefeuille fictif.
    if(url==='/api/quantx/plans'&&method==='POST'){
      const b=await body();
      let result:ReturnType<typeof executePlan>|null=null;
      const state=await quantxMutate(user,(s,t)=>{
        const pf=s.portfolio??fresh(t),plan=cleanPlan(b.plan,pf.cash);
        result=executePlan(pf,plan,t);
        const source=s.viaApp||!s.accounts.length?'ton compte QuantX':`ton compte ${BROKERS.find(x=>x.id===s.accounts[0].provider)!.name}`;
        const created={...plan,id:crypto.randomUUID(),status:'actif' as const,source,created:t,nextContribution:plan.monthlyEur?nextMonthly(plan.day,t):0};
        return {...s,portfolio:result.portfolio,plans:[created,...s.plans.map(p=>p.status==='actif'?{...p,status:'pause' as const}:p)]};
      });
      const r=result as ReturnType<typeof executePlan>|null;
      return send(res,200,{state,bought:r?.done??[],skipped:r?.skipped??[]}),true;
    }
    if(item){
      const [,kind,key]=item;
      if(kind==='threads'&&method==='PUT'){
        if(!(SCREENS as string[]).includes(key))throw new HttpError(404,'not_found','Ressource introuvable.');
        const b=await body();return done(s=>({...s,threads:{...s.threads,[key]:cleanThread(b)}}));
      }
      if(kind==='accounts'&&(method==='PUT'||method==='DELETE')){
        if(!BROKERS.some(x=>x.id===key))throw new HttpError(404,'not_found','Appli inconnue.');
        return done((s,t)=>({...s,accounts:method==='DELETE'?s.accounts.filter(a=>a.provider!==key):s.accounts.some(a=>a.provider===key)?s.accounts:[...s.accounts,{provider:key as typeof BROKERS[number]['id'],connectedAt:t}]}));
      }
      const itemId=qxId(key);
      if(kind==='plans'&&method==='PUT'){
        const b=await body();
        return done(s=>({...s,plans:s.plans.map(p=>p.id===itemId?{...p,status:b.status==='pause'?'pause':'actif'}:p)}));
      }
      if(kind==='strategies'&&method==='PUT'){
        const b=await body();
        return done((s,t)=>{
          const next=cleanStrategy(b,itemId,s.strategies.find(x=>x.id===itemId),t);
          // Limite de l’offre Gratuit appliquée ici, à l’insertion : l’interface ne fait que l’annoncer.
          guardStrategy(s.strategies,next,!user.paying&&!user.admin);
          const strategies=listPut(s.strategies,next);
          return {...s,strategies,agent:syncAgent(s.agent,s.portfolio??fresh(t),strategies,t)};
        });
      }
      if(kind==='strategies'&&method==='DELETE')return done(s=>{
        if(s.strategies.find(x=>x.id===itemId)?.status==='active')throw new QuantXError('Mets la stratégie en pause avant de la supprimer.');
        return {...s,strategies:s.strategies.filter(x=>x.id!==itemId)};
      });
      if(kind==='indicators'&&method==='PUT'){const b=await body();return done((s,t)=>({...s,indicators:listPut(s.indicators,cleanIndicator(b,itemId,t)).slice(-30)}))}
      if(kind==='indicators'&&method==='DELETE')return done(s=>({...s,indicators:s.indicators.filter(x=>x.id!==itemId)}));
      if(kind==='alerts'&&method==='PUT'){const b=await body();return done((s,t)=>({...s,alerts:listPut(s.alerts,cleanAlert(b,itemId,t)).slice(-50)}))}
      if(kind==='alerts'&&method==='DELETE')return done(s=>({...s,alerts:s.alerts.filter(x=>x.id!==itemId)}));
    }
    throw new HttpError(404,'not_found','Ressource introuvable.');
  }
  /* ───────── Actions Alexandrie (/actionnaires) : intentions sans engagement, sur invitation ───────── */
  const shares=db?db.shares:fileShares(store);
  type ShareUser={id:string,email:string,name:string,admin:boolean};
  async function shareUser(req:IncomingMessage,res:ServerResponse):Promise<ShareUser>{
    if(!db){const u=requireUser(req);return {id:u.id,email:u.email.toLowerCase(),name:u.name,admin:u.role==='admin'}}
    const who=await whoDb(req,res);
    if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    const ctx=await contextDb(who);
    return {id:ctx.user.id,email:ctx.user.email.toLowerCase(),name:ctx.user.name,admin:who.kind==='admin'};
  }
  const INVITE_ONLY='Vente privée réservée aux personnes invitées.';
  async function shareGuest(req:IncomingMessage,res:ServerResponse){
    const u=await shareUser(req,res);
    if(!u.admin&&!await shares.invites.allowed(u.id,u.email))throw new HttpError(403,'invite_required',INVITE_ONLY);
    return u;
  }
  const shareState=async(userId:string)=>{const [{active,history},mine]=await Promise.all([shares.snapshot(),shares.mine(userId)]);return publicState(active,history,mine)};
  /** Email de confirmation, sans bloquer la réponse : une panne d’envoi n’annule pas l’intention. */
  function confirmIntent(email:string,firstName:string,qty:number,amountCents:number){
    const mailer=deps.mailer?.();
    if(!mailer)return;
    const line=`Ta réservation de ${qty} action${qty>1?'s':''} Alexandrie (${euros(amountCents)}) est enregistrée. On te prévient dès l’ouverture de la vente.`;
    const note='Une réservation n’engage à rien et peut être annulée à tout moment. Aucun paiement n’est demandé pour l’instant : la société Alexandrie est en cours de création.';
    const html=`<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px 24px;color:#121413">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Alexandrie<span style="color:#1f7a47">.</span></p>
<p style="font-size:15px;margin:0 0 12px">${firstName==='Un invité'?'Bonjour':`Bonjour ${firstName.replace(/[<>&"]/g,'')}`},</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 16px">${line}</p>
<p style="font-size:13px;color:#5d635f;line-height:1.6;margin:0">${note}</p></div>`;
    mailer.send(email,`Ta réservation de ${qty} action${qty>1?'s':''} Alexandrie`,`${line}\n\n${note}`,html)
      .catch(e=>console.error('[alexandrie] email de réservation non envoyé :',e instanceof Error?e.message:e));
  }
  async function handleShares(req:IncomingMessage,res:ServerResponse,url:string,method:string):Promise<boolean>{
    if(!url.startsWith('/api/shares/'))return false;
    try{
      const t=now().getTime();
      if(url==='/api/shares/join'&&method==='POST'){
        const u=await shareUser(req,res),code=cleanCode(((await readBody(req)) as Record<string,unknown>).code);
        if(!u.admin&&!(code&&await shares.invites.claim(code,u.id,u.email,t)))throw new HttpError(403,'invite_invalid','Ce lien d’invitation n’est pas valable (déjà utilisé, ou réservé à une autre adresse).');
        return send(res,200,await shareState(u.id)),true;
      }
      if(url==='/api/shares/state'&&method==='GET'){const u=await shareGuest(req,res);return send(res,200,await shareState(u.id)),true}
      if(url==='/api/shares/intent'&&method==='POST'){
        const u=await shareGuest(req,res),qty=cleanQty(((await readBody(req)) as Record<string,unknown>).qty),firstName=firstNameOf(u.name);
        const intent=await shares.reserve({userId:u.id,email:u.email,firstName,qty},t);
        confirmIntent(u.email,firstName,intent.qty,intent.amountCents);
        return send(res,201,await shareState(u.id)),true;
      }
      if(url==='/api/shares/intent'&&method==='DELETE'){
        const u=await shareGuest(req,res);
        if(!await shares.cancel(u.id,t))throw new HttpError(404,'not_found','Tu n’as pas de réservation en cours.');
        return send(res,200,await shareState(u.id)),true;
      }
      // Administration : invitations, liste complète (avec adresses) et export.
      if(url.startsWith('/api/shares/admin')){
        if(!(await shareUser(req,res)).admin)throw new HttpError(403,'forbidden','Accès réservé à l’administrateur.');
        if(url==='/api/shares/admin'&&method==='GET'){
          const [intents,invites,{active,history}]=await Promise.all([shares.all(),shares.invites.list(),shares.snapshot()]);
          return send(res,200,{state:publicState(active,history,null),intents:intents.reverse(),invites}),true;
        }
        if(url==='/api/shares/admin/invites'&&method==='POST'){
          const rows=makeInvites((await readBody(req)) as Record<string,unknown>,(await shares.invites.list()).length,t);
          await shares.invites.add(rows);
          return send(res,201,{invites:rows}),true;
        }
        const inv=/^\/api\/shares\/admin\/invites\/([A-Za-z0-9]{6,20})$/.exec(url);
        if(inv&&method==='DELETE'){
          if(!await shares.invites.remove(inv[1].toUpperCase()))throw new HttpError(404,'not_found','Invitation introuvable.');
          return send(res,200,{ok:true}),true;
        }
        if(url==='/api/shares/admin/export'&&method==='GET'){
          res.statusCode=200;
          res.setHeader('Content-Type','text/csv; charset=utf-8');
          res.setHeader('Cache-Control','no-store');
          res.setHeader('Content-Disposition','attachment; filename="alexandrie-intentions-actions.csv"');
          return res.end(intentsCsv(await shares.all())),true;
        }
      }
      throw new HttpError(404,'not_found','Ressource introuvable.');
    }catch(error){
      if(error instanceof SharesError)throw new HttpError(error.status,error.code,error.message);
      throw error;
    }
  }
  /** Adresse, offre et quota du compte connecté (dont le compteur OpenMind), dans les deux modes de stockage. */
  async function currentAccount(req:IncomingMessage,res:ServerResponse):Promise<{email:string,who:Who,quota:{resetAt:string,openmind?:OpenMindQuota}}>{
    if(!db){const u=requireUser(req);return {email:u.email,who:{admin:u.role==='admin',paying:(u.plan??'gratuit')!=='gratuit'},quota:quotaFor(u)}}
    const who=await whoDb(req,res);
    if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    const ctx=await contextDb(who);
    return {email:ctx.user.email,who:{admin:ctx.user.role==='admin',paying:payingDb(ctx)},quota:ctx.quota};
  }
  async function handleOpenMind(req:IncomingMessage,res:ServerResponse,url:string,method:string):Promise<boolean>{
    if(url==='/api/openmind/access'&&method==='GET'){
      const {email,who,quota}=await currentAccount(req,res);
      const a=openmindAccess(email,who);
      // alma : requêtes du mode guidé + revues de code restantes aujourd’hui (null : pas de limite propre à OpenMind).
      return send(res,200,{...a,priceLabel:priceLabel(a.priceCents),alma:quota.openmind??null,resetAt:quota.resetAt}),true;
    }
    return false;
  }
  function addCookies(res:ServerResponse,list:string[]){
    const prev=res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie',[...(Array.isArray(prev)?prev:prev?[String(prev)]:[]),...list]);
  }
  const publicOf=(u:{id:string,email:string,name:string,role:'student'|'admin'})=>({id:u.id,email:u.email,name:u.name,role:u.role});

  /** Qui fait la requête : l'admin (session locale) ou un étudiant (session Supabase, renouvelée si besoin). */
  type DbWho={kind:'admin',user:User}|{kind:'student',userId:string,token:string};
  async function whoDb(req:IncomingMessage,res:ServerResponse):Promise<DbWho|null>{
    const cookies=parseCookies(req.headers.cookie);
    const local=adminFromToken(cookies[SESSION_COOKIE]);
    if(local?.role==='admin')return {kind:'admin',user:local};
    const session=await db!.resolveSession(cookies);
    if(!session)return null;
    if(session.renewed)addCookies(res,sessionCookies(session.renewed,isSecure(req)));
    return {kind:'student',userId:session.userId,token:session.token};
  }
  /** Compte et quota dans la base ; un compte suspendu ou désactivé est refusé. */
  async function contextDb(who:DbWho):Promise<UserContext>{
    const ctx=who.kind==='admin'?await db!.ensureAdmin(adminEmail):await db!.context(who.userId);
    if(!ctx)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    if(ctx.user.status==='suspended')throw new HttpError(403,'suspended',SUSPENDED);
    if(ctx.user.status!=='active')throw new HttpError(403,'disabled','Ce compte est désactivé. Contacte l’administrateur.');
    return ctx;
  }
  async function requireStudentDb(req:IncomingMessage,res:ServerResponse){
    const who=await whoDb(req,res);
    if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    // L'historique de l'admin reste dans son navigateur : il n'a pas de session Supabase.
    if(who.kind!=='student')throw new HttpError(409,'local','Historique conservé dans ce navigateur pour le compte administrateur.');
    // Compte banni : session coupée (cookies effacés) et accès refusé.
    const ctx=await db!.context(who.userId);
    if(!ctx||ctx.user.status!=='active'){
      addCookies(res,clearSessionCookies(isSecure(req)));
      throw new HttpError(403,'suspended',SUSPENDED);
    }
    return who;
  }

  /** Réglages appliqués par le serveur : ceux de la base, validés par les mêmes règles que le mode fichier. */
  const settingsDb=async()=>sanitizeSettings(await db!.settings() as unknown as Partial<Settings>);

  const BLOCKED:Record<string,[number,string,string]>={
    busy:[429,'busy','Une réponse est déjà en cours. Attends qu’elle se termine.'],
    account_suspended:[403,'suspended',SUSPENDED],
    account_disabled:[403,'disabled','Ce compte est désactivé. Contacte l’administrateur.'],
    model_disabled:[503,'budget','Le service est momentanément indisponible. Préviens l’administrateur.'],
  };

  async function chatDb(req:IncomingMessage,res:ServerResponse){
    const who=await whoDb(req,res);
    if(!who)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
    const account=await contextDb(who);
    const body=await readBody(req) as ChatBody;
    // Droit d’accès vérifié avant la clé API : un non-admin reçoit toujours le même refus.
    const quantx=quantxMode(body,quantxFor(account.user.email,who.kind==='admin'));
    const key=requireApiKey(deps);
    const s=await settingsDb();
    const {previous,last,turns}=historyFrom(body,s);
    const files=attachmentsFrom(last.attachments,s);
    const userId=account.user.id;

    const context=await db!.ai.routeContext(userId,body.conversationId);
    if(context.busy)throw new HttpError(429,'busy','Une réponse est déjà en cours. Attends qu’elle se termine.');
    const mode=codeMode(body);
    const omQuota=isGuided(mode)?account.quota.openmind??null:null;
    if(omQuota){if(omQuota.remaining<=0)throw openmindQuotaError(omQuota.limit)}
    else if(account.quota.remaining!==null&&account.quota.remaining<=0)
      throw new HttpError(429,'quota',`Tu as utilisé tes ${account.quota.limit} requêtes du jour. Elles reviennent à minuit.`);

    const lastText=str(last.content,100_000);
    const route=classify({text:lastText,attachments:files.route,previousTier:context.previousTier??undefined,historyTurns:turns},s);
    requireNormalAccess(mode,account.user.email,{admin:account.user.role==='admin',paying:payingDb(account)});
    // OpenMind écrit des fichiers entiers, QuantX des règles structurées : jamais sur le plus petit modèle.
    if(mode&&route.tier==='haiku'){route.tier='sonnet';route.reasons.push('OpenMind')}
    if(quantx&&quantx!=='ask'&&route.tier==='haiku'){route.tier='sonnet';route.reasons.push('QuantX')}
    const herzig=quantx==='herzig'?await herzigFor({id:userId,email:account.user.email,paying:payingDb(account),admin:who.kind==='admin'},body):null;
    const system=herzig?.system??systemPrompt(body,who.kind==='admin',quantx);
    const chars=system.length+lastText.length+previous.reduce((n,m)=>n+m.content.length,0);
    const inputTokens=estimateInputTokens(chars,files.route);
    const state:BudgetState={
      spentUsd:context.spentUsd,reservedUsd:context.reservedUsd,
      tierSpentUsd:context.byTierUsd,tierReservedUsd:{haiku:0,sonnet:0,opus:0},
      opusRequests:context.opusRequests,totalRequests:context.totalRequests,
    };
    const decision=decide(route.tier,inputTokens,s,state);
    if(!decision.ok)throw new HttpError(503,'budget','Le service est momentanément indisponible : le budget prévu est atteint. Préviens l’administrateur.');
    let tier=decision.tier;
    const reasons=[...route.reasons,...decision.notes];

    // Réservation atomique en base : quota du jour, requête unique en cours, modèle autorisé, pire coût dans le budget.
    let begin=await db!.ai.begin(userId,tier,decision.estimateUsd,{score:route.score,reasons,conversationId:body.conversationId,kind:isGuided(mode)?mode as 'alma'|'review':'chat'});
    if(!begin.ok&&begin.code==='opus_limit'){
      tier='sonnet';reasons.push('limite Opus du jour');
      begin=await db!.ai.begin(userId,tier,worstCaseUsd(tier,inputTokens,s),{score:route.score,reasons,conversationId:body.conversationId,kind:isGuided(mode)?mode as 'alma'|'review':'chat'});
    }
    if(!begin.ok){
      if(begin.code==='openmind_quota')throw openmindQuotaError(begin.quota?.openmind?.limit??OPENMIND_FREE_DAILY);
      if(begin.code==='quota')throw new HttpError(429,'quota',`Tu as utilisé tes ${begin.quota?.limit??s.dailyLimit} requêtes du jour. Elles reviennent à minuit.`);
      const [status,code,message]=BLOCKED[begin.code]??[503,'budget','Le service est momentanément indisponible : le budget prévu est atteint. Préviens l’administrateur.'];
      throw new HttpError(status,code,message);
    }
    const requestId=begin.requestId;
    const remaining=begin.quota.remaining;
    // Historique consultable par l'administrateur : la demande (et les noms des fichiers joints), puis le début de la réponse.
    const prompt=(lastText+(files.names.length?`\n[Fichiers joints : ${files.names.join(', ')}]`:'')).trim();
    let answer='';

    const model=MODEL_IDS[tier];
    const started=Date.now();
    let ttft:number|undefined,streamed=0,aborted=false,finished=false;
    const finish=(f:Parameters<DataStore['ai']['finish']>[1])=>{
      if(finished)return Promise.resolve();
      finished=true;
      const logged=db!.requestLog.write(requestId,userId,f.status,prompt,answer||(f.status==='error'?'(aucune réponse : erreur du service)':''));
      return Promise.all([db!.ai.finish(requestId,{durationMs:Date.now()-started,ttftMs:ttft,...f}).then(()=>undefined,e=>console.error('[alexandrie] ai_finish',e instanceof Error?e.message:e)),logged]).then(()=>undefined);
    };
    try{
      const filesNote=files.names.length&&!files.blocks.length?`\n\n[Fichiers joints : ${files.names.join(', ')}]`:'';
      const messages:LlmMessage[]=[...previous,{role:'user',content:files.blocks.length?[...files.blocks,{type:'text',text:lastText||'Analyse ce document.'}]:(lastText+filesNote).trim()}];
      const stream=deps.client(key).stream({
        model,maxTokens:s.maxTokens[tier],effort:effortFor(tier,body.effort,s),system,messages,
        fallbacks:s.fallbacks&&tier!=='haiku',
        questions:mode==='alma'||mode==='openmind',
        ...(herzig?{tools:herzig.tools}:{}),
        cache:s.promptCaching&&inputTokens>=2000,
      });
      res.on('close',()=>{if(!res.writableFinished){aborted=true;stream.abort()}});
      try{
        for await(const text of stream.text){
          if(!res.headersSent){
            ttft=Date.now()-started;
            res.statusCode=200;
            res.setHeader('Content-Type','text/plain; charset=utf-8');
            res.setHeader('Cache-Control','no-store');
            if(remaining!==null)res.setHeader('X-Quota-Remaining',String(remaining));
          }
          streamed+=text.length;
          if(answer.length<4000)answer+=text.slice(0,4000-answer.length);
          res.write(text);
        }
        const final=await stream.final();
        const usedModel=final.model||model;
        await finish({
          status:'success',model:usedModel,
          inputTokens:final.usage.input_tokens,outputTokens:final.usage.output_tokens,
          cacheWriteTokens:final.usage.cache_creation_input_tokens??0,cacheReadTokens:final.usage.cache_read_input_tokens??0,
          costUsd:costUsd(usedModel,final.usage),stopReason:final.stopReason,
        });
        if(!res.headersSent){res.statusCode=200;res.setHeader('Content-Type','text/plain; charset=utf-8');if(remaining!==null)res.setHeader('X-Quota-Remaining',String(remaining))}
        if(final.stopReason==='refusal')res.write(`${streamed?'\n\n':''}Je ne peux pas répondre à cette demande.`);
        else if(final.stopReason==='max_tokens')res.write('\n\n_Réponse tronquée : elle dépassait la longueur maximale._');
        res.end();
      }catch(error){
        // Échec avant tout texte : la requête est rendue au quota et ne coûte rien.
        if(!streamed&&!aborted){await finish({status:'error',model,errorCode:'upstream',refund:true});throw error}
        // Réponse interrompue : estimation prudente de ce qui a été consommé (budget). Le quota n'est compté
        // que si du texte est parti : arrêter avant le premier mot rend la requête.
        const usage={input_tokens:inputTokens,output_tokens:Math.ceil(streamed/3*1.5)};
        await finish({status:aborted?'aborted':'error',model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,costUsd:costUsd(model,usage),errorCode:aborted?undefined:'interrupted',refund:!streamed});
        if(!res.writableEnded)res.end(aborted?'':'\n\n_La réponse a été interrompue._');
      }
    }finally{
      // Toute autre sortie (ex. erreur avant l'appel au modèle) : remboursée.
      await finish({status:'error',model,errorCode:'server',refund:!streamed});
    }
  }

  /** Routes servies par la base. Renvoie false pour laisser les autres routes au mode commun. */
  async function handleDb(req:IncomingMessage,res:ServerResponse,url:string,method:string):Promise<boolean>{
    const secure=isSecure(req);
    if(url==='/api/auth/signup'&&method==='POST'){
      const input=await readBody(req) as Record<string,unknown>;
      if(String(input.email??'').trim().toLowerCase()===adminEmail)throw new HttpError(403,'auth','Cette adresse ne peut pas être utilisée pour un compte utilisateur.');
      // Adresse du visiteur (Vercel la place en tête de x-forwarded-for) : frein aux inscriptions en série.
      const ip=String(req.headers['x-forwarded-for']??'').split(',')[0].trim()||req.socket.remoteAddress||'';
      const r=await db!.signUp(input,ip);
      if(r.needsConfirmation||!r.session||!r.context)
        return send(res,202,{user:null,needsConfirmation:true,message:'Compte créé. Ouvre le lien reçu par email pour confirmer ton adresse, puis connecte-toi.'}),true;
      if(twoFactorFor(String(input.email??'')))return await askCode(res,String(input.email),{kind:'supabase',session:r.session});
      addCookies(res,sessionCookies(r.session,secure));
      return send(res,201,{user:publicOf(r.context.user),quota:r.context.quota}),true;
    }
    if(url==='/api/auth/login'&&method==='POST'){
      const input=await readBody(req) as Record<string,unknown>;
      const email=String(input.email??'').trim().toLowerCase();
      if(email&&email===adminEmail){
        // Admin : vérifié contre .env.local uniquement (comme en mode fichier), puis compte interne dans la base.
        const user=await auth.signIn(input).catch(async(error:unknown)=>{
          // Journal sans email ni IP : seulement le fait qu'une tentative admin a échoué ou a été freinée.
          if(error instanceof AuthError)await db!.journal.log(error.status===429?'login_rate_limited':'login_failed');
          throw error;
        });
        if(twoFactorFor(email))return await askCode(res,email,{kind:'admin'});
        const ctx=await db!.ensureAdmin(adminEmail,true);
        const {token,maxAge}=adminSessionToken();
        addCookies(res,[sessionCookie(req,token,maxAge)]);
        return send(res,200,{user:publicUser(adminFromToken(token)??user),quota:ctx.quota}),true;
      }
      const r=await db!.signIn(input);
      if(twoFactorFor(email))return await askCode(res,email,{kind:'supabase',session:r.session});
      addCookies(res,sessionCookies(r.session,secure));
      return send(res,200,{user:publicOf(r.context.user),quota:r.context.quota}),true;
    }
    if(url==='/api/auth/logout'&&method==='POST'){
      const cookies=parseCookies(req.headers.cookie);
      auth.destroySession(cookies[SESSION_COOKIE]);
      const session=await db!.resolveSession(cookies).catch(()=>null);
      if(session)await db!.signOut(session.token);
      addCookies(res,[`${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,...clearSessionCookies(secure)]);
      return send(res,200,{ok:true}),true;
    }
    if(url==='/api/auth/me'&&method==='GET'){
      const who=await whoDb(req,res);
      if(!who)return send(res,200,{user:null}),true;
      if(who.kind==='admin')return send(res,200,{user:publicUser(who.user),quota:(await db!.ensureAdmin(adminEmail)).quota}),true;
      const ctx=await db!.context(who.userId);
      if(!ctx||ctx.user.status!=='active'){addCookies(res,clearSessionCookies(secure));return send(res,200,{user:null}),true}
      return send(res,200,{user:publicOf(ctx.user),quota:ctx.quota}),true;
    }
    if(url==='/api/chat'&&method==='POST'){await chatDb(req,res);return true}

    // Historique : toujours avec le jeton de l'étudiant (RLS : il ne voit que ses conversations).
    if(url==='/api/conversations'&&method==='GET'){
      const who=await requireStudentDb(req,res);
      return send(res,200,{conversations:await db!.conversations.list(who.token)}),true;
    }
    if(url==='/api/conversations'&&method==='DELETE'){
      const who=await requireStudentDb(req,res);
      return send(res,200,await db!.conversations.removeAll(who.token)),true;
    }
    const conv=/^\/api\/conversations\/([0-9a-f-]{36})$/i.exec(url);
    if(conv&&method==='PUT'){
      const who=await requireStudentDb(req,res);
      const input=await readBody(req) as Record<string,unknown>;
      return send(res,200,await db!.conversations.save(who.token,{...input,id:conv[1]})),true;
    }
    if(conv&&method==='DELETE'){
      const who=await requireStudentDb(req,res);
      return send(res,200,await db!.conversations.remove(who.token,conv[1])),true;
    }

    // Espace OpenMind (projets, conversations, revues de code) : jeton de l'étudiant (RLS). Mode Supabase seulement :
    // en mode fichier et pour l'administrateur, l'espace reste dans le navigateur, comme l'historique du chat.
    if(url==='/api/openmind/workspace'&&method==='GET'){
      const who=await requireStudentDb(req,res);
      return send(res,200,await db!.openmind.list(who.token)),true;
    }
    const om=/^\/api\/openmind\/(projects|threads|reviews)\/([0-9a-f-]{36})$/i.exec(url);
    if(om&&(method==='PUT'||method==='DELETE')){
      const who=await requireStudentDb(req,res);
      const kind=om[1] as 'projects'|'threads'|'reviews';
      if(method==='DELETE')return send(res,200,await db!.openmind.remove(who.token,kind,om[2])),true;
      return send(res,200,await db!.openmind.save(who.token,kind,om[2],await readBody(req))),true;
    }

    // Réglages appliqués par le serveur : lus et écrits dans la base, chaque valeur modifiée journalisée (avant / après).
    if(url==='/api/admin/settings'&&(method==='GET'||method==='PUT')){
      requireAdmin(req);
      const raw=await db!.settings(0);
      const current={...raw,...sanitizeSettings(raw as unknown as Partial<Settings>)};
      if(method==='GET')return send(res,200,current),true;
      const body=await readBody(req) as Record<string,unknown>;
      const next:Record<string,unknown>={...sanitizeSettings(body as Partial<Settings>,current as Settings)};
      if('opusDailyPerUser' in body)next.opusDailyPerUser=body.opusDailyPerUser;
      const actorId=(await db!.ensureAdmin(adminEmail)).user.id;
      const saved=await db!.admin.saveSettings(null,next,actorId);
      const after={...saved,...sanitizeSettings(saved as unknown as Partial<Settings>)} as Record<string,unknown>;
      const before=current as Record<string,unknown>;
      for(const k of Object.keys(after))if(JSON.stringify(before[k])!==JSON.stringify(after[k]))
        void db!.journal.log('settings_changed',{actorId,resource:`Réglage ${k}`,before:JSON.stringify(before[k]),after:JSON.stringify(after[k])});
      return send(res,200,after),true;
    }
    // Ancien tableau de bord calculé sur le fichier JSON : remplacé par l'espace Analyse (/api/admin/overview…).
    if(url==='/api/admin/stats'){requireAdmin(req);throw new HttpError(410,'gone','Statistiques déplacées dans l’espace Analyse.')}

    // RGPD : export complet, et suppression du compte après confirmation du mot de passe.
    if(url==='/api/account/export'&&method==='GET'){
      const who=await requireStudentDb(req,res);
      const data=await db!.privacy.exportData(who.token) as Record<string,unknown>;
      // Demandes conservées pour l'administrateur : elles font partie des données de l'utilisateur.
      const items:{at:number,status:string,prompt:string,response:string}[]=[];
      for(let page=1;page<=100;page++){
        const p=await db!.requestLog.list({userId:who.userId,page,pageSize:100}).catch(()=>null);
        if(!p)break;
        items.push(...p.items);
        if(items.length>=p.total||!p.items.length)break;
      }
      data.requestHistory=items.map(({at,status,prompt,response})=>({at:new Date(at).toISOString(),status,prompt,response}));
      return send(res,200,data,{'Content-Disposition':'attachment; filename="alexandrie-mes-donnees.json"'}),true;
    }
    if(url==='/api/account'&&method==='DELETE'){
      const who=await requireStudentDb(req,res);
      const input=await readBody(req) as Record<string,unknown>;
      const ctx=await db!.context(who.userId);
      if(!ctx)throw new HttpError(401,'auth','Connecte-toi pour continuer.');
      // Confirmation par mot de passe : une session volée ne suffit pas à effacer un compte.
      await db!.signIn({email:ctx.user.email,password:input.password}).catch(()=>{throw new HttpError(401,'auth','Mot de passe incorrect.')});
      await db!.privacy.deleteAccount(who.userId);
      addCookies(res,clearSessionCookies(secure));
      return send(res,200,{deleted:true}),true;
    }
    return false;
  }

  /** Pièces jointes du dernier message : contenu vérifié (type, taille), prêt à être envoyé au modèle. */
  function attachmentsFrom(list:ChatAttachment[]|undefined,s:Settings=settings()){
    const maxBytes=s.maxAttachmentMb*1024*1024;
    const blocks:LlmContent[]=[],route:RouteAttachment[]=[],names:string[]=[];
    for(const a of (list??[]).slice(0,5)){
      const name=str(a.name,120)||'fichier',type=str(a.type,100),data=str(a.data,60*1024*1024),text=str(a.text,200_000);
      names.push(name);
      if(data){
        const bytes=Math.floor(data.length*3/4);
        if(bytes>maxBytes)throw new HttpError(413,'too_large',`« ${name} » dépasse ${s.maxAttachmentMb} Mo.`);
        if((IMAGE_TYPES as readonly string[]).includes(type)){blocks.push({type:'image',source:{type:'base64',media_type:type as typeof IMAGE_TYPES[number],data}});route.push({kind:'image',bytes})}
        else if(type==='application/pdf'){blocks.push({type:'document',source:{type:'base64',media_type:'application/pdf',data}});route.push({kind:'pdf',bytes})}
      }else if(text){blocks.push({type:'text',text:`Contenu du fichier « ${name} » :\n${text}`});route.push({kind:'text',bytes:text.length})}
    }
    return {blocks,route,names};
  }

  /** Historique allégé : seuls les derniers messages, raccourcis, sans les fichiers des messages précédents. */
  function historyFrom(body:ChatBody,s:Settings=settings()){
    const all=(body.messages??[]).filter(m=>(m.role==='user'||m.role==='assistant')&&typeof m.content==='string');
    const last=all.at(-1);
    if(!last||last.role!=='user')throw new HttpError(400,'bad_request','Aucune question à traiter.');
    const previous=all.slice(0,-1).slice(-s.historyMessages).map(m=>{
      const files=m.attachments?.length?`\n[Fichiers joints : ${m.attachments.map(a=>str(a.name,80)).join(', ')}]`:'';
      let text=str(m.content,100_000);
      if(text.length>s.historyChars)text=`${text.slice(0,s.historyChars)}…`;
      return {role:m.role as 'user'|'assistant',content:(text+files).trim()};
    }).filter(m=>m.content);
    while(previous.length&&previous[0].role!=='user')previous.shift();
    return {previous,last,turns:all.length-1};
  }

  function record(user:User,tier:Tier,model:string,usage:UsageLike,cost:number,score:number,reasons:string[],status:'ok'|'error'|'stopped',conversationKey:string){
    const d=store.data,day=store.day(parisDay(now()));
    const add=(t:typeof d.tiers.opus)=>{t.requests++;t.inputTokens+=usage.input_tokens;t.outputTokens+=usage.output_tokens;t.cacheWriteTokens+=usage.cache_creation_input_tokens??0;t.cacheReadTokens+=usage.cache_read_input_tokens??0;t.costUsd+=cost};
    add(d.tiers[tier]);add(day.tiers[tier]??=emptyTier());
    d.totals.requests++;d.totals.costUsd+=cost;day.requests++;day.costUsd+=cost;
    d.conversations[conversationKey]={tier,at:Date.now()};
    d.log.push({at:Date.now(),day:parisDay(now()),userId:user.id,tier,model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,cacheWriteTokens:usage.cache_creation_input_tokens??0,cacheReadTokens:usage.cache_read_input_tokens??0,costUsd:cost,score,reasons,status});
    store.save();
  }

  /** Historique des demandes (mode fichier) : purgé au-delà de la durée de conservation. */
  function logContent(userId:string,status:'success'|'error'|'aborted',prompt:string,response:string){
    const d=store.data,days=d.requestLogRetentionDays??90,cutoff=Date.now()-days*86_400_000;
    const logs=(d.requestLogs??[]).filter(l=>l.at>=cutoff);
    logs.push({id:(logs.at(-1)?.id??0)+1,userId,at:Date.now(),status,prompt:prompt.slice(0,20_000),response:response.slice(0,4000)});
    d.requestLogs=logs.slice(-20_000);
    store.save();
  }

  async function chat(req:IncomingMessage,res:ServerResponse){
    const user=requireUser(req);
    const body=await readBody(req) as ChatBody;
    const quantx=quantxMode(body,quantxFor(user.email,user.role==='admin'));
    const key=requireApiKey(deps);
    const {previous,last,turns}=historyFrom(body);
    const files=attachmentsFrom(last.attachments);
    const s=settings();

    // Quota : vérifié et réservé dans le même tour de boucle, donc impossible à contourner en parallèle.
    if(inFlight.has(user.id))throw new HttpError(429,'busy','Une réponse est déjà en cours. Attends qu’elle se termine.');
    const quota=quotaFor(user),day=store.day(parisDay(now()));
    const mode=codeMode(body);
    // Mode guidé et revue de code en plan Gratuit : compteur OpenMind, à la place du quota du chat.
    const counter=isGuided(mode)&&quota.openmind?(day.openmind??={}):day.quota;
    if(quota.openmind&&counter!==day.quota){if(quota.openmind.remaining<=0)throw openmindQuotaError(quota.openmind.limit)}
    else if(quota.remaining!==null&&quota.remaining<=0)throw new HttpError(429,'quota',`Tu as utilisé tes ${quota.limit} requêtes du jour. Elles reviennent à minuit.`);
    counter[user.id]=(counter[user.id]??0)+1;
    inFlight.add(user.id);
    let refund=true,estimate=0,tier:Tier='sonnet';
    const release=()=>{inFlight.delete(user.id);reserved.all-=estimate;reserved[tier]-=estimate;if(refund){counter[user.id]=Math.max(0,(counter[user.id]??1)-1)}store.save()};

    try{
      const conversationKey=`${user.id}:${str(body.conversationId,80)}`;
      const lastText=str(last.content,100_000);
      const prompt=(lastText+(files.names.length?`\n[Fichiers joints : ${files.names.join(', ')}]`:'')).trim();
      let answer='',logged=false;
      const logOnce=(status:'success'|'error'|'aborted')=>{if(!logged){logged=true;logContent(user.id,status,prompt,answer||(status==='error'?'(aucune réponse : erreur du service)':''))}};
      const route=classify({text:lastText,attachments:files.route,previousTier:store.data.conversations[conversationKey]?.tier,historyTurns:turns},s);
      requireNormalAccess(mode,user.email,{admin:user.role==='admin',paying:(user.plan??'gratuit')!=='gratuit'});
      if(mode&&route.tier==='haiku'){route.tier='sonnet';route.reasons.push('OpenMind')}
      if(quantx&&quantx!=='ask'&&route.tier==='haiku'){route.tier='sonnet';route.reasons.push('QuantX')}
      const herzig=quantx==='herzig'?await herzigFor({id:user.id,email:user.email,paying:(user.plan??'gratuit')!=='gratuit',admin:user.role==='admin'},body):null;
      const system=herzig?.system??systemPrompt(body,user.role==='admin',quantx);
      const chars=system.length+lastText.length+previous.reduce((n,m)=>n+m.content.length,0);
      const inputTokens=estimateInputTokens(chars,files.route);
      const decision=decide(route.tier,inputTokens,s,budgetState(store.data,reserved));
      if(!decision.ok)throw new HttpError(503,'budget','Le service est momentanément indisponible : le budget prévu est atteint. Préviens l’administrateur.');
      tier=decision.tier;estimate=decision.estimateUsd;
      reserved.all+=estimate;reserved[tier]+=estimate;
      const reasons=[...route.reasons,...decision.notes];

      const filesNote=files.names.length&&!files.blocks.length?`\n\n[Fichiers joints : ${files.names.join(', ')}]`:'';
      const messages:LlmMessage[]=[...previous,{role:'user',content:files.blocks.length?[...files.blocks,{type:'text',text:lastText||'Analyse ce document.'}]:(lastText+filesNote).trim()}];
      const model=MODEL_IDS[tier];
      const stream=deps.client(key).stream({
        model,maxTokens:s.maxTokens[tier],effort:effortFor(tier,body.effort,s),system,messages,
        fallbacks:s.fallbacks&&tier!=='haiku',
        questions:mode==='alma'||mode==='openmind',
        ...(herzig?{tools:herzig.tools}:{}),
        // Cache seulement si le contexte est long (au-delà du minimum de 512 jetons) et réutilisable par la question suivante.
        cache:s.promptCaching&&inputTokens>=2000,
      });
      let aborted=false,streamed=0;
      res.on('close',()=>{if(!res.writableFinished){aborted=true;stream.abort()}});

      try{
        try{
          for await(const text of stream.text){
            if(!res.headersSent){
              refund=false;
              res.statusCode=200;
              res.setHeader('Content-Type','text/plain; charset=utf-8');
              res.setHeader('Cache-Control','no-store');
              const q=quotaFor(user);
              if(q.remaining!==null)res.setHeader('X-Quota-Remaining',String(q.remaining));
            }
            streamed+=text.length;
            if(answer.length<4000)answer+=text.slice(0,4000-answer.length);
            res.write(text);
          }
        }catch(error){logOnce(aborted?'aborted':'error');throw error}
        logOnce('success');
        const final=await stream.final();
        const cost=costUsd(final.model||model,final.usage);
        record(user,tier,final.model||model,final.usage,cost,route.score,reasons,'ok',conversationKey);
        if(!res.headersSent){refund=false;res.statusCode=200;res.setHeader('Content-Type','text/plain; charset=utf-8')}
        if(final.stopReason==='refusal')res.write(`${streamed?'\n\n':''}Je ne peux pas répondre à cette demande.`);
        else if(final.stopReason==='max_tokens')res.write('\n\n_Réponse tronquée : elle dépassait la longueur maximale._');
        res.end();
      }catch(error){
        if(!streamed&&!aborted)throw error;
        // Réponse interrompue : on compte une estimation prudente de ce qui a été consommé.
        const usage={input_tokens:inputTokens,output_tokens:Math.ceil(streamed/3*1.5)};
        record(user,tier,model,usage,costUsd(model,usage),route.score,reasons,aborted?'stopped':'error',conversationKey);
        if(!res.writableEnded)res.end(aborted?'':'\n\n_La réponse a été interrompue._');
      }
    }finally{release()}
  }

  function stats(){
    const d=store.data,s=settings(),eur=(usd:number)=>Math.round(usd*s.eurPerUsd*10000)/10000;
    const today=parisDay(now());
    const dayKeys=Object.keys(d.days).sort().slice(-30);
    const active=(keys:string[])=>new Set(keys.flatMap(k=>Object.keys(d.days[k]?.quota??{}).filter(u=>(d.days[k].quota[u]??0)>0))).size;
    const last7=Object.keys(d.days).sort().slice(-7);
    const emails=new Map(d.users.map(u=>[u.id,u.email]));
    const spent=eur(d.totals.costUsd);
    return {
      currency:'EUR',eurPerUsd:s.eurPerUsd,
      totals:{requests:d.totals.requests,costEur:spent},
      budget:{budgetEur:s.budgetEur,spentEur:spent,remainingEur:Math.max(0,Math.round((s.budgetEur-spent)*10000)/10000),opusBudgetEur:s.opusBudgetEur,opusSpentEur:eur(d.tiers.opus.costUsd),caps:{haiku:s.haikuBudgetEur,sonnet:s.sonnetBudgetEur,opus:s.opusBudgetEur},blocked:spent>=s.budgetEur},
      tiers:Object.fromEntries(TIERS.map(t=>[t,{model:MODEL_IDS[t],...d.tiers[t],costEur:eur(d.tiers[t].costUsd),share:d.totals.requests?d.tiers[t].requests/d.totals.requests:0}])),
      days:dayKeys.map(k=>({day:k,requests:d.days[k].requests,costEur:eur(d.days[k].costUsd),activeUsers:active([k]),tiers:Object.fromEntries(TIERS.map(t=>[t,d.days[k].tiers[t]?.requests??0]))})),
      today:{day:today,requests:store.day(today).requests,costEur:eur(store.day(today).costUsd),activeUsers:active([today])},
      users:{total:d.users.length,students:d.users.filter(u=>u.role==='student').length,activeToday:active([today]),active7d:active(last7)},
      recent:d.log.slice(-25).reverse().map(l=>({...l,costEur:eur(l.costUsd),user:emails.get(l.userId)??'—'})),
      signup:{domains:deps.auth.schoolDomains,adminConfigured:Boolean(deps.auth.admin)},
      apiConfigured:Boolean(deps.apiKey()),
    };
  }

  async function handle(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
    const url=(req.url??'').split('?')[0];
    if(!url.startsWith('/api/'))return false;
    const method=req.method??'GET';
    try{
      if(url==='/api/status'&&method==='GET')
        return send(res,200,{enabled:true,chat:!apiKeyProblem(deps.apiKey().trim()),history:Boolean(db),signup:{domains:deps.auth.schoolDomains}}),true;
      // Double authentification : vérification du code, puis ouverture de la session mise en attente.
      if(url==='/api/auth/2fa'&&method==='POST'&&deps.twoFactor){
        const body=await readBody(req) as Record<string,unknown>;
        const pending=await deps.twoFactor.verify(body.challenge,body.code);
        if(pending.kind==='supabase'){
          addCookies(res,sessionCookies(pending.session,isSecure(req)));
          const ctx=await db!.context(pending.session.userId);
          if(!ctx||ctx.user.status!=='active'){addCookies(res,clearSessionCookies(isSecure(req)));throw new HttpError(403,'suspended',SUSPENDED)}
          return send(res,200,{user:publicOf(ctx.user),quota:ctx.quota}),true;
        }
        if(pending.kind==='admin'){
          const ctx=await db!.ensureAdmin(adminEmail,true);
          const {token,maxAge}=adminSessionToken();
          addCookies(res,[sessionCookie(req,token,maxAge)]);
          return send(res,200,{user:publicUser(adminFromToken(token)!),quota:ctx.quota}),true;
        }
        const user=store.data.users.find(u=>u.id===pending.userId);
        if(!user||user.suspended)throw new HttpError(403,'suspended',SUSPENDED);
        const {token,maxAge}=auth.createSession(user.id);
        return send(res,200,{user:publicUser(user),quota:quotaFor(user)},{'Set-Cookie':sessionCookie(req,token,maxAge)}),true;
      }
      if(url==='/api/auth/2fa/resend'&&method==='POST'&&deps.twoFactor){
        const body=await readBody(req) as Record<string,unknown>;
        return send(res,200,{user:null,twoFactor:await deps.twoFactor.resend(body.challenge)}),true;
      }
      if(await handleQuantX(req,res,url,method))return true;
      if(await handleShares(req,res,url,method))return true;
      if(await handleOpenMind(req,res,url,method))return true;
      if(db&&await handleDb(req,res,url,method))return true;
      if(url==='/api/auth/signup'&&method==='POST'){
        const user=await auth.signUp(await readBody(req) as Record<string,unknown>);
        if(twoFactorFor(user.email))return await askCode(res,user.email,{kind:'file',userId:user.id});
        const {token,maxAge}=auth.createSession(user.id);
        return send(res,201,{user:publicUser(user),quota:quotaFor(user)},{'Set-Cookie':sessionCookie(req,token,maxAge)}),true;
      }
      if(url==='/api/auth/login'&&method==='POST'){
        const user=await auth.signIn(await readBody(req) as Record<string,unknown>);
        if(twoFactorFor(user.email))return await askCode(res,user.email,{kind:'file',userId:user.id});
        const {token,maxAge}=auth.createSession(user.id);
        return send(res,200,{user:publicUser(user),quota:quotaFor(user)},{'Set-Cookie':sessionCookie(req,token,maxAge)}),true;
      }
      if(url==='/api/auth/logout'&&method==='POST'){
        auth.destroySession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
        return send(res,200,{ok:true},{'Set-Cookie':`${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`}),true;
      }
      if(url==='/api/auth/me'&&method==='GET'){
        const user=currentUser(req);
        return send(res,200,user?{user:publicUser(user),quota:quotaFor(user)}:{user:null}),true;
      }
      if(url==='/api/chat'&&method==='POST'){await chat(req,res);return true}
      if(url==='/api/admin/stats'&&method==='GET'){requireAdmin(req);return send(res,200,stats()),true}
      if(url==='/api/admin/settings'&&method==='GET'){requireAdmin(req);return send(res,200,settings()),true}
      if(url==='/api/admin/settings'&&method==='PUT'){
        requireAdmin(req);
        store.data.settings=sanitizeSettings(await readBody(req) as Partial<Settings>,settings());store.save();
        return send(res,200,settings()),true;
      }
      if(url==='/api/admin/models'&&method==='GET'){
        requireAdmin(req);
        const key=deps.apiKey();
        if(!key)return send(res,200,{configured:false,models:[]}),true;
        const client=deps.client(key);
        const models=await Promise.all(TIERS.map(async t=>({tier:t,model:MODEL_IDS[t],available:await client.checkModel(MODEL_IDS[t]).catch(()=>false)})));
        return send(res,200,{configured:true,models}),true;
      }
      throw new HttpError(404,'not_found','Ressource introuvable.');
    }catch(error){
      if(res.headersSent){if(!res.writableEnded)res.end();return true}
      if(error instanceof HttpError)return send(res,error.status,{error:error.message,code:error.code}),true;
      if(error instanceof AuthError)return send(res,error.status,{error:error.message,code:'auth'}),true;
      if(error instanceof DataError)return send(res,error.status,{error:error.message,code:error.code}),true;
      if(error instanceof QuantXError)return send(res,error.status,{error:error.message,code:error.code}),true;
      // Erreur de l’API ou inattendue : jamais de détail technique (ni clé, ni modèle) vers le navigateur.
      console.error('[alexandrie]',error instanceof Error?error.message:error);
      const status=(error as {status?:number}).status;
      if(status===401||status===403){
        console.error('[alexandrie] Clé API refusée par Anthropic (HTTP '+status+') : ANTHROPIC_API_KEY est invalide ou révoquée. Remplace-la puis relance.');
        return send(res,502,{error:INVALID_KEY,code:'api_key'}),true;
      }
      const credit=status===400&&/credit balance/i.test(error instanceof Error?error.message:'');
      const limit=status===400&&/usage limits/i.test(error instanceof Error?error.message:'');
      const message=credit?'Le service de réponses est indisponible : le crédit du compte Anthropic est épuisé. Préviens l’administrateur.'
        :limit?'Le service de réponses est indisponible : la limite de dépense fixée sur le compte Anthropic est atteinte. Préviens l’administrateur.'
        :status===429||status===529?'Le service est très sollicité. Réessaie dans un instant.'
        :'Le service de réponses ne répond pas. Réessaie dans un instant.';
      return send(res,502,{error:message,code:'upstream'}),true;
    }
  }

  /** Pour les modules admin : utilisateur de la requête (ou null), et contrôle du rôle. */
  return {handle,stats,quotaFor,userFrom:currentUser,requireAdmin,store};
}
export {maxTier};
