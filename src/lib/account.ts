import {createStore, switchAccount, useStore} from './store';
import {configureAuth, type AuthResult} from './auth';

/**
 * Compte connecté et quota du jour, fournis par le serveur (seule source de vérité).
 * Sans serveur configuré (pas de clé), l’app reste en mode démonstration dans le navigateur.
 */
export type Role='student'|'admin';
export type AccountUser={id:string,email:string,name:string,role:Role};
/** limit et remaining à null : pas de limite (administrateur). */
export type Quota={limit:number|null,used:number,remaining:number|null,resetAt:string};
export type Account={
  ready:boolean,
  /** Vrai quand le serveur répond avec une clé configurée : connexion obligatoire. */
  enabled:boolean,
  signup:{domains:string[]},
  /** Vrai quand l'historique est enregistré sur le serveur (base de données) : il suit l'étudiant sur tous ses appareils. */
  history:boolean,
  user:AccountUser|null,
  quota:Quota|null,
};

export const accountStore=createStore<Account>({ready:false,enabled:false,signup:{domains:[]},history:false,user:null,quota:null});
export const useAccount=()=>useStore(accountStore);

// Chaque compte retrouve ses propres données dans ce navigateur, et seulement les siennes.
accountStore.subscribe(()=>{
  const a=accountStore.get();
  if(a.ready)switchAccount(a.enabled?a.user?.id??null:null);
});

async function json(path:string,init?:RequestInit){
  const res=await fetch(path,{credentials:'same-origin',...init,headers:{'Content-Type':'application/json',...init?.headers}});
  const data=await res.json().catch(()=>({}));
  if(res.status===403&&data?.code==='banned')showBlocked(String(data.error??''));
  return {ok:res.ok,status:res.status,data};
}

/** Appareil bloqué par le serveur (trop de mots de passe incorrects) : l'app est remplacée par un écran fixe. */
function showBlocked(message:string){
  const box=document.createElement('div');
  box.setAttribute('role','alert');
  box.style.cssText='position:fixed;inset:0;display:grid;place-items:center;padding:24px;background:#0b0b0c;color:#f4f4f5;font:16px/1.5 system-ui,sans-serif;text-align:center;z-index:2147483647';
  const inner=document.createElement('div');
  const title=document.createElement('h1');title.textContent='Accès bloqué';title.style.cssText='font-size:22px;margin:0 0 8px';
  const text=document.createElement('p');text.textContent=message||'Accès bloqué.';text.style.cssText='margin:0;opacity:.75;max-width:420px';
  inner.append(title,text);box.append(inner);
  document.body.replaceChildren(box);
}

let started:Promise<void>|null=null;
/** Lit l’état du serveur une fois au démarrage. */
export function initAccount(){
  started??=(async()=>{
    try{
      const status=await json('/api/status');
      if(!status.ok){accountStore.set(a=>({...a,ready:true}));return}
      const me=status.data.enabled?await json('/api/auth/me'):{data:{}};
      accountStore.set({ready:true,enabled:Boolean(status.data.enabled),signup:status.data.signup??{domains:[]},history:Boolean(status.data.history),user:me.data.user??null,quota:me.data.quota??null});
    }catch{accountStore.set(a=>({...a,ready:true}))}
  })();
  return started;
}

export async function refreshAccount(){
  const me=await json('/api/auth/me').catch(()=>null);
  if(me?.ok)accountStore.set(a=>({...a,user:me.data.user??null,quota:me.data.quota??null}));
}

/** Après chaque réponse : le serveur indique combien de requêtes il reste. */
export function setRemaining(remaining:number){
  accountStore.set(a=>a.quota?{...a,quota:{...a.quota,remaining,used:a.quota.limit===null?a.quota.used+1:a.quota.limit-remaining}}:a);
}
export function signedOut(){accountStore.set(a=>({...a,user:null,quota:null}))}

/** Tâches à terminer avant la déconnexion (ex. envoyer les dernières modifications de l'historique). */
const beforeLogout:(()=>Promise<void>)[]=[];
export const onBeforeLogout=(fn:()=>Promise<void>)=>{beforeLogout.push(fn)};

export async function logout(){
  await Promise.all(beforeLogout.map(fn=>fn().catch(()=>undefined)));
  await json('/api/auth/logout',{method:'POST'}).catch(()=>null);
  signedOut();
}

/** RGPD : télécharge tout ce que le serveur conserve sur l'étudiant (profil, conversations, requêtes, compteurs). */
export async function exportMyData(){
  const res=await fetch('/api/account/export',{credentials:'same-origin'});
  if(!res.ok)throw new Error((await res.json().catch(()=>null))?.error??'Export impossible pour le moment.');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(await res.blob());
  a.download=`alexandrie-mes-donnees-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

/** RGPD : suppression définitive du compte et de toutes ses données, après confirmation du mot de passe. */
export async function deleteMyAccount(password:string){
  const r=await json('/api/account',{method:'DELETE',body:JSON.stringify({password})});
  if(!r.ok)throw new Error(r.data.error??'Suppression impossible pour le moment.');
  signedOut();
}

async function authenticate(path:string,body:Record<string,unknown>):Promise<AuthResult>{
  const r=await json(path,{method:'POST',body:JSON.stringify(body)});
  if(!r.ok)return {status:'error',message:r.data.error??'Connexion impossible. Réessaie.'};
  if(r.data.twoFactor)return {status:'twoFactor',challenge:r.data.twoFactor.challenge,email:r.data.twoFactor.email,method:r.data.twoFactor.method??'email'};
  // Inscription en attente de confirmation de l'adresse email : pas encore de session.
  if(!r.data.user)return {status:'error',message:r.data.message??'Compte créé. Confirme ton adresse email, puis connecte-toi.'};
  accountStore.set(a=>({...a,user:r.data.user,quota:r.data.quota}));
  return {status:'authenticated',user:{id:r.data.user.id,email:r.data.user.email}};
}

/** Double authentification : vérifie le code reçu par email ; la session s’ouvre si le code est bon. */
export async function verifyTwoFactor(challenge:string,code:string):Promise<AuthResult>{
  const r=await json('/api/auth/2fa',{method:'POST',body:JSON.stringify({challenge,code})});
  if(!r.ok)return {status:'error',message:r.data.error??'Vérification impossible. Réessaie.'};
  accountStore.set(a=>({...a,user:r.data.user,quota:r.data.quota}));
  return {status:'authenticated',user:{id:r.data.user.id,email:r.data.user.email}};
}
export async function resendTwoFactor(challenge:string):Promise<AuthResult>{
  const r=await json('/api/auth/2fa/resend',{method:'POST',body:JSON.stringify({challenge})});
  if(!r.ok)return {status:'error',message:r.data.error??'Envoi impossible. Réessaie.'};
  return {status:'twoFactor',challenge:r.data.twoFactor.challenge,email:r.data.twoFactor.email,method:r.data.twoFactor.method??'email'};
}

/** Branche les pages Inscription et Connexion sur le serveur. */
configureAuth({
  signUp:input=>authenticate('/api/auth/signup',input),
  signIn:input=>authenticate('/api/auth/login',input),
  google:async()=>({status:'unavailable',message:'La connexion avec Google n’est pas disponible. Utilise ton email.'}),
});
