export type Attachment={name:string,type:string,url?:string};
export type Message={id:string,role:'user'|'assistant',text:string,mode?:'Rapide'|'Réflexion',attachments?:Attachment[]};
export type Conversation={id:string,title:string,created:number,messages:Message[]};
export const uid=()=>crypto.randomUUID();
export function read<T,>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
export function save(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
