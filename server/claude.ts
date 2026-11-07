import {resolve} from 'node:path';
import type {Plugin} from 'vite';
import {loadEnv} from 'vite';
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
import {clientIp, createIpBanAdmin, deviceId} from './ip-ban.ts';
import {createTwoFactor, memoryChallengeStore, needsTwoFactor, resendMailer, supabaseChallengeStore} from './two-factor.ts';

/**
 * Branche l’API Alexandrie sur le serveur Vite (dev et preview).
 * Secrets et réglages lus dans `.env.local` côté serveur uniquement : rien n’est exposé au navigateur
 * (Vite n’envoie au client que les variables préfixées VITE_).
 */
export function claudeApi():Plugin{
  // Un seul processus doit posséder les données (comptes, quotas, budget). La version admin (port 5181)
  // ne charge donc pas l’API : elle transmet /api au serveur principal, qui reste la seule source de vérité.
  const upstream=process.env.ALEXANDRIE_API_PROXY;
  if(upstream)return {name:'alexandrie-api-proxy',config:()=>({server:{proxy:{'/api':{target:upstream}}},preview:{proxy:{'/api':{target:upstream}}}})};
  let env:Record<string,string>={};
  let api:ReturnType<typeof createApi>|null=null;
  let admin:{handle:ReturnType<typeof createAdmin>['handle']}|null=null;
  let ipBanAdmin:ReturnType<typeof createIpBanAdmin>|null=null;
  let recruitment:ReturnType<typeof createRecruitment>|null=null;
  let tradingTest:ReturnType<typeof createTradingTest>|null=null;
  const read=(key:string)=>process.env[key]??env[key]??'';
  const setup=(root:string,mode:string)=>{
    env=loadEnv(mode,root,'');
    const store=createStore(resolve(root,read('ALEXANDRIE_DATA')||'data/alexandrie.json'));
    const adminEmail=read('ADMIN_EMAIL').trim().toLowerCase();
    // Base Supabase si SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY et SUPABASE_SECRET_KEY sont renseignées ; sinon fichier JSON local.
    const supabase=supabaseConfigFrom(read);
    const sb=supabase?createSupabase(supabase):null;
    const db=sb?createDataStore(sb,{adminEmails:adminEmail?[adminEmail]:[],schoolDomains:listEnv(read('SCHOOL_EMAIL_DOMAINS')),signupCode:''}):null;
    console.info(db?'[alexandrie] Données : Supabase (base persistante).':'[alexandrie] Données : fichier local data/alexandrie.json (Supabase non configuré).');
    const keyProblem=apiKeyProblem((process.env.ANTHROPIC_API_KEY||env.ANTHROPIC_API_KEY||'').trim());
    if(keyProblem)console.warn(`[alexandrie] ⚠ Clé API : ${keyProblem} Les comptes fonctionnent, mais les réponses IA sont désactivées.`);
    // Double authentification : code personnel pour theowedry et wedrytheo uniquement, aucun code par email.
    const env2=(key:string)=>(process.env[key]||loadEnv(mode,root,'')[key]||'').trim();
    // Emails (Resend) : codes de connexion et confirmation des réservations d’actions.
    const mailer=()=>env2('RESEND_API_KEY')?resendMailer(env2('RESEND_API_KEY'),env2('MAIL_FROM')||'Alexandrie <onboarding@resend.dev>'):null;
    const twoFactor=createTwoFactor<PendingLogin>({
      store:sb?supabaseChallengeStore(sb):memoryChallengeStore(),
      mailer,
      personalCodeHash:()=>env2('PERSONAL_CODE_HASH')||null,
      secret:read('SUPABASE_SECRET_KEY')||read('ADMIN_PASSWORD_HASH')||randomBytes(32).toString('hex'),
    });
    api=createApi({
      store,db,twoFactor:{required:email=>needsTwoFactor(email),...twoFactor},
      auth:{schoolDomains:listEnv(read('SCHOOL_EMAIL_DOMAINS')),admin:read('ADMIN_EMAIL').trim()&&read('ADMIN_PASSWORD_HASH').trim()?{email:read('ADMIN_EMAIL').trim(),passwordHash:read('ADMIN_PASSWORD_HASH').trim()}:null},
      // Relue à chaque requête : coller la clé dans .env.local suffit, sans redémarrer.
      apiKey:()=>process.env.ANTHROPIC_API_KEY||loadEnv(mode,root,'').ANTHROPIC_API_KEY||'',
      client:sdkClient,
      // Tarifs OpenMind : comptes concernés et prix lus dans les variables d’environnement (OPENMIND_*).
      openmind:()=>pricingFrom(read),
      // QuantX : comptes autorisés en plus de l’admin (QUANTX_ACCOUNTS, défaut wedrytheo).
      quantx:()=>quantxAccountsFrom(read),
      // Données fictives des positions d’Herzig (QUANTX_BOOST, coupé par défaut).
      quantxBoost:()=>quantxBoostFrom(read),
      marketFeed:()=>refreshLive(),
      // Logos des actifs sans fichier fourni : clé du fournisseur (LOGO_DEV_KEY), lue par le serveur seulement.
      logoKey:()=>read('LOGO_DEV_KEY'),
      // Vraies actualités de l’onglet News (Marketaux), lues par le serveur seulement.
      newsKey:()=>read('MARKETAUX_API_KEY'),
      // Actions Alexandrie : email de confirmation d’une réservation (aucun si Resend n’est pas configuré).
      mailer,
    });
    // Espace Analyse (admin) : ses routes, puis le journal d’activité, observé autour de l’API.
    admin=db
      ?createSupabaseAdmin({db,adminEmail,userFrom:api.userFrom,requireAdmin:api.requireAdmin})
      :createAdmin({store,journal:createJournal(resolve(root,read('ALEXANDRIE_JOURNAL')||'data/admin-journal.json')),userFrom:api.userFrom,requireAdmin:api.requireAdmin,quotaFor:api.quotaFor});
    // Sécurité → IP : consultation et blocage manuel (le blocage lui-même n'est appliqué que sur Vercel).
    ipBanAdmin=createIpBanAdmin({sb,ipBan:null,requireAdmin:api.requireAdmin});
    // Recrutement (/rejoindre) : questions servies une à une, correction par l’IA côté serveur.
    recruitment=createRecruitment({
      repo:sb?supabaseRecruitRepo(sb):fileRecruitRepo(resolve(root,read('ALEXANDRIE_RECRUITMENT')||'data/recruitment.json')),
      apiKey:()=>process.env.ANTHROPIC_API_KEY||loadEnv(mode,root,'').ANTHROPIC_API_KEY||'',
      client:sdkClient,requireAdmin:api.requireAdmin,
    });
    // Pupitre trading (/rejoindre/trading) : moteur déterministe séparé, sans appel au modèle.
    tradingTest=createTradingTest({
      repo:sb?supabaseTradingRepo(sb):fileTradingRepo(resolve(root,read('ALEXANDRIE_TRADING')||'data/trading-test.json')),
      requireAdmin:api.requireAdmin,mailer,
    });
  };
  const middleware=async(req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{
    if(ipBanAdmin&&(req.url??'').startsWith('/api/admin/ip-bans')&&await ipBanAdmin.handle(req,res,{ip:clientIp(req),device:deviceId(req,res)}))return;
    // Pupitre trading d'abord : son préfixe /api/recrutement/trading/ est plus spécifique que celui du recrutement existant.
    if(tradingTest&&await tradingTest.handle(req,res))return;
    if(recruitment&&await recruitment.handle(req,res))return;
    if(admin&&await admin.handle(req,res))return;
    if(!api||!await api.handle(req,res))next();
  };
  return {
    name:'alexandrie-api',
    configResolved(config){setup(config.root,config.mode)},
    configureServer(server){server.middlewares.use(middleware)},
    configurePreviewServer(server){server.middlewares.use(middleware)},
  };
}
