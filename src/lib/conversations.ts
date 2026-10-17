import {read, type Conversation, type Message} from '../storage';
import {createAccountStore, createStore, useStore} from './store';
import {accountStore, onBeforeLogout} from './account';

/** Message d’erreur de stockage, affiché par l’interface. */
export const storageErrorStore=createStore('');

export const convStore=createAccountStore<Conversation[]>({
  key:'alex-conversations',
  delay:300,
  onError:()=>storageErrorStore.set('Stockage local plein : les dernières modifications ne seront pas conservées après fermeture. Supprime des conversations avec des images.'),
},key=>read<Conversation[]>(key,[]));
export const useConversations=()=>useStore(convStore);

export const updateConversation=(id:string,fn:(c:Conversation)=>Conversation)=>convStore.set(cs=>cs.map(c=>c.id===id?fn(c):c));
export const updateMessage=(convId:string,msgId:string,patch:Partial<Message>)=>updateConversation(convId,c=>({...c,messages:c.messages.map(m=>m.id===msgId?{...m,...patch}:m)}));

export const lastActivity=(c:Conversation)=>c.updated??c.created;

export type HistoryGroup={label:string,items:Conversation[]};

/** Épinglées, puis Aujourd’hui / Hier / 7 derniers jours / Plus ancien, selon la dernière activité. */
export function groupConversations(convs:Conversation[],now=new Date()):HistoryGroup[]{
  const today=new Date(now).setHours(0,0,0,0);
  const day=86400000;
  const sorted=[...convs].sort((a,b)=>lastActivity(b)-lastActivity(a));
  const groups:HistoryGroup[]=[
    {label:'Épinglées',items:sorted.filter(c=>c.pinned)},
    {label:'Aujourd’hui',items:[]},{label:'Hier',items:[]},{label:'7 derniers jours',items:[]},{label:'Plus ancien',items:[]},
  ];
  for(const c of sorted){
    if(c.pinned)continue;
    const t=lastActivity(c);
    groups[t>=today?1:t>=today-day?2:t>=today-6*day?3:4].items.push(c);
  }
  return groups.filter(g=>g.items.length);
}

/* ───────── Synchronisation avec le serveur ─────────
 * Quand le serveur enregistre l'historique (base de données), les conversations d'un étudiant connecté y sont
 * envoyées au fil de l'eau et rechargées à la connexion : il les retrouve sur tous ses appareils.
 * Seuls le texte et le nom des pièces jointes partent au serveur : jamais l'image ni le contenu d'un fichier.
 * Le compte administrateur garde son historique dans ce navigateur.
 */
const SYNC_ERROR='Historique non synchronisé : tes dernières modifications seront envoyées dès que la connexion reviendra.';

type Sync={userId:string,known:Map<string,string>,timer?:ReturnType<typeof setTimeout>,running:Promise<void>,stopped:boolean};
let sync:Sync|null=null;

const payload=(c:Conversation)=>({
  title:c.title,created:c.created,updated:c.updated??c.created,pinned:Boolean(c.pinned),projectId:c.projectId,
  messages:c.messages.map(m=>({id:m.id,role:m.role,text:m.text,effort:m.effort,attachments:m.attachments?.map(a=>({name:a.name,type:a.type})),feedback:m.feedback,stopped:m.stopped,error:m.error})),
});
const signature=(c:Conversation)=>JSON.stringify(payload(c));

class SyncError extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status}}
async function call<T>(path:string,init?:RequestInit):Promise<T>{
  const res=await fetch(path,{credentials:'same-origin',...init,headers:{'Content-Type':'application/json',...init?.headers}});
  const data=await res.json().catch(()=>null);
  if(!res.ok)throw new SyncError(res.status,data?.error??'Synchronisation impossible.');
  return data as T;
}

/** Envoie ce qui a changé depuis la dernière synchronisation (conversations modifiées, supprimées). */
async function push(s:Sync){
  if(s.stopped)return;
  const convs=convStore.get(),ids=new Set(convs.map(c=>c.id));
  const removed=[...s.known.keys()].filter(id=>!ids.has(id));
  // Après chaque attente, on revérifie : si le compte a changé entre-temps, rien ne doit partir avec la session du nouveau compte.
  if(removed.length>1&&!convs.length){await call('/api/conversations',{method:'DELETE'});removed.forEach(id=>s.known.delete(id))}
  else for(const id of removed){if(s.stopped)return;await call(`/api/conversations/${id}`,{method:'DELETE'});s.known.delete(id)}
  for(const c of convs){
    if(s.stopped)return;
    const sig=signature(c);
    if(s.known.get(c.id)===sig)continue;
    await call(`/api/conversations/${c.id}`,{method:'PUT',body:JSON.stringify(payload(c))});
    s.known.set(c.id,sig);
  }
}

function stopSync(){if(sync){sync.stopped=true;clearTimeout(sync.timer)}sync=null}

function flush():Promise<void>{
  const s=sync;
  if(!s||s.stopped)return Promise.resolve();
  clearTimeout(s.timer);
  s.running=s.running.then(()=>push(s)).then(
    ()=>{if(storageErrorStore.get()===SYNC_ERROR)storageErrorStore.set('')},
    e=>{if(e instanceof SyncError&&(e.status===401||e.status===409))stopSync();else storageErrorStore.set(SYNC_ERROR)},
  );
  return s.running;
}
function schedule(){if(sync&&!sync.stopped){clearTimeout(sync.timer);sync.timer=setTimeout(flush,800)}}

/** À la connexion : historique du serveur, plus ce qui n'existait que dans ce navigateur (rien n'est perdu). */
async function startSync(userId:string){
  stopSync();
  const s:Sync={userId,known:new Map(),running:Promise.resolve(),stopped:false};
  sync=s;
  try{
    const {conversations:remote}=await call<{conversations:Conversation[]}>('/api/conversations');
    if(s.stopped)return;
    // convStore ne contient que les conversations de ce compte (une clé par compte dans ce navigateur) :
    // sur un ordinateur partagé, l'historique d'un autre compte n'est jamais versé dans celui-ci.
    const local=convStore.get();
    const localById=new Map(local.map(c=>[c.id,c]));
    for(const c of remote)s.known.set(c.id,signature(c));
    const merged=[
      // Même conversation des deux côtés : la version la plus récente (la locale garde les aperçus d'images).
      ...remote.map(r=>{const l=localById.get(r.id);return l&&lastActivity(l)>=lastActivity(r)?l:r}),
      ...local.filter(c=>!s.known.has(c.id)),
    ].sort((a,b)=>lastActivity(b)-lastActivity(a));
    convStore.set(merged);
    schedule();
  }catch(e){
    if(e instanceof SyncError&&(e.status===401||e.status===409))stopSync();
    else storageErrorStore.set(SYNC_ERROR);
  }
}

convStore.subscribe(schedule);
window.addEventListener('online',()=>{if(sync)void flush()});
window.addEventListener('pagehide',()=>{if(sync)void flush()});

let syncedUser:string|null=null;
accountStore.subscribe(()=>{
  const a=accountStore.get();
  const id=a.ready&&a.history&&a.user?.role==='student'?a.user.id:null;
  if(id===syncedUser)return;
  syncedUser=id;
  if(id)void startSync(id);else stopSync();
});

/** Déconnexion : on envoie les dernières modifications, puis l'historique quitte ce navigateur. */
onBeforeLogout(async()=>{
  if(!sync)return;
  await flush();
  stopSync();
  convStore.set([]);
});
