import {useEffect, useState, type ReactNode} from 'react';
import {ArrowLeft, Check, ChevronDown, CreditCard, Loader2} from 'lucide-react';
import {PLANS, PLAN_ORDER, formatPrice, type Plan, type PlanId} from '../lib/plans';
import {openBillingPortal, startCheckout} from '../lib/billing';
import {Modal} from '../components/Modal';

function PlanCard({plan,current,highlighted,pending,onChoose}:{plan:Plan,current:boolean,highlighted:boolean,pending:boolean,onChoose:()=>void}){
  const cta=current?'Ton offre actuelle':plan.price===0?'Revenir à l’offre Gratuite':`Choisir ${plan.name}`;
  return <article id={`offre-${plan.id}`} className={`price-card ${plan.highlight?`is-${plan.highlight}`:''} ${highlighted?'is-target':''} ${current?'is-current':''}`}>
    <header>
      <h2>{plan.name}</h2>
      {current?<span className="price-flag">Ton offre</span>:plan.highlight==='popular'&&<span className="price-flag popular"><span className="green-dot"/>Le plus populaire</span>}
    </header>
    <div className="price-amount"><strong>{formatPrice(plan.price)}</strong><span>/mois</span></div>
    <p className="price-tagline">{plan.tagline}</p>
    <button className={plan.highlight==='popular'?'primary':'secondary'} disabled={current||pending} onClick={onChoose}>
      {pending&&<Loader2 size={16} className="spin-icon"/>}{cta}
    </button>
    <ul className="price-features">{plan.features.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
  </article>;
}

function Faq({items}:{items:{q:string,a:ReactNode}[]}){
  const [open,setOpen]=useState<number|null>(null);
  return <section className="faq" aria-label="Questions fréquentes">
    <h2>Questions fréquentes</h2>
    {items.map((item,i)=><div key={item.q} className={`faq-item ${open===i?'open':''}`}>
      <button aria-expanded={open===i} onClick={()=>setOpen(open===i?null:i)}>{item.q}<ChevronDown size={17}/></button>
      <div className="faq-answer" role="region"><div><p>{item.a}</p></div></div>
    </div>)}
  </section>;
}

export function Pricing({currentPlan,target,onBack,nav}:{currentPlan:PlanId,target:PlanId|null,onBack:()=>void,nav:(path:string)=>void}){
  const [pending,setPending]=useState<PlanId|null>(null);
  const [modal,setModal]=useState<{plan:Plan,message?:string}|null>(null);

  useEffect(()=>{
    if(target)document.getElementById(`offre-${target}`)?.scrollIntoView({behavior:'smooth',block:'center'});
  },[target]);

  const choose=async(id:PlanId)=>{
    setPending(id);
    // Changement d’offre pour un abonné : portail client ; sinon nouvelle souscription.
    const result=currentPlan!=='gratuit'?await openBillingPortal():await startCheckout(id);
    setPending(null);
    if(result.status==='redirect'){location.href=result.url;return}
    setModal({plan:PLANS[id],message:result.status==='error'?result.message:undefined});
  };

  return <section className="pricing-page">
    <button className="subscription-back" onClick={onBack}><ArrowLeft size={16}/>Retour</button>
    <div className="pricing-intro">
      <span className="section-kicker">Abonnement</span>
      <h1>Une offre pour chaque ambition.</h1>
      <p>Commence gratuitement, change d’offre quand tu veux.</p>
    </div>
    <div className="price-grid">
      {PLAN_ORDER.map(id=><PlanCard key={id} plan={PLANS[id]} current={id===currentPlan} highlighted={id===target} pending={pending===id} onChoose={()=>choose(id)}/>)}
    </div>
    <p className="pricing-note">Prix mensuels, sans engagement. Le paiement en ligne n’est pas encore ouvert : aucun prélèvement n’est effectué.</p>
    <Faq items={[
      {q:'Quelles sont les limites exactes ?',a:<>Chaque offre dispose de quotas de messages et de projets, réinitialisés chaque jour ou chaque mois. Tes limites exactes et ton utilisation en temps réel sont détaillées dans la <button className="inline-link" onClick={()=>nav('/parametres/utilisation')}>page Utilisation</button>.</>},
      {q:'Puis-je changer d’offre ?',a:'Oui, à tout moment. Le passage à une offre supérieure prend effet immédiatement ; un retour à une offre inférieure s’applique à la fin de la période en cours.'},
      {q:'Comment annuler ?',a:'Depuis Paramètres, rubrique Abonnement, en un clic. Tu gardes l’accès à ton offre jusqu’à la fin de la période déjà payée, puis tu repasses automatiquement sur l’offre Gratuite.'},
    ]}/>
    {modal&&<Modal label="Paiement bientôt disponible" onClose={()=>setModal(null)} className="payment-modal">
      <div className="modal-icon"><CreditCard size={22}/></div>
      <h2>Paiement bientôt disponible</h2>
      <p>{modal.message??<>Le paiement en ligne ouvre très prochainement. Tu pourras alors souscrire à l’offre <strong>{modal.plan.name}</strong> en quelques secondes.</>}</p>
      <div className="modal-actions"><button className="primary" onClick={()=>setModal(null)}>Compris</button></div>
    </Modal>}
  </section>;
}
