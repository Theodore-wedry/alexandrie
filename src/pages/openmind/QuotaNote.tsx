import type {OpenMindAccess} from '../../lib/openmind';

/** Limite du jour atteinte (plan Gratuit) : l’envoi est bloqué, le serveur refuserait de toute façon. */
export const almaBlocked=(a:OpenMindAccess)=>!!a.alma&&a.alma.remaining<=0;

/** Compteur ALMA + revues de code du plan Gratuit, affiché près du champ de saisie. Rien pour les offres sans limite propre. */
export function QuotaNote({access,nav}:{access:OpenMindAccess,nav:(path:string)=>void}){
  const q=access.alma;
  if(!q)return null;
  if(q.remaining>0)return <p className="oma-quota" aria-live="polite">
    <span className={q.remaining===1?'is-low':''}>{q.remaining}/{q.limit}</span> requêtes restantes aujourd’hui
  </p>;
  return <div className="oma-quota-out" role="alert">
    <div>
      <strong>Tu as utilisé tes {q.limit} requêtes OpenMind d’aujourd’hui.</strong>
      <p>Elles reviennent à minuit (heure de Paris). Le mode ALMA et les revues de code partagent ce compteur.</p>
    </div>
    <button className="primary" onClick={()=>nav('/abonnement#rat')}>Voir l’offre BASIC à 2 €</button>
  </div>;
}
