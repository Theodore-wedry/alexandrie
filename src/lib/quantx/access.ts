import {useEffect, useState} from 'react';

/**
 * Accès à QuantX décidé par le serveur : l’administrateur, ou un compte listé dans QUANTX_ACCOUNTS (défaut : wedrytheo).
 * null tant que la réponse n’est pas arrivée : l’interface n’affiche ni ne refuse rien en attendant.
 */
export function useQuantXAccess(userId:string|null|undefined,admin:boolean):boolean|null{
  const [state,setState]=useState<{id:string,allowed:boolean}|null>(null);
  useEffect(()=>{
    if(!userId||admin)return;
    let live=true;
    fetch('/api/quantx/access',{credentials:'same-origin'})
      .then(r=>r.ok?r.json():{allowed:false})
      .then(d=>{if(live)setState({id:userId,allowed:d?.allowed===true})},()=>{if(live)setState({id:userId,allowed:false})});
    return()=>{live=false};
  },[userId,admin]);
  if(admin)return true;
  if(!userId)return false;
  return state?.id===userId?state.allowed:null;
}
