import {createHash, createPublicKey, verify as verifySignature, type JsonWebKey, type KeyObject} from 'node:crypto';

/**
 * Client Supabase minimal pour le serveur Alexandrie : REST (PostgREST), RPC et Auth (GoTrue), via `fetch`.
 * Aucune dépendance npm. Ne s'exécute que côté serveur :
 *   - la clé secrète (SUPABASE_SECRET_KEY) ne quitte jamais ce processus ;
 *   - les requêtes « au nom de » l'étudiant envoient SON jeton : la RLS de Postgres s'applique réellement.
 * Les jetons d'accès sont vérifiés localement (ES256, clés publiques JWKS du projet), sans appel réseau.
 */
export type SupabaseConfig={url:string,publishableKey:string,secretKey:string};

/** Avec quels droits appeler l'API : serveur (clé secrète), étudiant (son jeton) ou public. */
export type As={service:true}|{token:string}|{public:true};
export const SERVICE:As={service:true};

export class SupabaseError extends Error{
  status:number;code:string;details?:unknown;
  constructor(status:number,message:string,code='',details?:unknown){super(message);this.status=status;this.code=code;this.details=details}
}

export type AuthSession={accessToken:string,refreshToken:string,expiresAt:number,userId:string,email:string};
export type VerifiedToken={userId:string,email:string,expiresAt:number,role:string};

type Fetch=typeof fetch;
type Jwk=JsonWebKey&{kid?:string,alg?:string};

const b64url=(s:string)=>Buffer.from(s,'base64url');
const JWKS_TTL=10*60_000;

export function supabaseConfigFrom(read:(key:string)=>string):SupabaseConfig|null{
  const url=read('SUPABASE_URL').trim().replace(/\/+$/,'');
  const publishableKey=read('SUPABASE_PUBLISHABLE_KEY').trim();
  const secretKey=read('SUPABASE_SECRET_KEY').trim();
  if(!url||!publishableKey||!secretKey)return null;
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(url)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    throw new Error('SUPABASE_URL invalide (attendu : https://<projet>.supabase.co).');
  if(secretKey.startsWith('sb_publishable_')||secretKey===publishableKey)
    throw new Error('SUPABASE_SECRET_KEY contient une clé publique : copie la clé secrète (sb_secret_…).');
  return {url,publishableKey,secretKey};
}

export function createSupabase(cfg:SupabaseConfig,fetchImpl:Fetch=fetch){
  /** Les nouvelles clés (sb_…) ne sont pas des JWT : elles ne vont que dans `apikey`. */
  const keyHeaders=(key:string):Record<string,string>=>key.startsWith('sb_')?{apikey:key}:{apikey:key,Authorization:`Bearer ${key}`};
  const headersFor=(as:As):Record<string,string>=>
    'service' in as?keyHeaders(cfg.secretKey)
    :'token' in as?{apikey:cfg.publishableKey,Authorization:`Bearer ${as.token}`}
    :keyHeaders(cfg.publishableKey);

  async function request<T>(path:string,init:{method?:string,body?:unknown,as:As,prefer?:string,headers?:Record<string,string>}):Promise<T>{
    let res:Response;
    try{
      res=await fetchImpl(cfg.url+path,{
        method:init.method??'GET',
        headers:{...headersFor(init.as),...(init.body!==undefined?{'Content-Type':'application/json'}:{}),...(init.prefer?{Prefer:init.prefer}:{}),...init.headers},
        body:init.body!==undefined?JSON.stringify(init.body):undefined,
        signal:AbortSignal.timeout(15_000),
      });
    }catch(error){
      throw new SupabaseError(503,'La base de données ne répond pas. Réessaie dans un instant.','unreachable',error instanceof Error?error.message:error);
    }
    const text=await res.text();
    const data=text?(()=>{try{return JSON.parse(text)}catch{return text}})():null;
    if(!res.ok){
      const d=(data&&typeof data==='object'?data:{}) as Record<string,unknown>;
      // Message de Postgres (RAISE) ou de GoTrue ; jamais la clé ni la requête.
      const message=String(d.message??d.msg??d.error_description??d.error??`Erreur ${res.status}`);
      // Supabase Auth met le type d'erreur dans `error_code` (et le statut HTTP dans `code`) ; PostgREST le met dans `code`.
      throw new SupabaseError(res.status,message,String(d.error_code??d.code??d.error??''),d.details??d.hint);
    }
    return data as T;
  }

  /* ───────── REST et RPC ───────── */

  const rest={
    select:<T>(table:string,query:string,as:As)=>request<T[]>(`/rest/v1/${table}?${query}`,{as}),
    insert:<T>(table:string,rows:unknown,as:As,opts:{upsert?:boolean,returning?:boolean}={})=>request<T[]>(`/rest/v1/${table}`,{
      method:'POST',body:rows,as,
      prefer:[opts.returning===false?'return=minimal':'return=representation',opts.upsert?'resolution=merge-duplicates':''].filter(Boolean).join(','),
    }),
    update:<T>(table:string,query:string,patch:unknown,as:As)=>request<T[]>(`/rest/v1/${table}?${query}`,{method:'PATCH',body:patch,as,prefer:'return=representation'}),
    delete:<T>(table:string,query:string,as:As)=>request<T[]>(`/rest/v1/${table}?${query}`,{method:'DELETE',as,prefer:'return=representation'}),
  };
  const rpc=<T>(fn:string,args:Record<string,unknown>,as:As)=>request<T>(`/rest/v1/rpc/${fn}`,{method:'POST',body:args,as});

  /* ───────── Vérification locale des jetons (JWKS, ES256) ───────── */

  let jwks:{keys:Map<string,KeyObject>,at:number}|null=null;
  async function publicKey(kid:string){
    if(!jwks||Date.now()-jwks.at>JWKS_TTL||!jwks.keys.has(kid)){
      // Pas plus d'un rechargement toutes les 30 s, même avec un `kid` inconnu (jeton forgé).
      if(!jwks||Date.now()-jwks.at>30_000){
        const data=await request<{keys:Jwk[]}>('/auth/v1/.well-known/jwks.json',{as:{public:true}});
        jwks={at:Date.now(),keys:new Map(data.keys.filter(k=>k.kid).map(k=>[k.kid!,createPublicKey({key:k,format:'jwk'})]))};
      }
    }
    return jwks.keys.get(kid)??null;
  }

  /** Repli pour les projets encore en clé symétrique (HS256) : validation par GoTrue, mise en cache 60 s. */
  const remoteCache=new Map<string,{v:VerifiedToken,until:number}>();
  async function verifyRemote(token:string){
    const key=createHash('sha256').update(token).digest('hex');
    const hit=remoteCache.get(key);
    if(hit&&hit.until>Date.now())return hit.v;
    const u=await request<{id:string,email:string,role:string}>('/auth/v1/user',{as:{token}}).catch(()=>null);
    if(!u)return null;
    const payload=JSON.parse(b64url(token.split('.')[1]).toString('utf8')) as {exp?:number};
    const v={userId:u.id,email:u.email,role:u.role,expiresAt:(payload.exp??0)*1000};
    if(remoteCache.size>5000)remoteCache.clear();
    remoteCache.set(key,{v,until:Math.min(Date.now()+60_000,v.expiresAt)});
    return v;
  }

  /** Jeton d'accès valide, signé par ce projet, non expiré, pour un utilisateur connecté ; sinon null. */
  async function verifyAccessToken(token:string|undefined,now=Date.now()):Promise<VerifiedToken|null>{
    if(!token||token.length>4096)return null;
    const parts=token.split('.');
    if(parts.length!==3)return null;
    let header:{alg?:string,kid?:string},payload:{sub?:string,email?:string,exp?:number,role?:string,aud?:string|string[],iss?:string};
    try{header=JSON.parse(b64url(parts[0]).toString('utf8'));payload=JSON.parse(b64url(parts[1]).toString('utf8'))}catch{return null}
    if(header.alg==='HS256')return verifyRemote(token);
    if(header.alg!=='ES256'||!header.kid)return null;
    const key=await publicKey(header.kid).catch(()=>null);
    if(!key)return null;
    const ok=verifySignature('sha256',Buffer.from(`${parts[0]}.${parts[1]}`),{key,dsaEncoding:'ieee-p1363'},b64url(parts[2]));
    if(!ok)return null;
    const aud=Array.isArray(payload.aud)?payload.aud:[payload.aud];
    if(!payload.sub||!payload.exp||payload.exp*1000<=now||payload.role!=='authenticated'||!aud.includes('authenticated'))return null;
    if(payload.iss&&payload.iss!==`${cfg.url}/auth/v1`)return null;
    return {userId:payload.sub,email:payload.email??'',expiresAt:payload.exp*1000,role:payload.role};
  }

  /* ───────── Auth (GoTrue) ───────── */

  type GoTrueSession={access_token:string,refresh_token:string,expires_at?:number,expires_in:number,user:{id:string,email:string}};
  const toSession=(s:GoTrueSession):AuthSession=>({
    accessToken:s.access_token,refreshToken:s.refresh_token,
    expiresAt:s.expires_at?s.expires_at*1000:Date.now()+s.expires_in*1000,
    userId:s.user.id,email:s.user.email,
  });

  const auth={
    /** Crée le compte. Sans confirmation d'email activée, renvoie directement une session. */
    async signUp(email:string,password:string,displayName:string,redirectTo?:string){
      const data=await request<GoTrueSession|{id:string,email:string}>(`/auth/v1/signup${redirectTo?`?redirect_to=${encodeURIComponent(redirectTo)}`:''}`,{
        method:'POST',as:{public:true},body:{email,password,data:displayName?{display_name:displayName}:{}},
      });
      return 'access_token' in data?{session:toSession(data),userId:data.user.id}:{session:null,userId:data.id};
    },
    async signIn(email:string,password:string){
      return toSession(await request<GoTrueSession>('/auth/v1/token?grant_type=password',{method:'POST',as:{public:true},body:{email,password}}));
    },
    async refresh(refreshToken:string){
      return toSession(await request<GoTrueSession>('/auth/v1/token?grant_type=refresh_token',{method:'POST',as:{public:true},body:{refresh_token:refreshToken}}));
    },
    /** Révoque la session courante (le jeton de rafraîchissement ne fonctionne plus). */
    async signOut(accessToken:string){
      await request('/auth/v1/logout?scope=local',{method:'POST',as:{token:accessToken}}).catch(()=>null);
    },
    /** Envoie l'email « mot de passe oublié » (réponse identique que le compte existe ou non). */
    async recover(email:string,redirectTo?:string){
      await request(`/auth/v1/recover${redirectTo?`?redirect_to=${encodeURIComponent(redirectTo)}`:''}`,{method:'POST',as:{public:true},body:{email}});
    },
    /** Nouveau mot de passe pour l'utilisateur du jeton (après le lien de réinitialisation). */
    async updatePassword(accessToken:string,password:string){
      await request('/auth/v1/user',{method:'PUT',as:{token:accessToken},body:{password}});
    },
    /**
     * Création par le serveur, email déjà confirmé : comptes étudiants (inscription sans email de confirmation)
     * et compte interne de l'admin. app_metadata n'est modifiable qu'avec la clé serveur.
     */
    async createUser(email:string,password:string,appMetadata:Record<string,unknown>,userMetadata:Record<string,unknown>={}){
      const u=await request<{id:string}>('/auth/v1/admin/users',{method:'POST',as:SERVICE,body:{email,password,email_confirm:true,app_metadata:appMetadata,user_metadata:userMetadata}});
      return u.id;
    },
    /**
     * Bannissement côté Supabase Auth : connexion et renouvellement de session refusés tant qu'il dure.
     * Le serveur vérifie aussi le statut du compte à chaque requête (le jeton d'accès en cours, 1 h au plus, ne sert plus à rien).
     */
    async setBanned(userId:string,banned:boolean){
      await request(`/auth/v1/admin/users/${encodeURIComponent(userId)}`,{method:'PUT',as:SERVICE,body:{ban_duration:banned?'876000h':'none'}});
    },
    /** Suppression définitive (RGPD). Cascade : profil, conversations, messages, compteurs. */
    async deleteUser(userId:string){
      await request(`/auth/v1/admin/users/${encodeURIComponent(userId)}`,{method:'DELETE',as:SERVICE});
    },
    verifyAccessToken,
  };

  return {rest,rpc,auth,config:{url:cfg.url}};
}
export type Supabase=ReturnType<typeof createSupabase>;
