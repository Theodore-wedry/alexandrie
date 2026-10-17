import {read, uid} from '../storage';
import {createAccountStore, useStore} from './store';

/** Projet : un espace qui regroupe des conversations et des instructions communes. */
export type Project={id:string,name:string,description:string,instructions:string,created:number,updated:number};

export const projectStore=createAccountStore<Project[]>({key:'alex-projects'},key=>read<Project[]>(key,[]));
export const useProjects=()=>useStore(projectStore);

export function createProject(name:string,description:string):Project{
  const now=Date.now();
  const project={id:uid(),name:name.trim(),description:description.trim(),instructions:'',created:now,updated:now};
  projectStore.set(ps=>[project,...ps]);
  return project;
}
export const updateProject=(id:string,patch:Partial<Project>)=>projectStore.set(ps=>ps.map(p=>p.id===id?{...p,...patch,updated:Date.now()}:p));
export const deleteProject=(id:string)=>projectStore.set(ps=>ps.filter(p=>p.id!==id));
