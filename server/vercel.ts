import type {IncomingMessage, ServerResponse} from 'node:http';
import {randomBytes} from 'node:crypto';
import {apiKeyProblem, createApi, type PendingLogin} from './api.ts';
import {createAdmin, createJournal} from './admin.ts';
import {listEnv} from './auth.ts';
import {createStore} from './store.ts';
import {sdkClient} from './llm.ts';
import {pricingFrom} from './openmind-pricing.ts';
import {quantxAccountsFrom, quantxBoostFrom} from './quantx-access.ts';
import {refreshLive} from '../src/lib/quantx/live.ts';
import {createSupabase, supabaseConfigFrom} from './supabase.ts';
import {createDataStore} from './supabase-store.ts';
import {createSupabaseAdmin} from './admin-supabase.ts';
import {createRecruitment, fileRecruitRepo, supabaseRecruitRepo} from './recruitment.ts';
import {createTradingTest, fileTradingRepo, supabaseTradingRepo} from './trading-test.ts';
import {BANNED_MESSAGE, PROTECTED_MESSAGE, clientIp, createIpBanAdmin, deviceId, supabaseIpBan} from './ip-ban.ts';
import {createTwoFactor, memoryChallengeStore, needsTwoFactor, resendMailer, supabaseChallengeStore} from './two-factor.ts';

/**
 * Fonction Vercel : la même API que le serveur Vite, servie sous /api/*.
 * Réglages et secrets lus dans les variables d’environnement du projet Vercel.
 * Données : Supabase dès que SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY et SUPABASE_SECRET_KEY sont définies
 * (indispensable en production : le disque d’une fonction, /tmp, n’est pas durable et n’est pas partagé entre instances).
 */
const env=(key:string)=>(process.env[key]??'').trim();
const dir=env('ALEXANDRIE_DATA_DIR')||'/tmp/alexandrie';
const store=createStore(`${dir}/alexandrie.json`);
const adminEmail=env('ADMIN_EMAIL').toLowerCase();
const supabase=supabaseConfigFrom(env);
const sb=supabase?createSupabase(supabase):null;
const db=sb?createDataStore(sb,{adminEmails:adminEmail?[adminEmail]:[],schoolDomains:listEnv(env('SCHOOL_EMAIL_DOMAINS')),signupCode:''}):null;
// Double authentification : code personnel pour theowedry et wedrytheo uniquement, aucun code par email.
// Emails (Resend) : codes de connexion et confirmation des réservations d’actions.
const mailer=()=>env('RESEND_API_KEY')?resendMailer(env('RESEND_API_KEY'),env('MAIL_FROM')||'Alexandrie <onboarding@resend.dev>'):null;
const twoFactor=createTwoFactor<PendingLogin>({
  store:sb?supabaseChallengeStore(sb):memoryChallengeStore(),
  mailer,
  personalCodeHash:()=>env('PERSONAL_CODE_HASH')||null,
  secret:env('SUPABASE_SECRET_KEY')||env('ADMIN_PASSWORD_HASH')||randomBytes(32).toString('hex'),
});
// Appareil + IP bannis après 3 mots de passe différents refusés (table ip_bans, débloquer en supprimant la ligne).
const ipBan=sb?supabaseIpBan(sb,env('SUPABASE_SECRET_KEY')||env('ADMIN_PASSWORD_HASH')):null;
const api=createApi({
  store,db,twoFactor:{required:email=>needsTwoFactor(email),...twoFactor},
  auth:{schoolDomains:listEnv(env('SCHOOL_EMAIL_DOMAINS')),admin:env('ADMIN_EMAIL')&&env('ADMIN_PASSWORD_HASH')?{email:env('ADMIN_EMAIL'),passwordHash:env('ADMIN_PASSWORD_HASH')}:null},
  apiKey:()=>env('ANTHROPIC_API_KEY'),
  client:sdkClient,
  // Tarifs OpenMind : comptes concernés et prix lus dans les variables d’environnement (OPENMIND_*).
  openmind:()=>pricingFrom(env),
  // QuantX : comptes autorisés en plus de l’admin (QUANTX_ACCOUNTS, défaut wedrytheo).
  quantx:()=>quantxAccountsFrom(env),
  // Données fictives des positions d’Herzig (QUANTX_BOOST, coupé par défaut).
  quantxBoost:()=>quantxBoostFrom(env),
      marketFeed:()=>refreshLive(),
  // Logos des actifs sans fichier fourni : clé du fournisseur (LOGO_DEV_KEY), lue par le serveur seulement.
  logoKey:()=>env('LOGO_DEV_KEY'),
  // Vraies actualités de l’onglet News (Marketaux), lues par le serveur seulement.
  newsKey:()=>env('MARKETAUX_API_KEY'),
  // Actions Alexandrie : email de confirmation d’une réservation (aucun si Resend n’est pas configuré).
  mailer,
});
const keyProblem=apiKeyProblem(env('ANTHROPIC_API_KEY'));
if(keyProblem)console.warn(`[alexandrie] Clé API : ${keyProblem}`);
const journal=createJournal(`${dir}/admin-journal.json`);
const admin=db
  ?createSupabaseAdmin({db,adminEmail,userFrom:api.userFrom,requireAdmin:api.requireAdmin})
  :createAdmin({store,journal,userFrom:api.userFrom,requireAdmin:api.requireAdmin,quotaFor:api.quotaFor});
// Espace Analyse → Sécurité : IP qui ont raté des connexions, blocage et déblocage manuels.
const ipBanAdmin=createIpBanAdmin({sb,ipBan,requireAdmin:api.requireAdmin,log:detail=>void db?.journal.log('settings_changed',{actorId:null,resource:'Blocage IP',detail})});
const recruitment=createRecruitment({
  repo:sb?supabaseRecruitRepo(sb):fileRecruitRepo(`${dir}/recruitment.json`),
  apiKey:()=>env('ANTHROPIC_API_KEY'),client:sdkClient,requireAdmin:api.requireAdmin,
});
// Pupitre trading (/rejoindre/trading) : moteur déterministe séparé, sans appel au modèle.
const tradingTest=createTradingTest({
  repo:sb?supabaseTradingRepo(sb):fileTradingRepo(`${dir}/trading-test.json`),
  requireAdmin:api.requireAdmin,mailer,
});

export default async function handler(req:IncomingMessage,res:ServerResponse){
  // La réécriture de vercel.json passe le chemin d’origine dans ?path= : on reconstruit /api/…
  const url=new URL(req.url??'/',`http://${req.headers.host??'localhost'}`);
  const path=url.searchParams.get('path');
  if(path!==null){
    url.searchParams.delete('path');
    req.url=`/api/${path}${url.search}`;
  }
  const ip=clientIp(req),device=deviceId(req,res);
  // Une session admin déjà ouverte (signée) passe toujours : l'admin peut débloquer sa propre IP.
  if(ipBan&&api.userFrom(req)?.role!=='admin'&&await ipBan.isBanned(ip,device)){
    res.statusCode=403;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
    return res.end(JSON.stringify({error:BANNED_MESSAGE,code:'banned'}));
  }
  // Connexion : on garde le corps (relu par l'API) pour compter les mots de passe refusés.
  let login:{email:string,password:string}|null=null;
  if(ipBan&&req.method==='POST'&&(req.url??'').split('?')[0]==='/api/auth/login'){
    const chunks:Buffer[]=[];let size=0;
    for await(const c of req){size+=(c as Buffer).length;if(size>64_000)break;chunks.push(c as Buffer)}
    const raw=Buffer.concat(chunks);
    try{const b=JSON.parse(raw.toString('utf8')||'{}');login={email:String(b.email??'').trim().toLowerCase(),password:String(b.password??'')}}catch{/* l'API répondra 400 */}
    (req as unknown as {[Symbol.asyncIterator]:()=>AsyncGenerator<Buffer>})[Symbol.asyncIterator]=async function*(){yield raw};
  }
  // Adresse revenue : aucun essai de mot de passe sur les comptes de l'admin, refusé sans compter d'échec (donc sans re-blocage).
  if(login&&ipBan&&await ipBan.isRestricted(ip,device,login.email)){
    res.statusCode=403;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
    return res.end(JSON.stringify({error:PROTECTED_MESSAGE,code:'restricted'}));
  }
  // Réponse de connexion retenue : l'échec est enregistré avant l'envoi (la fonction peut être gelée après).
  let held:unknown[]|null=null;const end=res.end.bind(res);
  if(login)res.end=((...args:unknown[])=>{held=args;return res}) as typeof res.end;
  try{
    if(!await ipBanAdmin.handle(req,res,{ip,device})&&!await tradingTest.handle(req,res)&&!await recruitment.handle(req,res)&&!await admin.handle(req,res)&&!await api.handle(req,res)){
      res.statusCode=404;res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({error:'Ressource introuvable.',code:'not_found'}));
    }
    if(login&&ipBan&&res.statusCode===401&&login.email&&login.password){
      const banned=await ipBan.recordFailure(ip,device,login.email,login.password).catch(e=>{console.error('[alexandrie] ip-ban',e instanceof Error?e.message:e);return false});
      if(banned){res.statusCode=403;held=[JSON.stringify({error:BANNED_MESSAGE,code:'banned'})]}
    }
  }finally{
    if(login){res.end=end;if(held)(end as (...a:unknown[])=>void)(...held);else if(!res.writableEnded)end()}
    // Une fonction peut être gelée dès la réponse envoyée : on écrit tout de suite.
    store.flush();journal.flush();
  }
}
