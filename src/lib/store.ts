import {useSyncExternalStore} from 'react';
import {save} from '../storage';

export type Store<T>={
  get:()=>T,
  set:(next:T|((prev:T)=>T))=>void,
  subscribe:(listener:()=>void)=>()=>void,
};

type Persist={key:string,/** Délai d’écriture en ms, pour les données volumineuses. */delay?:number,onError?:()=>void};

/** Petit store partagé, persisté dans le navigateur. À remplacer par la synchronisation serveur. */
export function createStore<T>(initial:T,persist?:Persist):Store<T>{
  let state=initial;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const listeners=new Set<()=>void>();
  const write=()=>{timer=undefined;if(persist&&!save(persist.key,state))persist.onError?.()};
  if(persist?.delay)window.addEventListener('pagehide',()=>{if(timer){clearTimeout(timer);write()}});
  return {
    get:()=>state,
    set(next){
      state=typeof next==='function'?(next as (prev:T)=>T)(state):next;
      if(persist){if(persist.delay){clearTimeout(timer);timer=setTimeout(write,persist.delay)}else write()}
      listeners.forEach(l=>l());
    },
    subscribe(listener){listeners.add(listener);return()=>{listeners.delete(listener)}},
  };
}

export const useStore=<T,>(store:Store<T>):T=>useSyncExternalStore(store.subscribe,store.get);
