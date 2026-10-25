import type {OpenMindAccess} from '../../lib/openmind';
import {MODEL_NAMES} from '../../lib/brand/models';

/** Limite du jour atteinte (plan Gratuit) : l’envoi est bloqué, le serveur refuserait de toute façon. */
export const almaBlocked=(a:OpenMindAccess)=>!!a.alma&&a.alma.remaining<=0;

/** Compteur du mode guidé + revues de code du plan Gratuit, affiché près du champ de saisie. Rien pour les offres sans limite propre. */
export function QuotaNote({access,nav}:{access:OpenMindAccess,nav:(path:string)=>void}){
  const q=access.alma;
  if(!q)return null;
  if(q.remaining>0)return <p className="oma-quota" aria-live="polite">
    <span className={q.remaining===1?'is-low':''}>{q.used}/{q.limit}</span> aujourd’hui · {q.remaining} restante{q.remaining>1?'s':''}
  </p>;
  return <div className="oma-quota-out" role="alert">
    <div>
      <strong>Tu as utilisé tes {q.limit} requêtes OpenMind d’aujourd’hui.</strong>
      <p>Elles reviennent à minuit (heure de Paris). Le mode {MODEL_NAMES.guided} et les revues de code partagent ce compteur.</p>
    </div>
    <button className="primary" onClick={()=>nav('/abonnement#rat')}>Voir l’offre BASIC à 2 €</button>
  </div>;
}
