export type Effort='faible'|'moyen'|'fort';
export type Attachment={name:string,type:string,url?:string,/** Clé du contenu gardé en mémoire (PDF, texte) pour l’envoi au serveur. */ref?:string};
export type Feedback='up'|'down';
export type Message={
  id:string,
  role:'user'|'assistant',
  text:string,
  effort?:Effort,
  /** Ancien sélecteur Rapide/Réflexion, conservé pour l’affichage des conversations existantes. */
  mode?:'Rapide'|'Réflexion',
  attachments?:Attachment[],
  feedback?:Feedback,
  stopped?:boolean,
  error?:string,
};
export type Conversation={
  id:string,
  title:string,
  created:number,
  updated?:number,
  pinned?:boolean,
  /** Projet auquel appartient la conversation. */
  projectId?:string,
  /** Vrai tant que le titre automatique n’est pas encore généré. */
  titlePending?:boolean,
  messages:Message[],
};
export const uid=()=>crypto.randomUUID();
export function read<T,>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
export function save(key:string,value:unknown):boolean{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
export function remove(key:string){try{localStorage.removeItem(key)}catch{}}

/* ───────── Un espace par compte ─────────
 * Chaque compte connecté a ses propres clés dans ce navigateur (`alex-conversations@<id>`…) :
 * en changeant de compte, on ne voit jamais l'historique, les projets ou le profil d'un autre.
 * Sans compte (mode démonstration), les clés restent sans suffixe.
 */
const SCOPE_KEY='alex-scope';
let scope:string|null=read<string|null>(SCOPE_KEY,null);
export const currentScope=()=>scope;
export const accountKey=(key:string,id=scope)=>id?`${key}@${id}`:key;
export function setScope(id:string|null){scope=id;if(id)save(SCOPE_KEY,id);else remove(SCOPE_KEY)}
