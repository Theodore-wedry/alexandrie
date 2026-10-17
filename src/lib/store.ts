import {useSyncExternalStore} from 'react';
import {accountKey, currentScope, read, remove, save, setScope} from '../storage';

export type Store<T>={
  get:()=>T,
  set:(next:T|((prev:T)=>T))=>void,
  subscribe:(listener:()=>void)=>()=>void,
};

type Persist={key:string,/** Délai d’écriture en ms, pour les données volumineuses. */delay?:number,onError?:()=>void};

type Scoped={key:string,flush:()=>void,reload:()=>void};
const scopedStores:Scoped[]=[];

function makeStore<T>(initial:T,persist?:Persist&{scoped?:boolean}):Store<T>&{flush:()=>void,replace:(next:T)=>void}{
  let state=initial;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const listeners=new Set<()=>void>();
  const write=()=>{timer=undefined;if(persist&&!save(persist.scoped?accountKey(persist.key):persist.key,state))persist.onError?.()};
  const flush=()=>{if(timer){clearTimeout(timer);write()}};
  if(persist?.delay)window.addEventListener('pagehide',flush);
  return {
    get:()=>state,
    set(next){
      state=typeof next==='function'?(next as (prev:T)=>T)(state):next;
      if(persist){if(persist.delay){clearTimeout(timer);timer=setTimeout(write,persist.delay)}else write()}
      listeners.forEach(l=>l());
    },
    subscribe(listener){listeners.add(listener);return()=>{listeners.delete(listener)}},
    flush,
    /** Remplace l’état sans l’écrire (il vient d’être lu). */
    replace(next){state=next;listeners.forEach(l=>l())},
  };
}

/** Petit store partagé, persisté dans le navigateur (commun à tous les comptes). */
export const createStore=<T,>(initial:T,persist?:Persist):Store<T>=>makeStore(initial,persist);

/**
 * Store propre au compte connecté : `load` lit les données sous la clé du compte courant
 * (et reçoit l’état précédent, pour garder par exemple le thème de l’appareil).
 */
export function createAccountStore<T>(persist:Persist,load:(key:string,prev?:T)=>T):Store<T>{
  const store=makeStore(load(accountKey(persist.key)),{...persist,scoped:true});
  scopedStores.push({key:persist.key,flush:store.flush,reload:()=>store.replace(load(accountKey(persist.key),store.get()))});
  return store;
}

/** Ancienne version : les données sans suffixe appartenaient au compte noté ici. */
const LEGACY_OWNER='alex-conversations-owner';

/** Change de compte : on termine les écritures en attente, puis chaque store recharge les données du nouveau compte. */
export function switchAccount(id:string|null){
  if(id===currentScope())return;
  scopedStores.forEach(s=>s.flush());
  if(id&&read<string|null>(LEGACY_OWNER,null)===id){
    // Les données de ce navigateur d’avant la séparation par compte reviennent à leur propriétaire, et à lui seul.
    for(const {key} of scopedStores){
      const legacy=localStorage.getItem(key);
      if(legacy!==null&&localStorage.getItem(accountKey(key,id))===null)try{localStorage.setItem(accountKey(key,id),legacy)}catch{}
      remove(key);
    }
    remove(LEGACY_OWNER);
  }
  setScope(id);
  scopedStores.forEach(s=>s.reload());
}

export const useStore=<T,>(store:Store<T>):T=>useSyncExternalStore(store.subscribe,store.get);
