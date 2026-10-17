import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual} from 'node:crypto';
import {HttpError} from './api.ts';
import {checkAdminPassword} from './auth.ts';
import {SERVICE, type Supabase} from './supabase.ts';

/**
 * Double authentification par code envoyé par email.
 *
 * Concerne l’administrateur et toutes les adresses dont la partie avant « @ » commence par « theo ».
 * Après un mot de passe correct, aucune session n’est ouverte : le serveur garde la connexion en attente (chiffrée),
 * envoie un code à 6 chiffres et n’ouvre la session qu’une fois ce code vérifié.
 * Sans service d’envoi configuré (RESEND_API_KEY), ces comptes ne peuvent pas se connecter : on ne baisse jamais la garde.
 */
export const CODE_TTL_MS=10*60_000;
/** Marqueur des défis vérifiés par code personnel (pas de code envoyé). */
const PERSONAL='personal';
const MAX_ATTEMPTS=5;
const MAX_SENDS=3;
const RESEND_DELAY_MS=30_000;
/** Codes envoyés au plus par adresse et par heure (frein à l’envoi d’emails en série). */
const MAX_PER_HOUR=6;

/**
 * Comptes à code personnel (20 caractères, lettres et chiffres) au lieu du code par email.
 * Le code n’est jamais stocké : seule son empreinte scrypt est dans PERSONAL_CODE_HASH (npm run personal:code).
 */
export const PERSONAL_CODE_ACCOUNTS=['theowedry','wedrytheo'];
export const PERSONAL_CODE_LENGTH=20;
export const usesPersonalCode=(email:string)=>PERSONAL_CODE_ACCOUNTS.includes(email.trim().toLowerCase().split('@')[0]);
/** Majuscules, sans espaces ni tirets : « abcde-12345… » et « ABCDE12345… » sont le même code. */
export const normalizePersonalCode=(code:unknown)=>String(code??'').toUpperCase().replace(/[^A-Z0-9]/g,'');

/** Seuls les comptes à code personnel ont une seconde étape ; tous les autres entrent avec email et mot de passe. */
export const needsTwoFactor=(email:string)=>usesPersonalCode(email);

/** t•••o@gmail.com : assez pour reconnaître son adresse, sans l’exposer en entier. */
export function maskEmail(email:string){
  const [local,domain]=email.split('@');
  const shown=local.length<=2?local[0]:`${local[0]}${'•'.repeat(Math.min(5,local.length-2))}${local.at(-1)}`;
  return `${shown}@${domain}`;
}

/* ───────── Envoi des emails ───────── */

export type Mailer={send:(to:string,subject:string,text:string,html:string)=>Promise<void>};

/** Resend (resend.com) : une requête HTTP, sans dépendance. Clé lue côté serveur uniquement. */
export function resendMailer(apiKey:string,from:string):Mailer{
  return {
    async send(to,subject,text,html){
      const res=await fetch('https://api.resend.com/emails',{
        method:'POST',
        headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
        body:JSON.stringify({from,to:[to],subject,text,html}),
        signal:AbortSignal.timeout(15_000),
      });
      if(!res.ok)throw new Error(`Resend ${res.status} : ${(await res.text()).slice(0,200)}`);
    },
  };
}

function codeEmail(code:string){
  const text=`Ton code de connexion Alexandrie : ${code}\n\nIl est valable 10 minutes. Si tu n’as pas essayé de te connecter, change ton mot de passe : quelqu’un le connaît.`;
  const html=`<div style="font-family:Arial,sans-serif;max-width:440px;margin:auto;padding:32px 24px;color:#121413">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Alexandrie<span style="color:#1f7a47">.</span></p>
<p style="font-size:15px;margin:0 0 16px">Ton code de connexion :</p>
<p style="font-size:34px;letter-spacing:8px;font-weight:600;margin:0 0 20px;font-family:monospace">${code}</p>
<p style="font-size:13px;color:#5d635f;line-height:1.6;margin:0">Il est valable 10 minutes. Si tu n’as pas essayé de te connecter, change ton mot de passe : quelqu’un le connaît.</p></div>`;
  return {subject:`${code} est ton code de connexion Alexandrie`,text,html};
}

/* ───────── Stockage des connexions en attente ───────── */

export type ChallengeRow={id:string,email:string,code_hash:string,payload:string,expires_at:string,attempts:number,sends:number,last_sent_at:string,created_at:string};
export type ChallengeStore={
  insert:(row:ChallengeRow)=>Promise<void>,
  get:(id:string)=>Promise<ChallengeRow|null>,
  update:(id:string,patch:Partial<ChallengeRow>)=>Promise<void>,
  remove:(id:string)=>Promise<void>,
  /** Codes demandés pour cette adresse depuis `since` (ISO). */
  countSince:(email:string,since:string)=>Promise<number>,
};

export function supabaseChallengeStore(sb:Supabase):ChallengeStore{
  const T='login_challenges';
  const eq=(v:string)=>`eq.${encodeURIComponent(v)}`;
  return {
    async insert(row){await sb.rest.insert(T,row,SERVICE,{returning:false})},
    async get(id){return (await sb.rest.select<ChallengeRow>(T,`select=*&id=${eq(id)}&limit=1`,SERVICE))[0]??null},
    async update(id,patch){await sb.rest.update(T,`id=${eq(id)}`,patch,SERVICE)},
    async remove(id){await sb.rest.delete(T,`id=${eq(id)}`,SERVICE)},
    async countSince(email,since){
      // Nettoyage au passage : les défis expirés depuis plus d’un jour ne servent plus à rien.
      await sb.rest.delete(T,`expires_at=lt.${encodeURIComponent(new Date(Date.now()-86_400_000).toISOString())}`,SERVICE).catch(()=>null);
      return (await sb.rest.select<{id:string}>(T,`select=id&email=${eq(email)}&created_at=gte.${encodeURIComponent(since)}`,SERVICE)).length;
    },
  };
}

/** Mode fichier (développement local) et tests. */
export function memoryChallengeStore():ChallengeStore{
  const rows=new Map<string,ChallengeRow>();
  return {
    async insert(row){rows.set(row.id,{...row})},
    async get(id){const r=rows.get(id);return r?{...r}:null},
    async update(id,patch){const r=rows.get(id);if(r)Object.assign(r,patch)},
    async remove(id){rows.delete(id)},
    async countSince(email,since){return [...rows.values()].filter(r=>r.email===email&&r.created_at>=since).length},
  };
}

/* ───────── Défis ───────── */

export type TwoFactorDeps={store:ChallengeStore,mailer:()=>Mailer|null,secret:string,now?:()=>number,
  /** Empreinte du code personnel (PERSONAL_CODE_HASH) ; null : non configuré, ces comptes ne peuvent pas se connecter. */
  personalCodeHash?:()=>string|null};

export function createTwoFactor<P>(deps:TwoFactorDeps){
  const now=()=>deps.now?.()??Date.now();
  const key=createHash('sha256').update(`alexandrie-2fa\n${deps.secret}`).digest();
  const hashCode=(id:string,code:string)=>createHmac('sha256',key).update(`${id}:${code}`).digest('hex');
  const iso=(ms:number)=>new Date(ms).toISOString();

  // La connexion en attente (jetons de session compris) est chiffrée : la base ne la voit jamais en clair.
  function seal(value:P){
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
    return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64url')).join('.');
  }
  function open(sealed:string):P{
    const [iv,tag,data]=sealed.split('.').map(s=>Buffer.from(s,'base64url'));
    const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8')) as P;
  }

  async function sendCode(email:string,id:string){
    const mailer=deps.mailer();
    if(!mailer){
      console.error('[alexandrie] Double authentification : RESEND_API_KEY absente, impossible d’envoyer le code.');
      throw new HttpError(503,'two_factor_unavailable','La vérification par email est momentanément indisponible. Réessaie plus tard.');
    }
    const code=String(randomInt(0,1_000_000)).padStart(6,'0');
    const mail=codeEmail(code);
    try{await mailer.send(email,mail.subject,mail.text,mail.html)}
    catch(e){
      console.error('[alexandrie] Double authentification : envoi du code impossible.',e instanceof Error?e.message:e);
      throw new HttpError(502,'two_factor_mail','Impossible d’envoyer le code par email. Réessaie dans un instant.');
    }
    return hashCode(id,code);
  }

  /** Mot de passe correct : on garde la connexion en attente et on envoie le code. */
  async function start(email:string,payload:P){
    if(await deps.store.countSince(email,iso(now()-3600_000))>=MAX_PER_HOUR)
      throw new HttpError(429,'two_factor_rate','Trop de codes demandés. Réessaie dans une heure.');
    const id=randomUUID();
    const personal=usesPersonalCode(email);
    if(personal&&!deps.personalCodeHash?.()){
      console.error('[alexandrie] Double authentification : PERSONAL_CODE_HASH absente (npm run personal:code).');
      throw new HttpError(503,'two_factor_unavailable','La vérification est momentanément indisponible. Réessaie plus tard.');
    }
    // Code personnel : rien à envoyer, l’empreinte est lue au moment de la vérification.
    const code_hash=personal?PERSONAL:await sendCode(email,id);
    await deps.store.insert({id,email,code_hash,payload:seal(payload),expires_at:iso(now()+CODE_TTL_MS),attempts:0,sends:1,last_sent_at:iso(now()),created_at:iso(now())});
    return {challenge:id,email:maskEmail(email),expiresIn:CODE_TTL_MS/1000,method:personal?'personal' as const:'email' as const};
  }

  async function load(id:unknown){
    const row=typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)?await deps.store.get(id):null;
    if(!row||Date.parse(row.expires_at)<now())throw new HttpError(410,'two_factor_expired','Ce code a expiré. Reconnecte-toi pour en recevoir un nouveau.');
    return row;
  }

  /** Bon code : la connexion en attente est rendue (une seule fois). Mauvais code : 5 essais au plus. */
  async function verify(id:unknown,code:unknown):Promise<P>{
    const row=await load(id);
    if(row.attempts>=MAX_ATTEMPTS){await deps.store.remove(row.id);throw new HttpError(429,'two_factor_locked','Trop d’essais. Reconnecte-toi pour recevoir un nouveau code.')}
    let ok:boolean;
    if(row.code_hash===PERSONAL){
      const given=normalizePersonalCode(code),hash=deps.personalCodeHash?.();
      ok=Boolean(hash)&&given.length===PERSONAL_CODE_LENGTH&&await checkAdminPassword(given,hash!);
    }else{
      const given=String(code??'').replace(/\D/g,'');
      const a=Buffer.from(hashCode(row.id,given)),b=Buffer.from(row.code_hash);
      ok=given.length===6&&a.length===b.length&&timingSafeEqual(a,b);
    }
    if(!ok){
      await deps.store.update(row.id,{attempts:row.attempts+1});
      const left=MAX_ATTEMPTS-row.attempts-1;
      throw new HttpError(401,'two_factor_code',left>0?`Code incorrect. Encore ${left} essai${left>1?'s':''}.`:'Code incorrect. Reconnecte-toi pour recevoir un nouveau code.');
    }
    await deps.store.remove(row.id);
    return open(row.payload);
  }

  async function resend(id:unknown){
    const row=await load(id);
    if(row.code_hash===PERSONAL)throw new HttpError(400,'two_factor_personal','Ce compte utilise ton code personnel : rien n’est envoyé par email.');
    if(row.sends>=MAX_SENDS)throw new HttpError(429,'two_factor_rate','Trop de codes envoyés. Reconnecte-toi.');
    if(now()-Date.parse(row.last_sent_at)<RESEND_DELAY_MS)throw new HttpError(429,'two_factor_wait','Attends quelques secondes avant de demander un nouveau code.');
    const code_hash=await sendCode(row.email,row.id);
    await deps.store.update(row.id,{code_hash,attempts:0,sends:row.sends+1,last_sent_at:iso(now()),expires_at:iso(now()+CODE_TTL_MS)});
    return {challenge:row.id,email:maskEmail(row.email),expiresIn:CODE_TTL_MS/1000,method:'email' as const};
  }

  return {start,verify,resend};
}
export type TwoFactor<P>=ReturnType<typeof createTwoFactor<P>>;
