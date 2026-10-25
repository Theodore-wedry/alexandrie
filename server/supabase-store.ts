import {randomBytes} from 'node:crypto';
import {SERVICE, SupabaseError, type As, type AuthSession, type Supabase} from './supabase.ts';
import {supabaseQuantX} from './quantx-store.ts';
import {supabaseShares} from './shares.ts';
import {cleanProject, cleanReview, cleanThread, fromProjectRow, fromReviewRow, fromThreadRow, projectRow, reviewRow, threadRow, WorkspaceError, type OpenMindQuota, type ProjectRow, type ReviewRow, type ThreadRow} from './openmind-workspace.ts';

/**
 * Données d'Alexandrie dans Supabase : sessions, comptes, quotas, requêtes IA, historique, statistiques admin, RGPD.
 * Règle d'or : tout ce qui concerne un étudiant passe par SON jeton (RLS), tout ce qui est réservé
 * au serveur (quota, journal des requêtes) passe par la clé secrète, et les statistiques admin par le jeton
 * de l'administrateur (chaque fonction SQL revérifie le rôle).
 */
export const ACCESS_COOKIE='alx_at';
export const REFRESH_COOKIE='alx_rt';
const REFRESH_MAX_AGE=30*86_400;

export type Role='student'|'admin';
export type AccountStatus='active'|'suspended'|'disabled';
export type AccountUser={id:string,email:string,name:string,role:Role,status:AccountStatus};
/** limit et remaining à null : illimité (administrateur). */
export type Quota={limit:number|null,used:number,remaining:number|null,resetAt:string,
  /** Compteur du mode guidé (Alex 2) + revues de code du plan Gratuit ; null : l’offre utilise son quota habituel. */
  openmind?:OpenMindQuota};
export type UserContext={user:AccountUser,quota:Quota};
export type Tier='haiku'|'sonnet'|'opus';

/** Réglages tels que stockés dans app_settings (mêmes noms que server/config.ts, plus quelques ajouts). */
export type DbSettings={
  dailyLimit:number,adminUnlimited:boolean,budgetEur:number,eurPerUsd:number,
  haikuEnabled:boolean,sonnetEnabled:boolean,opusEnabled:boolean,defaultTier:Tier,
  opusMaxShare:number,opusBudgetEur:number,haikuBudgetEur:number|null,sonnetBudgetEur:number|null,opusDailyPerUser:number|null,
  opusThreshold:number,extraOpusKeywords:string[],extraHaikuKeywords:string[],
  maxTokens:Record<Tier,number>,effort:Record<Tier,'low'|'medium'|'high'|'xhigh'|'max'>,
  historyMessages:number,historyChars:number,promptCaching:boolean,fallbacks:boolean,maxAttachmentMb:number,
};

export type BudgetState={spentUsd:number,reservedUsd:number,opusSpentUsd:number,opusReservedUsd:number,opusRequests:number,totalRequests:number,byTierUsd:Record<Tier,number>};
export type BeginResult={ok:true,requestId:number,quota:Quota}|{ok:false,code:string,quota:Quota|null};
export type FinishInput={
  status:'success'|'error'|'aborted',model?:string,
  inputTokens?:number,outputTokens?:number,cacheWriteTokens?:number,cacheReadTokens?:number,
  costUsd?:number,durationMs?:number,ttftMs?:number,stopReason?:string|null,errorCode?:string,
  /** Échec avant toute réponse : la requête n'est pas décomptée du quota. */
  refund?:boolean,
};

/** Réponse de admin_snapshot() : tableaux compacts, convertis par server/admin-supabase.ts. */
export type AdminSnapshot={
  settings:DbSettings,
  prefs:{initialBudgetEur:number,activityRetentionDays:number,analyticsRetentionDays:number},
  /** [id, email, nom, rôle, statut, quota individuel, créé (ms), motif, statut changé (ms), changé par, dernière activité (ms)] */
  users:[string,string,string,Role,AccountStatus,number|null,number,string|null,number|null,string|null,number|null][],
  /** Requêtes comptées : [jour, étudiant, modèle, nombre, entrée, sortie, écriture cache, lecture cache, coût USD] */
  requests:[string,string|null,Tier,number,number,number,number,number,number][],
  /** [jour, étudiant, requêtes du quota] */
  usage:[string,string,number][],
  /** [jour, modèle, échecs comptés, échecs avant réponse, somme des durées (ms), nombre de durées] */
  outcomes:[string,Tier|null,number,number,number,number][],
  /** [jour, heure de Paris, requêtes] */
  hourly:[string,number,number][],
  /** [jour, motif (quota | budget | suspended), refus] */
  blocked:[string,string,number][],
  /** 5 000 dernières requêtes comptées : [ms, jour, étudiant, modèle, id du modèle, entrée, sortie, écriture, lecture, coût, score, raisons, statut] */
  log:[number,string,string|null,Tier,string|null,number,number,number,number,number,number,string[],'ok'|'error'|'stopped'][],
  /** [id, ms, jour, type, étudiant, auteur, ressource, avant, après, détail] */
  events:[number,number,string,string,string|null,string|null,string|null,string|null,string|null,string|null][],
  /** [jour, mesure, clé, valeur] */
  analytics:[string,string,string,number][],
  /** Seuils d'alerte budget atteints : { "50": ms | null, … } */
  alerts:Record<string,number|null>,
  since:number,
  analyticsSince:number|null,
};

/** Format de l'historique côté navigateur (src/storage.ts). */
export type StoredAttachment={name:string,type:string};
export type StoredMessage={id:string,role:'user'|'assistant',text:string,effort?:'faible'|'moyen'|'fort',attachments?:StoredAttachment[],feedback?:'up'|'down',stopped?:boolean,error?:string};
export type StoredConversation={id:string,title:string,created:number,updated:number,pinned?:boolean,projectId?:string,messages:StoredMessage[]};

/**
 * adminEmails : ADMIN_EMAIL. L'admin se connecte avec .env.local, jamais via Supabase Auth ;
 * son adresse est refusée à l'inscription (ici et dans la base).
 */
export type SignupRules={adminEmails:string[],schoolDomains:string[],signupCode:string};

/** Message montré à un compte banni (connexion, requêtes, historique). */
export const SUSPENDED='Ton compte a été suspendu. Contacte l’administrateur.';

export class DataError extends Error{status:number;code:string;constructor(status:number,message:string,code=''){super(message);this.status=status;this.code=code}}

const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const asDay=(s:unknown)=>typeof s==='string'&&DAY.test(s)&&!Number.isNaN(Date.parse(s))?s:null;
const enc=encodeURIComponent;

/* ───────── Cookies de session (HttpOnly : le navigateur ne lit jamais les jetons) ───────── */

const cookie=(name:string,value:string,maxAge:number,secure:boolean)=>
  `${name}=${enc(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure?'; Secure':''}`;
export function sessionCookies(s:AuthSession,secure:boolean,now=Date.now()){
  return [
    cookie(ACCESS_COOKIE,s.accessToken,Math.max(60,Math.floor((s.expiresAt-now)/1000)),secure),
    cookie(REFRESH_COOKIE,s.refreshToken,REFRESH_MAX_AGE,secure),
  ];
}
export const clearSessionCookies=(secure:boolean)=>[cookie(ACCESS_COOKIE,'',0,secure),cookie(REFRESH_COOKIE,'',0,secure)];

/* ───────── Messages d'erreur compréhensibles, sans détail technique ───────── */

function authError(e:unknown):never{
  if(!(e instanceof SupabaseError))throw e;
  const c=e.code;
  if(c==='invalid_credentials'||c==='invalid_grant')throw new DataError(401,'Email ou mot de passe incorrect.','auth');
  if(c==='user_banned')throw new DataError(403,SUSPENDED,'suspended');
  if(c==='email_not_confirmed')throw new DataError(403,'Confirme d’abord ton adresse email : clique sur le lien reçu.','email_not_confirmed');
  if(c==='email_address_invalid'||c==='validation_failed')throw new DataError(400,'Adresse email invalide.','auth');
  if(c==='user_already_exists'||c==='email_exists')throw new DataError(409,'Un compte existe déjà avec cette adresse. Connecte-toi.','auth');
  if(c==='weak_password')throw new DataError(400,'Mot de passe trop faible : choisis-en un plus long ou plus varié.','auth');
  if(c==='over_email_send_rate_limit'||c==='over_request_rate_limit'||e.status===429)throw new DataError(429,'Trop de tentatives. Réessaie dans quelques minutes.','rate_limited');
  if(c==='signup_disabled')throw new DataError(403,'Les inscriptions sont fermées pour le moment.','auth');
  if(/ne peut pas être utilisée/.test(e.message))throw new DataError(403,'Cette adresse ne peut pas être utilisée pour un compte utilisateur.','auth');
  if(/Database error (saving|creating) new user|réservée aux adresses/i.test(e.message))throw new DataError(403,'Inscription réservée aux adresses autorisées.','auth');
  if(e.code==='unreachable')throw new DataError(503,e.message,'unavailable');
  // Détail technique dans le terminal du serveur seulement (jamais de clé ni de mot de passe).
  console.error('[alexandrie:auth]',e.status,e.code,e.message);
  throw new DataError(502,'Le service de comptes ne répond pas. Réessaie dans un instant.','upstream');
}
function dbError(e:unknown):never{
  if(!(e instanceof SupabaseError))throw e;
  if(e.code==='42501')throw new DataError(403,'Accès refusé.','forbidden');
  if(e.code==='22023'||e.code==='23514'||e.code==='22P02')throw new DataError(400,/^[A-ZÀ-Ý]/.test(e.message)&&e.message.length<200?e.message:'Valeur invalide.','invalid');
  if(e.code==='P0002')throw new DataError(404,'Introuvable.','not_found');
  if(e.code==='unreachable')throw new DataError(503,e.message,'unavailable');
  console.error('[alexandrie:supabase]',e.status,e.code,e.message);
  throw new DataError(502,'La base de données ne répond pas. Réessaie dans un instant.','upstream');
}

/** 8 tentatives de connexion par email et par quart d'heure (en plus des limites de Supabase Auth). */
const attempts=new Map<string,{count:number,until:number}>();
function throttle(key:string,max=8,windowMs=15*60_000){
  const now=Date.now(),a=attempts.get(key);
  if(a&&a.until>now&&a.count>=max)throw new DataError(429,'Trop de tentatives. Réessaie dans quelques minutes.','rate_limited');
  attempts.set(key,a&&a.until>now?{count:a.count+1,until:a.until}:{count:1,until:now+windowMs});
  if(attempts.size>10_000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
}

type MessageRow={id:string,role:'user'|'assistant',content:string,attachments:StoredAttachment[],effort:StoredMessage['effort']|null,status:'done'|'stopped'|'error',error:string|null,feedback:'up'|'down'|null,seq:number};
type ConversationRow={id:string,title:string,pinned:boolean,project_id:string|null,created_at:string,updated_at:string,messages:MessageRow[]};

export function toStoredConversation(r:ConversationRow):StoredConversation{
  return {
    id:r.id,title:r.title,created:Date.parse(r.created_at),updated:Date.parse(r.updated_at),
    ...(r.pinned?{pinned:true}:{}),...(r.project_id?{projectId:r.project_id}:{}),
    messages:[...(r.messages??[])].sort((a,b)=>a.seq-b.seq).map(m=>({
      id:m.id,role:m.role,text:m.content,
      ...(m.effort?{effort:m.effort}:{}),
      ...(m.attachments?.length?{attachments:m.attachments}:{}),
      ...(m.feedback?{feedback:m.feedback}:{}),
      ...(m.status==='stopped'?{stopped:true}:{}),
      ...(m.error?{error:m.error}:{}),
    })),
  };
}

/** Ne garde que ce qui doit être stocké : jamais d'aperçu d'image ni de contenu de fichier. */
export function sanitizeConversation(input:unknown):StoredConversation{
  const c=(input??{}) as Partial<StoredConversation>;
  if(typeof c.id!=='string'||!UUID.test(c.id))throw new DataError(400,'Conversation invalide.','invalid');
  if(!Array.isArray(c.messages)||c.messages.length>1000)throw new DataError(400,'Conversation invalide.','invalid');
  const messages=c.messages.map(m=>{
    if(!m||typeof m.id!=='string'||!UUID.test(m.id)||(m.role!=='user'&&m.role!=='assistant'))throw new DataError(400,'Message invalide.','invalid');
    return {
      id:m.id,role:m.role,text:typeof m.text==='string'?m.text.slice(0,200_000):'',
      effort:m.effort==='faible'||m.effort==='moyen'||m.effort==='fort'?m.effort:undefined,
      attachments:Array.isArray(m.attachments)?m.attachments.slice(0,10).map(a=>({name:String(a?.name??'fichier').slice(0,200),type:String(a?.type??'').slice(0,100)})):[],
      feedback:m.feedback==='up'||m.feedback==='down'?m.feedback:undefined,
      stopped:m.stopped===true||undefined,
      error:typeof m.error==='string'&&m.error?m.error.slice(0,500):undefined,
    };
  });
  return {
    id:c.id,title:typeof c.title==='string'?c.title.slice(0,200):'',
    created:typeof c.created==='number'&&Number.isFinite(c.created)?c.created:Date.now(),
    updated:typeof c.updated==='number'&&Number.isFinite(c.updated)?c.updated:Date.now(),
    pinned:c.pinned===true,projectId:typeof c.projectId==='string'?c.projectId.slice(0,100):undefined,
    messages,
  };
}

export function createDataStore(sb:Supabase,rules:SignupRules){
  /* ───────── Configuration des inscriptions, poussée dans la base au démarrage ───────── */
  let synced:Promise<void>|null=null;
  const ready=()=>synced??=sb.rpc('sync_auth_config',{p_admin_emails:rules.adminEmails,p_signup_domains:rules.schoolDomains},SERVICE)
    .then(()=>undefined,e=>{synced=null;dbError(e)});

  /* ───────── Session ───────── */

  /**
   * Retrouve l'étudiant à partir des cookies. Le jeton d'accès (1 h) est vérifié localement ;
   * s'il expire dans moins d'une minute, il est renouvelé avec le jeton de rafraîchissement (`renewed` : cookies à reposer).
   */
  async function resolveSession(cookies:Record<string,string|undefined>):Promise<{userId:string,token:string,renewed:AuthSession|null}|null>{
    const at=cookies[ACCESS_COOKIE],rt=cookies[REFRESH_COOKIE];
    const v=await sb.auth.verifyAccessToken(at);
    if(v&&v.expiresAt-Date.now()>60_000)return {userId:v.userId,token:at!,renewed:null};
    if(!rt||rt.length>512)return v?{userId:v.userId,token:at!,renewed:null}:null;
    try{
      const s=await sb.auth.refresh(rt);
      return {userId:s.userId,token:s.accessToken,renewed:s};
    }catch{return v?{userId:v.userId,token:at!,renewed:null}:null}
  }

  async function context(userId:string):Promise<UserContext|null>{
    return sb.rpc<UserContext|null>('user_context',{p_user:userId},SERVICE).catch(dbError);
  }

  /**
   * Inscription : le serveur crée le compte déjà confirmé (clé secrète), puis ouvre la session.
   * Pas d'email de confirmation : l'envoi d'emails intégré à Supabase est limité à quelques messages par heure,
   * ce qui bloquait toutes les inscriptions. `ip` sert au frein anti-abus (comptes créés en série).
   */
  async function signUp(input:{email?:unknown,password?:unknown,name?:unknown,code?:unknown},ip=''){
    await ready();
    const email=String(input.email??'').trim().toLowerCase();
    const password=String(input.password??'');
    const name=String(input.name??'').trim().slice(0,60);
    if(!EMAIL.test(email)||email.length>120)throw new DataError(400,'Adresse email invalide.','auth');
    if(password.length<8||password.length>200)throw new DataError(400,'Le mot de passe doit contenir au moins 8 caractères.','auth');
    if(rules.adminEmails.includes(email))throw new DataError(403,'Cette adresse ne peut pas être utilisée pour un compte utilisateur.','auth');
    if(rules.schoolDomains.length&&!rules.schoolDomains.includes(email.split('@')[1]))
      throw new DataError(403,`Inscription réservée aux adresses autorisées (${rules.schoolDomains.map(d=>'@'+d).join(', ')}).`,'auth');
    if(rules.signupCode&&String(input.code??'').trim()!==rules.signupCode)throw new DataError(403,'Code d’inscription incorrect.','auth');
    throttle('signup:'+email);
    if(ip)throttle('signup-ip:'+ip,10,60*60_000);
    await sb.auth.createUser(email,password,{},name?{display_name:name}:{}).catch(authError);
    const session=await sb.auth.signIn(email,password).catch(authError);
    return {session,context:await sb.rpc<UserContext>('after_sign_in',{p_user:session.userId},SERVICE).catch(dbError),needsConfirmation:false};
  }

  async function signIn(input:{email?:unknown,password?:unknown}){
    await ready();
    const email=String(input.email??'').trim().toLowerCase();
    // L'admin ne passe jamais par Supabase Auth (son compte interne a un mot de passe aléatoire).
    if(!EMAIL.test(email)||rules.adminEmails.includes(email))throw new DataError(401,'Email ou mot de passe incorrect.','auth');
    try{throttle('login:'+email)}
    catch(e){await sb.rpc('log_event',{p_type:'login_rate_limited'},SERVICE).catch(()=>null);throw e}
    let session:AuthSession;
    try{session=await sb.auth.signIn(email,String(input.password??''))}
    catch(e){
      // Journal sans email ni IP : seulement le fait qu'une tentative a échoué.
      if(e instanceof SupabaseError&&(e.code==='invalid_credentials'||e.code==='invalid_grant'))
        await sb.rpc('log_event',{p_type:'login_failed'},SERVICE).catch(()=>null);
      // Limite de Supabase Auth atteinte : même événement que le frein du serveur.
      else if(e instanceof SupabaseError&&(e.status===429||/rate_limit/.test(e.code)))
        await sb.rpc('log_event',{p_type:'login_rate_limited'},SERVICE).catch(()=>null);
      authError(e);
    }
    attempts.delete('login:'+email);
    const ctx=await sb.rpc<UserContext>('after_sign_in',{p_user:session.userId},SERVICE).catch(dbError);
    if(ctx.user.status!=='active'){
      await sb.auth.signOut(session.accessToken);
      throw ctx.user.status==='suspended'
        ?new DataError(403,SUSPENDED,'suspended')
        :new DataError(403,'Ce compte est désactivé. Contacte l’administrateur.','account_disabled');
    }
    return {session,context:ctx};
  }

  /**
   * Compte interne de l'admin (créé une fois, mot de passe aléatoire jamais utilisé) : ses requêtes IA
   * sont comptées comme les autres et il apparaît dans les statistiques. Le rôle suit ADMIN_EMAIL.
   */
  let adminAccount:{email:string,id:string}|null=null;
  async function ensureAdmin(email:string,signIn=false):Promise<UserContext>{
    await ready();
    email=email.trim().toLowerCase();
    if(!signIn&&adminAccount?.email===email){
      const ctx=await context(adminAccount.id);
      if(ctx?.user.role==='admin')return ctx;
    }
    if(adminAccount?.email!==email){
      const rows=await sb.rest.select<{id:string}>('profiles',`select=id&email=eq.${enc(email)}`,SERVICE).catch(dbError);
      const id=rows[0]?.id??await sb.auth.createUser(email,randomBytes(32).toString('base64url'),{alexandrie_admin:true}).catch(authError);
      adminAccount={email,id};
    }
    const ctx=await sb.rpc<UserContext>('after_sign_in',{p_user:adminAccount.id},SERVICE).catch(dbError);
    if(ctx.user.role!=='admin')throw new DataError(403,'Accès réservé à l’administrateur.','forbidden');
    return ctx;
  }

  /* ───────── Quotas et requêtes IA (clé serveur) ───────── */

  let settingsCache:{at:number,value:DbSettings}|null=null;
  async function settings(maxAgeMs=5_000):Promise<DbSettings>{
    if(settingsCache&&Date.now()-settingsCache.at<maxAgeMs)return settingsCache.value;
    const value=await sb.rpc<DbSettings>('get_settings',{},SERVICE).catch(dbError);
    settingsCache={at:Date.now(),value};
    return value;
  }

  const conversationUuid=(id:unknown)=>typeof id==='string'&&UUID.test(id)?id:null;
  const ai={
    budgetState:()=>sb.rpc<BudgetState>('ai_budget_state',{},SERVICE).catch(dbError),
    /** Budget + niveau de la réponse précédente de la conversation + requête déjà en cours, en un appel. */
    routeContext:(userId:string,conversationId?:unknown)=>
      sb.rpc<BudgetState&{previousTier:Tier|null,busy:boolean}>('ai_route_context',{p_user:userId,p_conversation:conversationUuid(conversationId)},SERVICE).catch(dbError),
    /** Vérifie et réserve atomiquement : compte actif, une seule requête en cours, modèle autorisé, quota du jour, limite Opus, budgets. */
    begin:(userId:string,tier:Tier,estimateUsd:number,route?:{score?:number,reasons?:string[],conversationId?:unknown,kind?:'chat'|'alma'|'review'})=>
      sb.rpc<BeginResult>('ai_begin',{
        p_user:userId,p_tier:tier,p_estimate_usd:Math.max(0,estimateUsd),p_kind:route?.kind??'chat',
        p_route_score:route?.score??null,p_route_reasons:route?.reasons?.slice(0,20)??null,p_conversation:conversationUuid(route?.conversationId),
      },SERVICE).catch(dbError),
    finish:(requestId:number,f:FinishInput)=>sb.rpc<Quota|null>('ai_finish',{
      p_request:requestId,p_status:f.status,p_model:f.model??null,
      p_input_tokens:Math.round(f.inputTokens??0),p_output_tokens:Math.round(f.outputTokens??0),
      p_cache_write_tokens:Math.round(f.cacheWriteTokens??0),p_cache_read_tokens:Math.round(f.cacheReadTokens??0),
      p_cost_usd:f.costUsd??0,p_duration_ms:f.durationMs==null?null:Math.round(f.durationMs),p_ttft_ms:f.ttftMs==null?null:Math.round(f.ttftMs),
      p_stop_reason:f.stopReason??null,p_error_code:f.errorCode??null,p_refund:f.refund??false,
    },SERVICE).catch(dbError),
  };

  /* ───────── Historique (jeton de l'étudiant : RLS) ───────── */

  const MESSAGE_FIELDS='id,role,content,attachments,effort,status,error,feedback,seq';
  const conversations={
    async list(token:string,limit=300){
      const rows=await sb.rest.select<ConversationRow>('conversations',
        `select=id,title,pinned,project_id,created_at,updated_at,messages(${MESSAGE_FIELDS})&order=updated_at.desc&limit=${Math.min(1000,Math.max(1,limit))}`,{token}).catch(dbError);
      return rows.map(toStoredConversation);
    },
    async get(token:string,id:string){
      if(!UUID.test(id))return null;
      const rows=await sb.rest.select<ConversationRow>('conversations',
        `select=id,title,pinned,project_id,created_at,updated_at,messages(${MESSAGE_FIELDS})&id=eq.${enc(id)}`,{token}).catch(dbError);
      return rows[0]?toStoredConversation(rows[0]):null;
    },
    /** Remplace la conversation entière (titre, épingle, messages) en une transaction. */
    async save(token:string,input:unknown){
      const c=sanitizeConversation(input);
      await sb.rpc('save_conversation',{p:{...c,createdAt:c.created}},{token}).catch(dbError);
      return {id:c.id};
    },
    async remove(token:string,id:string){
      if(!UUID.test(id))throw new DataError(400,'Conversation invalide.','invalid');
      const rows=await sb.rest.delete<{id:string}>('conversations',`id=eq.${enc(id)}&select=id`,{token}).catch(dbError);
      return {deleted:rows.length};
    },
    async removeAll(token:string){
      return {deleted:await sb.rpc<number>('delete_my_conversations',{},{token}).catch(dbError)};
    },
  };

  /* ───────── Espace OpenMind : projets, conversations, revues (jeton de l'étudiant : RLS) ───────── */

  const wsError=(e:unknown):never=>{if(e instanceof WorkspaceError)throw new DataError(400,e.message,'invalid');return dbError(e)};
  const openmind={
    async list(token:string){
      const [projects,threads,reviews]=await Promise.all([
        sb.rest.select<ProjectRow>('openmind_projects','select=id,name,created_at,updated_at&order=updated_at.desc&limit=200',{token}),
        sb.rest.select<ThreadRow>('openmind_threads','select=id,project_id,title,mode,messages,created_at,updated_at&order=updated_at.desc&limit=1000',{token}),
        sb.rest.select<ReviewRow>('code_reviews','select=id,project_id,title,language,original,corrected,corrections,summary,created_at&order=created_at.desc&limit=1000',{token}),
      ]).catch(dbError);
      return {projects:projects.map(fromProjectRow),threads:threads.map(fromThreadRow),reviews:reviews.map(fromReviewRow)};
    },
    async save(token:string,kind:'projects'|'threads'|'reviews',id:string,input:unknown){
      try{
        const [table,row]=kind==='projects'?['openmind_projects',projectRow(cleanProject(input,id))]
          :kind==='threads'?['openmind_threads',threadRow(cleanThread(input,id))]
          :['code_reviews',reviewRow(cleanReview(input,id))];
        await sb.rest.insert(table,row,{token},{upsert:true,returning:false});
        return {id};
      }catch(e){return wsError(e)}
    },
    async remove(token:string,kind:'projects'|'threads'|'reviews',id:string){
      if(!UUID.test(id))throw new DataError(400,'Identifiant invalide.','invalid');
      const table=kind==='projects'?'openmind_projects':kind==='threads'?'openmind_threads':'code_reviews';
      const rows=await sb.rest.delete<{id:string}>(table,`id=eq.${enc(id)}&select=id`,{token}).catch(dbError);
      return {deleted:rows.length};
    },
  };

  /* ───────── Espace administrateur (jeton de l'administrateur) ───────── */

  /** Jeton d'un admin Supabase, ou null : clé serveur, après la vérification de l'admin par le serveur (ADMIN_EMAIL). */
  const asFor=(token:string|null):As=>token?{token}:SERVICE;
  type Range={from?:unknown,to?:unknown};
  const range=(r:Range={})=>({p_from:asDay(r.from),p_to:asDay(r.to)});
  const admin={
    overview:(token:string|null,r?:Range)=>sb.rpc('admin_overview',range(r),asFor(token)).catch(dbError),
    listUsers:(token:string|null,f:{q?:unknown,status?:unknown,sort?:unknown}={})=>sb.rpc('admin_users',{
      p_q:typeof f.q==='string'?f.q.slice(0,100):null,p_status:typeof f.status==='string'?f.status:null,p_sort:typeof f.sort==='string'?f.sort:null,
    },asFor(token)).catch(dbError),
    async getUser(token:string|null,id:string){
      if(!UUID.test(id))return null;
      return sb.rpc('admin_user',{p_id:id},asFor(token)).catch(dbError);
    },
    async updateUser(token:string|null,id:string,patch:unknown,actorId?:string){
      if(!UUID.test(id))throw new DataError(404,'Compte introuvable.','not_found');
      const p=(patch??{}) as Record<string,unknown>;
      const clean:Record<string,unknown>={};
      if('status' in p)clean.status=p.status;
      if('dailyLimit' in p)clean.dailyLimit=p.dailyLimit;
      if(typeof p.reason==='string')clean.reason=p.reason.slice(0,200);
      const row=await sb.rpc('admin_update_user',{p_id:id,p_patch:clean,p_actor:actorId??null},asFor(token)).catch(dbError);
      // Banni (suspendu ou désactivé) : Supabase Auth refuse aussi la connexion et le renouvellement de session.
      if('status' in clean)await sb.auth.setBanned(id,clean.status!=='active')
        .catch(e=>console.error('[alexandrie:supabase] bannissement Auth',e instanceof Error?e.message:e));
      return row;
    },
    aiUsage:(token:string|null,r?:Range)=>sb.rpc('admin_ai_usage',range(r),asFor(token)).catch(dbError),
    budget:(token:string|null,r?:Range)=>sb.rpc('admin_budget',range(r),asFor(token)).catch(dbError),
    limits:(token:string|null)=>sb.rpc('admin_limits',{},asFor(token)).catch(dbError),
    activity:(token:string|null,f:{type?:unknown,from?:unknown,to?:unknown,page?:unknown}={})=>sb.rpc('admin_activity',{
      p_type:typeof f.type==='string'&&f.type?f.type:null,p_from:asDay(f.from),p_to:asDay(f.to),
      p_page:Math.max(1,Math.min(10_000,Number(f.page)||1)),
    },asFor(token)).catch(dbError),
    settings:(token:string|null)=>sb.rpc<DbSettings>('get_settings',{},asFor(token)).catch(dbError),
    /** Toutes les données de l'espace Analyse en un appel (voir server/admin-supabase.ts). */
    snapshot:(token:string|null)=>sb.rpc<AdminSnapshot>('admin_snapshot',{},asFor(token)).catch(dbError),
    savePreferences:(token:string|null,patch:Record<string,unknown>,actorId?:string)=>
      sb.rpc<{initialBudgetEur:number,activityRetentionDays:number,analyticsRetentionDays:number}>('admin_update_preferences',{p:patch,p_actor:actorId??null},asFor(token)).catch(dbError),
    async saveSettings(token:string|null,patch:unknown,actorId?:string){
      if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new DataError(400,'Réglages invalides.','invalid');
      const value=await sb.rpc<DbSettings>('admin_update_settings',{p:patch,p_actor:actorId??null},asFor(token)).catch(dbError);
      settingsCache={at:Date.now(),value};
      return value;
    },
  };

  /* ───────── Historique des demandes (clé serveur ; le serveur vérifie l'administrateur avant toute lecture) ───────── */

  type RequestLogPage={total:number,retentionDays:number,items:{id:number,userId:string,email:string,name:string,at:number,status:'success'|'error'|'aborted',prompt:string,response:string}[]};
  const requestLog={
    /** Enregistre la demande et le début de la réponse. N'interrompt jamais une réponse : une erreur est seulement journalisée. */
    write:(requestId:number,userId:string,status:'success'|'error'|'aborted',prompt:string,response:string)=>
      sb.rpc('log_request_content',{p_request:requestId,p_user:userId,p_status:status,p_prompt:prompt.slice(0,20_000),p_response:response.slice(0,4000)},SERVICE)
        .then(()=>undefined,e=>console.error('[alexandrie:supabase] historique des demandes',e instanceof Error?e.message:e)),
    list:(f:{userId?:string|null,q?:string|null,page?:number,pageSize?:number}={})=>{
      const size=Math.min(100,Math.max(1,f.pageSize??25)),page=Math.max(1,Math.min(10_000,f.page??1));
      if(f.userId&&!UUID.test(f.userId))throw new DataError(404,'Utilisateur introuvable.','not_found');
      return sb.rpc<RequestLogPage>('admin_request_logs',{p_user:f.userId??null,p_query:f.q?f.q.slice(0,200):null,p_limit:size,p_offset:(page-1)*size},SERVICE).catch(dbError);
    },
    retention:(days:number|null,actorId?:string)=>sb.rpc<number>('admin_request_log_retention',{p_days:days,p_actor:actorId??null},SERVICE).catch(dbError),
  };

  /* ───────── Journal et mesure d'audience (clé serveur) ───────── */

  const journal={
    log:(type:string,o:{userId?:string|null,actorId?:string|null,detail?:string|null,resource?:string|null,before?:string|null,after?:string|null}={})=>
      sb.rpc('log_event',{p_type:type,p_user:o.userId??null,p_actor:o.actorId??null,p_detail:o.detail??null,p_resource:o.resource??null,p_before:o.before??null,p_after:o.after??null},SERVICE)
        .then(()=>undefined,e=>console.error('[alexandrie:supabase] journal',e instanceof Error?e.message:e)),
    /** Compteurs du jour : [{metric,key,value}], agrégés en base (aucune donnée personnelle). */
    bumpAnalytics:async(rows:{metric:string,key:string,value:number}[])=>{
      for(let i=0;i<rows.length;i+=200)await sb.rpc('analytics_bump',{p_rows:rows.slice(i,i+200)},SERVICE).catch(dbError);
    },
  };

  /* ───────── RGPD ───────── */

  const privacy={
    /** Droit d'accès et à la portabilité : tout ce que la base contient sur l'étudiant, en JSON. */
    exportData:(token:string)=>sb.rpc('export_my_data',{},{token}).catch(dbError),
    /** Droit à l'effacement : supprime le compte et, en cascade, profil, conversations, messages et compteurs. */
    async deleteAccount(userId:string){
      await sb.rpc('log_event',{p_type:'account_deleted'},SERVICE).catch(()=>null);
      await sb.auth.deleteUser(userId).catch(authError);
    },
    /** Purge des données anciennes (à lancer périodiquement). */
    purge:(days?:{events?:number,requests?:number,usage?:number})=>sb.rpc('purge_old_data',{
      p_events_days:days?.events??395,p_requests_days:days?.requests??395,p_usage_days:days?.usage??90,
    },SERVICE).catch(dbError),
  };

  return {
    ready,resolveSession,context,signUp,signIn,ensureAdmin,
    signOut:(token:string)=>sb.auth.signOut(token),
    recover:(email:string,redirectTo?:string)=>sb.auth.recover(String(email).trim().toLowerCase(),redirectTo).catch(()=>null),
    settings,ai,conversations,openmind,admin,journal,privacy,requestLog,
    /** QuantX : tables quantx_*, écrites par la clé secrète après le contrôle d’accès du serveur. */
    quantx:supabaseQuantX(sb),
    /** Actions Alexandrie : tables share_*, clé secrète seulement (RLS sans politique). */
    shares:supabaseShares(sb),
  };
}
export type DataStore=ReturnType<typeof createDataStore>;
