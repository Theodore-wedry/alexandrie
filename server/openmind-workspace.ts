/**
 * Espace OpenMind (projets, conversations, revues de code) : formes échangées avec le navigateur et validation.
 * Le serveur ne fait jamais confiance au contenu reçu : chaque champ est vérifié et borné avant d’aller en base.
 */
export type OmProject={id:string,name:string,created:number,updated:number};
export type OmMessage={id:string,role:'user'|'assistant',text:string,error?:string,images?:string[]};
export type OmThread={id:string,projectId:string,title:string,mode:'alma'|'normal',messages:OmMessage[],created:number,updated:number};
export type OmCorrection={lines:string,problem:string,fix:string,why:string};
export type OmReview={id:string,projectId:string,title:string,language:string,original:string,corrected:string,corrections:OmCorrection[],summary:string,created:number};

export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class WorkspaceError extends Error{status=400;code='invalid'}
const fail=(message:string):never=>{throw new WorkspaceError(message)};
const str=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
const id=(v:unknown,what:string)=>typeof v==='string'&&UUID.test(v)?v:fail(`${what} invalide.`);
const time=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:Date.now();
const obj=(v:unknown)=>(v&&typeof v==='object'?v:{}) as Record<string,unknown>;

export function cleanProject(input:unknown,pathId:string):OmProject{
  const o=obj(input);
  const name=str(o.name,80).trim()||fail('Donne un nom au projet.');
  return {id:id(pathId,'Projet'),name,created:time(o.created),updated:time(o.updated)};
}

export function cleanThread(input:unknown,pathId:string):OmThread{
  const o=obj(input);
  const messages=(Array.isArray(o.messages)?o.messages:[]).slice(-400).map(raw=>{
    const m=obj(raw);
    const msg:OmMessage={id:str(m.id,64)||crypto.randomUUID(),role:m.role==='assistant'?'assistant':'user',text:str(m.text,60_000)};
    if(typeof m.error==='string'&&m.error)msg.error=str(m.error,500);
    if(Array.isArray(m.images))msg.images=m.images.filter(x=>typeof x==='string').slice(0,10).map(x=>str(x,120));
    return msg;
  });
  return {id:id(pathId,'Conversation'),projectId:id(o.projectId,'Projet'),title:str(o.title,200),mode:o.mode==='normal'?'normal':'alma',messages,created:time(o.created),updated:time(o.updated)};
}

export function cleanReview(input:unknown,pathId:string):OmReview{
  const o=obj(input);
  const original=str(o.original,100_000);
  if(!original.trim())fail('La revue ne contient pas de code.');
  const corrections=(Array.isArray(o.corrections)?o.corrections:[]).slice(0,100).map(raw=>{
    const c=obj(raw);
    return {lines:str(c.lines,20),problem:str(c.problem,2000),fix:str(c.fix,2000),why:str(c.why,3000)};
  });
  return {id:id(pathId,'Revue'),projectId:id(o.projectId,'Projet'),title:str(o.title,200),language:str(o.language,40),original,corrected:str(o.corrected,150_000),corrections,summary:str(o.summary,4000),created:time(o.created)};
}

/* ───────── Lignes Supabase ⇄ objets ───────── */
const iso=(ms:number)=>new Date(ms).toISOString();
const ms=(s:string)=>new Date(s).getTime();
export type ProjectRow={id:string,name:string,created_at:string,updated_at:string};
export type ThreadRow={id:string,project_id:string,title:string,mode:'alma'|'normal',messages:OmMessage[],created_at:string,updated_at:string};
export type ReviewRow={id:string,project_id:string,title:string,language:string,original:string,corrected:string,corrections:OmCorrection[],summary:string,created_at:string};

export const projectRow=(p:OmProject)=>({id:p.id,name:p.name,created_at:iso(p.created),updated_at:iso(p.updated)});
export const threadRow=(t:OmThread)=>({id:t.id,project_id:t.projectId,title:t.title,mode:t.mode,messages:t.messages,created_at:iso(t.created),updated_at:iso(t.updated)});
export const reviewRow=(r:OmReview)=>({id:r.id,project_id:r.projectId,title:r.title,language:r.language,original:r.original,corrected:r.corrected,corrections:r.corrections,summary:r.summary,created_at:iso(r.created)});
export const fromProjectRow=(r:ProjectRow):OmProject=>({id:r.id,name:r.name,created:ms(r.created_at),updated:ms(r.updated_at)});
export const fromThreadRow=(r:ThreadRow):OmThread=>({id:r.id,projectId:r.project_id,title:r.title,mode:r.mode,messages:r.messages??[],created:ms(r.created_at),updated:ms(r.updated_at)});
export const fromReviewRow=(r:ReviewRow):OmReview=>({id:r.id,projectId:r.project_id,title:r.title,language:r.language,original:r.original,corrected:r.corrected,corrections:r.corrections??[],summary:r.summary,created:ms(r.created_at)});

/** Quota du mode guidé (Alex 2) du plan Gratuit (mode fichier ; en base : app_settings.openmind_free_daily). */
export const OPENMIND_FREE_DAILY=4;
export type OpenMindQuota={limit:number,used:number,remaining:number}|null;
