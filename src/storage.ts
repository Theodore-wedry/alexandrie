export type Effort='faible'|'moyen'|'fort';
export type Attachment={name:string,type:string,url?:string};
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
  /** Vrai tant que le titre automatique n’est pas encore généré. */
  titlePending?:boolean,
  messages:Message[],
};
export const uid=()=>crypto.randomUUID();
export function read<T,>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
export function save(key:string,value:unknown):boolean{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
export function remove(key:string){try{localStorage.removeItem(key)}catch{}}
