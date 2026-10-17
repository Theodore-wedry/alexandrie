import {createHash, randomBytes, randomUUID, scrypt, timingSafeEqual} from 'node:crypto';
import type {Role, Store, User} from './store.ts';

/**
 * Comptes et sessions. Mots de passe hachés avec scrypt, session dans un cookie HttpOnly :
 * le navigateur ne peut pas lire le jeton, et seule son empreinte est stockée côté serveur.
 *
 * Administrateur : ses identifiants ne sont pas dans la base mais dans `.env.local`
 * (ADMIN_EMAIL + ADMIN_PASSWORD_HASH), écrits par la commande locale `npm run admin:password`.
 * Aucune route HTTP ne peut créer un admin ni changer un rôle.
 */
export const SESSION_COOKIE='alx_session';
const SESSION_DAYS=30;

export type AuthEnv={
  /** Domaines autorisés à s’inscrire (ex. ecole.fr). Vide : pas de restriction par domaine. */
  schoolDomains:string[],
  /** Identifiants admin lus dans .env.local au démarrage. null : pas d’administrateur configuré. */
  admin:{email:string,passwordHash:string}|null,
};

export const listEnv=(v?:string)=>(v??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);

function scryptHex(password:string,salt:string){
  return new Promise<string>((resolve,reject)=>scrypt(password,salt,64,{N:16384,r:8,p:1},(err,key)=>err?reject(err):resolve(key.toString('hex'))));
}
const sameHex=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));

/** Empreinte au format `scrypt:<sel>:<hash>`, celle écrite dans .env.local pour l’admin. */
export async function hashAdminPassword(password:string){
  const salt=randomBytes(16).toString('hex');
  return `scrypt:${salt}:${await scryptHex(password,salt)}`;
}
/** Vérifie un secret contre une empreinte `scrypt:<sel>:<hash>` (mot de passe admin, code personnel). */
export async function checkAdminPassword(password:string,stored:string){
  const [kind,salt,hash]=stored.split(':');
  if(kind!=='scrypt'||!salt||!hash)return false;
  return sameHex(await scryptHex(password,salt),hash);
}
const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');

export type PublicUser={id:string,email:string,name:string,role:Role};
export const publicUser=(u:User):PublicUser=>({id:u.id,email:u.email,name:u.name,role:u.role});

export class AuthError extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status}}

const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Limite les tentatives de connexion : 8 essais par email et par quart d’heure. */
const attempts=new Map<string,{count:number,until:number}>();
function throttle(key:string){
  const now=Date.now(),a=attempts.get(key);
  if(a&&a.until>now&&a.count>=8)throw new AuthError('Trop de tentatives. Réessaie dans quelques minutes.',429);
  attempts.set(key,a&&a.until>now?{count:a.count+1,until:a.until}:{count:1,until:now+15*60_000});
}

export function createAuth(store:Store,env:AuthEnv){
  const adminEmail=env.admin?.email.trim().toLowerCase()||'';

  async function signUp(input:{email?:unknown,password?:unknown,name?:unknown}){
    const email=String(input.email??'').trim().toLowerCase();
    const password=String(input.password??'');
    const name=String(input.name??'').trim().slice(0,60);
    if(!EMAIL.test(email)||email.length>120)throw new AuthError('Adresse email invalide.');
    if(password.length<8||password.length>200)throw new AuthError('Le mot de passe doit contenir au moins 8 caractères.');
    // L’adresse de l’admin ne peut pas servir à un compte utilisateur.
    if(email===adminEmail)throw new AuthError('Cette adresse ne peut pas être utilisée pour un compte utilisateur.',403);
    if(env.schoolDomains.length&&!env.schoolDomains.includes(email.split('@')[1]))
      throw new AuthError(`Inscription réservée aux adresses autorisées (${env.schoolDomains.map(d=>'@'+d).join(', ')}).`,403);
    if(store.data.users.some(u=>u.email===email))throw new AuthError('Un compte existe déjà avec cette adresse. Connecte-toi.',409);
    const salt=randomBytes(16).toString('hex');
    const user:User={id:randomUUID(),email,name,role:'student',salt,passwordHash:await scryptHex(password,salt),createdAt:Date.now()};
    store.data.users.push(user);store.save();
    return user;
  }

  /** Connexion admin : vérifiée uniquement contre l’empreinte de .env.local, jamais contre la base. */
  async function adminSignIn(email:string,password:string){
    if(!env.admin||!await checkAdminPassword(password,env.admin.passwordHash))throw new AuthError('Email ou mot de passe incorrect.',401);
    let user=store.data.users.find(u=>u.email===email);
    if(!user){user={id:randomUUID(),email,name:'',role:'admin',salt:'',passwordHash:'',createdAt:Date.now()};store.data.users.push(user)}
    // Un ancien compte étudiant à cette adresse perd son mot de passe : seul celui de .env.local compte.
    user.role='admin';user.salt='';user.passwordHash='';user.suspended=false;
    store.save();
    return user;
  }

  async function signIn(input:{email?:unknown,password?:unknown}){
    const email=String(input.email??'').trim().toLowerCase();
    const password=String(input.password??'');
    throttle(email);
    if(email&&email===adminEmail){const user=await adminSignIn(email,password);attempts.delete(email);return user}
    const user=store.data.users.find(u=>u.email===email);
    // Même calcul que l’on trouve le compte ou non, pour ne pas révéler les emails inscrits.
    const hash=await scryptHex(password,user?.salt||'0'.repeat(32));
    if(!user||user.role==='admin'||!user.passwordHash||!sameHex(hash,user.passwordHash))throw new AuthError('Email ou mot de passe incorrect.',401);
    if(user.suspended)throw new AuthError('Ton compte a été suspendu. Contacte l’administrateur.',403);
    attempts.delete(email);
    return user;
  }

  function createSession(userId:string){
    const token=randomBytes(32).toString('base64url');
    store.data.sessions[tokenHash(token)]={userId,expires:Date.now()+SESSION_DAYS*86_400_000};
    store.save();
    return {token,maxAge:SESSION_DAYS*86_400};
  }

  function userFromToken(token:string|undefined){
    if(!token)return null;
    const key=tokenHash(token),session=store.data.sessions[key];
    if(!session)return null;
    if(session.expires<Date.now()){delete store.data.sessions[key];store.save();return null}
    const user=store.data.users.find(u=>u.id===session.userId)??null;
    // Admin changé ou retiré dans .env.local : ses anciennes sessions ne valent plus rien.
    if(user?.role==='admin'&&user.email!==adminEmail){delete store.data.sessions[key];store.save();return null}
    return user;
  }

  function destroySession(token:string|undefined){
    if(token&&store.data.sessions[tokenHash(token)]){delete store.data.sessions[tokenHash(token)];store.save()}
  }

  return {signUp,signIn,createSession,userFromToken,destroySession};
}
export type Auth=ReturnType<typeof createAuth>;
