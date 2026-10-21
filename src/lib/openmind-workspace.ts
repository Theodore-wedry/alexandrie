import {read, remove, uid} from '../storage';
import {createAccountStore, createStore, useStore} from './store';
import {accountStore, onBeforeLogout} from './account';
import type {Correction} from './review';
import type {OpenMindMessage, OpenMindMode, ProjectImage} from './openmind';

/**
 * Espace OpenMind : projets, chacun avec ses conversations et ses revues de code.
 * Gardé dans ce navigateur (par compte) et, pour un utilisateur connecté à la base, synchronisé avec le serveur
 * comme l’historique du chat. Le contenu des images reste dans le navigateur : seul leur nom part au serveur.
 */
export type OmProject={id:string,name:string,created:number,updated:number};
export type OmThread={id:string,projectId:string,title:string,mode:OpenMindMode,messages:OpenMindMessage[],images?:ProjectImage[],created:number,updated:number};
export type OmReview={id:string,projectId:string,title:string,language:string,original:string,corrected:string,corrections:Correction[],summary:string,created:number};
export type Workspace={projects:OmProject[],threads:OmThread[],reviews:OmReview[]};

const EMPTY:Workspace={projects:[],threads:[],reviews:[]};
export const workspaceError=createStore('');
export const wsStore=createAccountStore<Workspace>({
  key:'alex-openmind',delay:400,
  onError:()=>workspaceError.set('Stockage du navigateur plein : retire des photos ou supprime d’anciennes conversations OpenMind.'),
},key=>{const w=read<Workspace|null>(key,null);return w&&Array.isArray(w.projects)?{projects:w.projects,threads:w.threads??[],reviews:w.reviews??[]}:EMPTY});
export const useWorkspace=()=>useStore(wsStore);

const touch=<T extends {updated:number}>(x:T):T=>({...x,updated:Date.now()});

export function createProject(name:string):OmProject{
  const now=Date.now(),p={id:uid(),name:name.trim().slice(0,80)||'Nouveau projet',created:now,updated:now};
  wsStore.set(w=>({...w,projects:[p,...w.projects]}));
  return p;
}
export const renameProject=(id:string,name:string)=>wsStore.set(w=>({...w,projects:w.projects.map(p=>p.id===id?touch({...p,name:name.trim().slice(0,80)||p.name}):p)}));
/** Supprime le projet avec ses conversations et ses revues. */
export const deleteProject=(id:string)=>wsStore.set(w=>({projects:w.projects.filter(p=>p.id!==id),threads:w.threads.filter(t=>t.projectId!==id),reviews:w.reviews.filter(r=>r.projectId!==id)}));

export function createThread(projectId:string,mode:OpenMindMode):OmThread{
  const now=Date.now(),t:OmThread={id:uid(),projectId,title:'',mode,messages:[],created:now,updated:now};
  wsStore.set(w=>({...w,threads:[t,...w.threads],projects:w.projects.map(p=>p.id===projectId?touch(p):p)}));
  return t;
}
export const updateThread=(id:string,fn:(t:OmThread)=>OmThread)=>wsStore.set(w=>({...w,threads:w.threads.map(t=>t.id===id?fn(t):t)}));
export const deleteThread=(id:string)=>wsStore.set(w=>({...w,threads:w.threads.filter(t=>t.id!==id)}));

export function addReview(r:Omit<OmReview,'id'|'created'>):OmReview{
  const review={...r,id:uid(),created:Date.now()};
  wsStore.set(w=>({...w,reviews:[review,...w.reviews],projects:w.projects.map(p=>p.id===r.projectId?touch(p):p)}));
  return review;
}
export const deleteReview=(id:string)=>wsStore.set(w=>({...w,reviews:w.reviews.filter(r=>r.id!==id)}));

/** Titre court tiré du premier message, sans appel au modèle. */
export const titleFrom=(text:string)=>{const t=text.replace(/\s+/g,' ').trim();return t.length>48?t.slice(0,46).trimEnd()+'…':t};

/** Ancien OpenMind (un seul projet dans ce navigateur) : repris une fois dans un projet « Mon projet ». */
export function migrateLegacy(){
  const legacy=read<{mode?:OpenMindMode,messages?:OpenMindMessage[],images?:ProjectImage[]}|null>('alexandrie-openmind',null);
  if(!legacy)return;
  remove('alexandrie-openmind');
  const messages=(legacy.messages??[]).filter(m=>m.text);
  if(!messages.length)return;
  const p=createProject('Mon projet');
  const t=createThread(p.id,legacy.mode==='normal'?'normal':'alma');
  updateThread(t.id,x=>({...x,messages,images:legacy.images,title:titleFrom(messages.find(m=>m.role==='user')?.text??'')}));
}

/* ───────── Synchronisation avec le serveur (comptes en base uniquement) ───────── */
type Kind='projects'|'threads'|'reviews';
const KINDS:Kind[]=['projects','threads','reviews'];
const SYNC_ERROR='Espace OpenMind non synchronisé : tes dernières modifications partiront dès que la connexion reviendra.';

const payload=(kind:Kind,x:OmProject|OmThread|OmReview)=>{
  if(kind!=='threads')return x;
  const {images:_,...t}=x as OmThread;
  return {...t,messages:t.messages.filter(m=>m.text||m.error).map(({id,role,text,error,images})=>({id,role,text,error,images}))};
};
const signature=(kind:Kind,x:OmProject|OmThread|OmReview)=>JSON.stringify(payload(kind,x));

class SyncError extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status}}
async function call<T>(path:string,init?:RequestInit):Promise<T>{
  const res=await fetch(path,{credentials:'same-origin',...init,headers:{'Content-Type':'application/json',...init?.headers}});
  const data=await res.json().catch(()=>null);
  if(!res.ok)throw new SyncError(res.status,data?.error??'Synchronisation impossible.');
  return data as T;
}

type Sync={known:Map<string,string>,timer?:ReturnType<typeof setTimeout>,running:Promise<void>,stopped:boolean};
let sync:Sync|null=null;

async function push(s:Sync){
  const w=wsStore.get();
  const present=new Set(KINDS.flatMap(k=>w[k].map(x=>`${k}:${x.id}`)));
  // Suppressions d’abord (conversations et revues avant leur projet), puis envois (projets avant leur contenu).
  for(const key of [...s.known.keys()].sort((a,b)=>Number(a.startsWith('projects'))-Number(b.startsWith('projects')))){
    if(s.stopped)return;
    if(present.has(key))continue;
    const [kind,id]=key.split(':');
    await call(`/api/openmind/${kind}/${id}`,{method:'DELETE'});
    s.known.delete(key);
  }
  for(const kind of KINDS)for(const x of w[kind]){
    if(s.stopped)return;
    const key=`${kind}:${x.id}`,sig=signature(kind,x);
    if(s.known.get(key)===sig)continue;
    await call(`/api/openmind/${kind}/${x.id}`,{method:'PUT',body:JSON.stringify(payload(kind,x))});
    s.known.set(key,sig);
  }
}
function stopSync(){if(sync){sync.stopped=true;clearTimeout(sync.timer)}sync=null}
function flush():Promise<void>{
  const s=sync;
  if(!s||s.stopped)return Promise.resolve();
  clearTimeout(s.timer);
  s.running=s.running.then(()=>push(s)).then(
    ()=>{if(workspaceError.get()===SYNC_ERROR)workspaceError.set('')},
    e=>{if(e instanceof SyncError&&(e.status===401||e.status===409))stopSync();else workspaceError.set(SYNC_ERROR)},
  );
  return s.running;
}
function schedule(){if(sync&&!sync.stopped){clearTimeout(sync.timer);sync.timer=setTimeout(flush,900)}}

const stamp=(x:OmProject|OmThread|OmReview)=>'updated' in x?x.updated:x.created;

async function startSync(){
  stopSync();
  const s:Sync={known:new Map(),running:Promise.resolve(),stopped:false};
  sync=s;
  try{
    const remote=await call<Workspace>('/api/openmind/workspace');
    if(s.stopped)return;
    const local=wsStore.get();
    const merged={} as Workspace;
    for(const kind of KINDS){
      const mine=new Map<string,OmProject|OmThread|OmReview>(local[kind].map(x=>[x.id,x]));
      for(const r of remote[kind])s.known.set(`${kind}:${r.id}`,signature(kind,r));
      // Même élément des deux côtés : le plus récent (la version locale garde les images).
      const list=[...remote[kind].map(r=>{const l=mine.get(r.id);return l&&stamp(l)>=stamp(r)?l:{...r,...(kind==='threads'?{images:(l as OmThread|undefined)?.images}:{})}}),
        ...local[kind].filter(x=>!s.known.has(`${kind}:${x.id}`))];
      (merged as Record<Kind,unknown[]>)[kind]=list.sort((a,b)=>stamp(b)-stamp(a));
    }
    wsStore.set(merged);
    schedule();
  }catch(e){
    if(e instanceof SyncError&&(e.status===401||e.status===409||e.status===404))stopSync();
    else workspaceError.set(SYNC_ERROR);
  }
}

wsStore.subscribe(schedule);
window.addEventListener('online',()=>{if(sync)void flush()});
window.addEventListener('pagehide',()=>{if(sync)void flush()});

let syncedUser:string|null=null;
function onAccount(){
  const a=accountStore.get();
  const id=a.ready&&a.history&&a.user?.role==='student'?a.user.id:null;
  if(id===syncedUser)return;
  syncedUser=id;
  if(id)void startSync();else stopSync();
}
// Ce module est chargé à l’ouverture d’OpenMind : le compte est souvent déjà connu.
accountStore.subscribe(onAccount);
onAccount();
onBeforeLogout(async()=>{
  if(!sync)return;
  await flush();
  stopSync();
  wsStore.set(EMPTY);
});
