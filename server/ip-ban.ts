import type {IncomingMessage, ServerResponse} from 'node:http';
import {createHmac, randomBytes} from 'node:crypto';
import {SERVICE, type Supabase} from './supabase.ts';

/**
 * Blocage par appareil et par IP : dès que 3 mots de passe différents sont refusés pour un même email
 * depuis un même appareil (cookie alx_dev) ou une même IP, l'appareil ET l'IP sont bannis : toute l'API répond 403.
 * Débloquer : espace Analyse → Sécurité (ou supprimer les lignes dans public.ip_bans : l'IP, et 'dev:<id>' pour l'appareil).
 * Le mot de passe essayé n'est jamais stocké, seulement une empreinte HMAC.
 */
export const MAX_DISTINCT_PASSWORDS=3;
const WINDOW_MS=24*60*60_000;
const DEVICE_COOKIE='alx_dev';
export const BANNED_MESSAGE='Accès bloqué : trop de mots de passe incorrects depuis cet appareil.';
/** Comptes de l'administrateur : une adresse « revenue » ne peut plus y tenter de mot de passe. */
export const PROTECTED_EMAILS=['wedrytheo@gmail.com','theowedry@gmail.com'];
export const PROTECTED_MESSAGE='Connexion à ce compte impossible depuis cet appareil.';
/** Motif des lignes ip_bans qui ne bloquent pas : adresse revenue, interdite seulement sur les comptes protégés. */
export const RESTRICTED_REASON='Revenue : comptes admin interdits';
/** Motif des adresses débloquées gardées en mémoire (ne bloque rien), pour pouvoir les rebloquer d'un clic. */
export const WATCH_REASON='Débloquée : à surveiller';
const NOT_BLOCKING=[RESTRICTED_REASON,WATCH_REASON];
const blocks=(reason:string)=>!NOT_BLOCKING.includes(reason);

export function clientIp(req:IncomingMessage){
  // Vercel place l'adresse du visiteur en tête de x-forwarded-for.
  return String(req.headers['x-forwarded-for']??'').split(',')[0].trim()||req.socket.remoteAddress||'';
}

/** Identifiant d'appareil : cookie HttpOnly de 10 ans, posé au premier appel d'API. */
export function deviceId(req:IncomingMessage,res:ServerResponse){
  const m=/(?:^|;\s*)alx_dev=([A-Za-z0-9_-]{16,64})/.exec(String(req.headers.cookie??''));
  if(m)return m[1];
  const id=randomBytes(18).toString('base64url');
  const secure=req.headers['x-forwarded-proto']==='https'?'; Secure':'';
  const prev=res.getHeader('Set-Cookie');
  const cookie=`${DEVICE_COOKIE}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=315360000${secure}`;
  res.setHeader('Set-Cookie',prev?[...(Array.isArray(prev)?prev:[String(prev)]),cookie]:cookie);
  return id;
}

export type IpBan={
  isBanned:(ip:string,device:string)=>Promise<boolean>,
  /** Adresse revenue : true si elle n'a pas le droit d'essayer un mot de passe sur cet email. */
  isRestricted:(ip:string,device:string,email:string)=>Promise<boolean>,
  recordFailure:(ip:string,device:string,email:string,password:string)=>Promise<boolean>,
  /** Vide le cache de cette instance (après un blocage ou déblocage depuis l'admin). */
  forget:()=>void,
};

export function supabaseIpBan(sb:Supabase,secret:string):IpBan{
  const enc=encodeURIComponent;
  // Cache court par instance : évite une requête en base à chaque appel d'API.
  const cache=new Map<string,{banned:boolean,until:number}>();
  const keys=(ip:string,device:string)=>[ip,device&&'dev:'+device].filter(Boolean);
  const inList=(k:string[])=>enc(k.map(x=>`"${x.replace(/"/g,'')}"`).join(','));
  async function isBanned(ip:string,device:string){
    const k=keys(ip,device);
    if(!k.length)return false;
    const id=k.join('|'),c=cache.get(id);
    if(c&&c.until>Date.now())return c.banned;
    const banned=(await sb.rest.select<{ip:string}>('ip_bans',`select=ip&ip=in.(${inList(k)})&reason=not.in.(${inList(NOT_BLOCKING)})&limit=1`,SERVICE).catch(()=>[])).length>0;
    cache.set(id,{banned,until:Date.now()+(banned?5*60_000:20_000)});
    return banned;
  }
  async function isRestricted(ip:string,device:string,email:string){
    const k=keys(ip,device);
    if(!k.length||!PROTECTED_EMAILS.includes(email))return false;
    // En cas d'erreur de lecture, on refuse : mieux vaut gêner que laisser essayer.
    return (await sb.rest.select<{ip:string}>('ip_bans',`select=ip&ip=in.(${inList(k)})&reason=eq.${enc(RESTRICTED_REASON)}&limit=1`,SERVICE).catch(()=>[{ip:''}])).length>0;
  }
  async function recordFailure(ip:string,device:string,email:string,password:string){
    if(!email||(!ip&&!device))return false;
    const pw_hash=createHmac('sha256',secret).update(`ip-ban\n${email}\n${password}`).digest('hex');
    await sb.rest.insert('login_failures',{ip,device,email,pw_hash},SERVICE,{returning:false});
    const since=new Date(Date.now()-WINDOW_MS).toISOString();
    const who=[ip&&`ip.eq.${ip}`,device&&`device.eq.${device}`].filter(Boolean).join(',');
    const rows=await sb.rest.select<{pw_hash:string}>('login_failures',`select=pw_hash&email=eq.${enc(email)}&or=(${enc(who)})&created_at=gte.${enc(since)}`,SERVICE);
    if(new Set(rows.map(r=>r.pw_hash)).size<MAX_DISTINCT_PASSWORDS)return false;
    const k=keys(ip,device);
    await sb.rest.insert('ip_bans',k.map(x=>({ip:x,email,linked:k.filter(y=>y!==x).join(' ')||null,reason:'3 mots de passe différents'})),SERVICE,{upsert:true,returning:false});
    cache.set(k.join('|'),{banned:true,until:Date.now()+5*60_000});
    console.warn('[alexandrie] Appareil et IP bannis après',MAX_DISTINCT_PASSWORDS,'mots de passe différents.');
    return true;
  }
  return {isBanned,isRestricted,recordFailure,forget:()=>cache.clear()};
}

export type BanRow={ip:string,email:string|null,linked:string|null,reason:string,created_at:string};
export type AttemptRow={ip:string,devices:number,emails:string[],failures:number,passwords:number,firstAt:number,lastAt:number,banned:boolean};

const VALID_KEY=/^(dev:[A-Za-z0-9_-]{16,64}|[0-9A-Fa-f:.]{2,64})$/;

/**
 * Espace Analyse → Sécurité : adresses IP qui ont raté des connexions (30 derniers jours), bannissements en cours,
 * blocage et déblocage manuels. Débloquer lève aussi les clés liées (IP ↔ appareil) et efface leurs échecs,
 * sinon le prochain mot de passe raté rebannirait aussitôt.
 */
export function createIpBanAdmin(deps:{sb:Supabase|null,ipBan:IpBan|null,requireAdmin:(req:IncomingMessage)=>unknown,log?:(detail:string)=>void}){
  const {sb}=deps;const enc=encodeURIComponent;
  const quoted=(keys:string[])=>enc(keys.map(k=>`"${k.replace(/"/g,'')}"`).join(','));
  const json=(res:ServerResponse,status:number,data:unknown)=>{
    res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));
  };
  async function body(req:IncomingMessage){
    let raw='';for await(const c of req){raw+=c;if(raw.length>4_000)break}
    try{const v=JSON.parse(raw||'{}');return v&&typeof v==='object'?v as Record<string,unknown>:{}}catch{return {}}
  }
  function sameOrigin(req:IncomingMessage){
    const origin=req.headers.origin,host=req.headers['x-forwarded-host']??req.headers.host;
    try{return Boolean(origin&&host&&new URL(String(origin)).host===String(host))}catch{return false}
  }
  async function list(){
    const since=new Date(Date.now()-30*24*60*60_000).toISOString();
    const [bans,fails]=await Promise.all([
      sb!.rest.select<BanRow>('ip_bans','select=ip,email,linked,reason,created_at&order=created_at.desc&limit=500',SERVICE),
      sb!.rest.select<{ip:string,device:string,email:string,pw_hash:string,created_at:string}>('login_failures',`select=ip,device,email,pw_hash,created_at&created_at=gte.${enc(since)}&order=created_at.desc&limit=5000`,SERVICE),
    ]);
    const banned=new Set(bans.filter(b=>blocks(b.reason)).map(b=>b.ip));
    const by=new Map<string,{devices:Set<string>,emails:Set<string>,pw:Set<string>,failures:number,firstAt:number,lastAt:number}>();
    for(const f of fails){
      const at=Date.parse(f.created_at),a=by.get(f.ip)??{devices:new Set(),emails:new Set(),pw:new Set(),failures:0,firstAt:at,lastAt:at};
      if(f.device)a.devices.add(f.device);a.emails.add(f.email);a.pw.add(f.email+'\n'+f.pw_hash);a.failures++;
      a.firstAt=Math.min(a.firstAt,at);a.lastAt=Math.max(a.lastAt,at);by.set(f.ip,a);
    }
    const attempts:AttemptRow[]=[...by].map(([ip,a])=>({ip,devices:a.devices.size,emails:[...a.emails],failures:a.failures,passwords:a.pw.size,firstAt:a.firstAt,lastAt:a.lastAt,
      banned:banned.has(ip)||[...a.devices].some(d=>banned.has('dev:'+d))})).sort((x,y)=>y.lastAt-x.lastAt);
    return {available:true,attempts,// Les bannissements automatiques portent l'email visé ; ceux posés depuis l'admin n'en ont pas.
      bans:bans.filter(b=>blocks(b.reason)).map(b=>({key:b.ip,email:b.email,linked:b.linked?b.linked.split(' '):[],reason:b.reason,auto:b.email!==null,createdAt:Date.parse(b.created_at)})),
      // Débloquées mais gardées en bas : « revenues » (comptes admin interdits) ou simplement à surveiller.
      restricted:bans.filter(b=>!blocks(b.reason)).map(b=>({key:b.ip,email:b.email,linked:b.linked?b.linked.split(' '):[],reason:b.reason,auto:false,restricted:b.reason===RESTRICTED_REASON,createdAt:Date.parse(b.created_at)}))};
  }
  async function handle(req:IncomingMessage,res:ServerResponse,me:{ip:string,device:string}){
    const path=(req.url??'').split('?')[0],method=req.method??'GET';
    if(path!=='/api/admin/ip-bans'&&!path.startsWith('/api/admin/ip-bans/'))return false;
    try{deps.requireAdmin(req)}catch(e){const s=(e as {status?:number}).status??401;return json(res,s,{error:(e as Error).message,code:'forbidden'}),true}
    if(!sb)return json(res,200,{available:false,attempts:[],bans:[],restricted:[],me:me.ip}),true;
    try{
      if(path==='/api/admin/ip-bans'&&method==='GET')return json(res,200,{...await list(),me:me.ip}),true;
      if(!sameOrigin(req))return json(res,403,{error:'Origine de la requête non autorisée.',code:'origin'}),true;
      if(path==='/api/admin/ip-bans'&&method==='POST'){
        const b=await body(req);
        const ip=String(b.ip??'').trim(),reason=String(b.reason??'').trim().slice(0,200)||'Bloquée par l’administrateur';
        if(!VALID_KEY.test(ip))return json(res,400,{error:'Adresse IP invalide.',code:'bad_ip'}),true;
        if(ip===me.ip||ip==='dev:'+me.device)return json(res,400,{error:'C’est ta propre adresse : tu te bloquerais toi-même.',code:'self'}),true;
        // Rebloquer une adresse gardée en bas : son appareil lié est rebloqué avec elle.
        const prev=await sb.rest.select<BanRow>('ip_bans',`select=ip,linked&ip=eq.${enc(ip)}`,SERVICE);
        const keys=[...new Set([ip,...prev.flatMap(r=>r.linked?r.linked.split(' '):[])])].filter(k=>VALID_KEY.test(k)&&k!==me.ip&&k!=='dev:'+me.device);
        await sb.rest.insert('ip_bans',keys.map(k=>({ip:k,reason})),SERVICE,{upsert:true,returning:false});
        deps.ipBan?.forget();deps.log?.(`IP bloquée : ${keys.join(', ')}`);
        return json(res,200,{ok:true}),true;
      }
      if(path.startsWith('/api/admin/ip-bans/')&&method==='DELETE'){
        const raw=decodeURIComponent(path.slice('/api/admin/ip-bans/'.length));
        // Faire revenir : débloqué partout, sauf pour essayer un mot de passe sur les comptes protégés.
        // Débloquer simplement : l'adresse reste listée « à surveiller » ; ?forget=1 l'efface pour de bon.
        const q=new URL(req.url??'/','http://x').searchParams;
        const restrict=q.get('restrict')==='1',forget=q.get('forget')==='1';
        const key=raw;
        if(!VALID_KEY.test(key))return json(res,400,{error:'Adresse IP invalide.',code:'bad_ip'}),true;
        const rows=await sb.rest.select<BanRow>('ip_bans',`select=ip,linked&ip=eq.${enc(key)}`,SERVICE);
        const keys=[...new Set([key,...rows.flatMap(r=>r.linked?r.linked.split(' '):[])])].filter(k=>VALID_KEY.test(k));
        await sb.rest.delete('ip_bans',`ip=in.(${quoted(keys)})`,SERVICE);
        const ips=keys.filter(k=>!k.startsWith('dev:')),devs=keys.filter(k=>k.startsWith('dev:')).map(k=>k.slice(4));
        if(ips.length)await sb.rest.delete('login_failures',`ip=in.(${quoted(ips)})`,SERVICE);
        if(devs.length)await sb.rest.delete('login_failures',`device=in.(${quoted(devs)})`,SERVICE);
        if(!forget)await sb.rest.insert('ip_bans',keys.map(x=>({ip:x,email:null,linked:keys.filter(y=>y!==x).join(' ')||null,reason:restrict?RESTRICTED_REASON:WATCH_REASON})),SERVICE,{upsert:true,returning:false});
        deps.ipBan?.forget();deps.log?.(`${forget?'IP retirée de la liste':restrict?'IP revenue (comptes admin interdits)':'IP débloquée (à surveiller)'} : ${keys.join(', ')}`);
        return json(res,200,{ok:true,unblocked:keys}),true;
      }
      return json(res,405,{error:'Méthode non autorisée.',code:'method'}),true;
    }catch(e){
      console.error('[alexandrie] ip-bans admin',e instanceof Error?e.message:e);
      return json(res,500,{error:'Erreur interne du serveur.',code:'internal'}),true;
    }
  }
  return {handle};
}
