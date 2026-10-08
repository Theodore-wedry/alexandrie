import {MessageSquare, Code2, Monitor, ArrowUpRight} from 'lucide-react';
import type {ReactNode} from 'react';
import {usePlan} from '../lib/plans';
import {formatReset, nextDailyReset, nextMonthlyReset, useUsage} from '../lib/usage';
import {PlanBadge} from '../components/Sidebar';

function Meter({icon,label,used,limit,unit,reset,locked}:{icon:ReactNode,label:string,used:number,limit:number|null,unit:string,reset:string,locked?:{text:string,onClick:()=>void}}){
  const ratio=limit?Math.min(1,used/limit):0;
  return <div className={`usage-meter ${locked?'is-locked':''} ${ratio>=1?'is-full':ratio>=.75?'is-high':''}`}>
    <div className="usage-meter-head">
      <span className="usage-meter-label">{icon}{label}</span>
      {locked?<button className="usage-unlock" onClick={locked.onClick}>{locked.text}<ArrowUpRight size={12}/></button>
        :<span className="usage-meter-value"><strong>{used}</strong>{limit!==null?` / ${limit}`:''} {unit}</span>}
    </div>
    <div className="usage-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit??0} aria-valuenow={locked?0:used}>
      <span style={{transform:`scaleX(${locked?0:ratio})`}}/>
    </div>
    <small>{locked?'Non inclus dans ton offre':limit===null?'Quota communiqué au lancement de Lux':`Réinitialisation ${reset}`}</small>
  </div>;
}

/** Page Utilisation : quotas de l’offre courante et dates de réinitialisation. */
export function UsagePanel({nav}:{nav:(path:string)=>void}){
  const plan=usePlan();
  const usage=useUsage();
  const e=plan.entitlements;
  const daily=formatReset(nextDailyReset()),monthly=formatReset(nextMonthlyReset());
  return <div className="usage-panel">
    <div className="usage-plan">
      <div>
        <small>Offre actuelle</small>
        <h3>{plan.name}<PlanBadge plan={plan}/></h3>
        <p>{plan.price?`${plan.price} € par mois`:'Gratuit, sans engagement'}</p>
      </div>
      <button className="secondary" onClick={()=>nav('/abonnement')}>Changer d’offre<ArrowUpRight size={15}/></button>
    </div>
    <Meter icon={<MessageSquare size={15}/>} label="Messages Alexandrie aujourd’hui" used={usage.messages} limit={e.messagesPerDay} unit="messages" reset={daily}/>
    <Meter icon={<Code2 size={15}/>} label="Projets OpenMind ce mois-ci" used={usage.openmindProjects} limit={e.openmindProjectsPerMonth||null} unit="projets" reset={monthly}
      locked={e.openmindProjectsPerMonth?undefined:{text:'Disponible avec RAT',onClick:()=>nav('/abonnement#rat')}}/>
    <Meter icon={<Monitor size={15}/>} label="Tâches Lux ce mois-ci" used={usage.luxTasks} limit={null} unit="tâches" reset={monthly}
      locked={e.lux?undefined:{text:'Disponible avec RAMSÈS',onClick:()=>nav('/abonnement#ramses')}}/>
    <p className="usage-footnote">Compteurs simulés dans ce navigateur en attendant le décompte serveur.</p>
  </div>;
}
