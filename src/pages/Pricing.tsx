import {useEffect, useState, type ReactNode} from 'react';
import {ArrowLeft, BadgeCheck, CalendarClock, FileText, FolderKanban, Gem, HardDrive, Blocks, BookMarked, Check, ChevronDown, Cloud, Code2, CreditCard, Download, FileUp, FlaskConical, Gauge, History, Layers, LifeBuoy, Loader2, MessageSquare, Monitor, Palette, Rocket, SlidersHorizontal, Zap, type LucideIcon} from 'lucide-react';
import {PLANS, PLAN_ORDER, formatPrice, type Plan, type PlanId} from '../lib/plans';
import {openBillingPortal, startCheckout} from '../lib/billing';
import {Modal} from '../components/Modal';
import {MODEL_NAMES, MODEL_VARIANTS} from '../lib/brand/models';

const FEATURE_ICONS:[RegExp,LucideIcon][]=[
  [/^Tout /,Layers],[new RegExp(MODEL_VARIANTS.max),Gem],[/planifiées/,CalendarClock],[/cloud/i,Cloud],[/stockage/,HardDrive],[/Documents/,FileText],[/^Projets/,FolderKanban],[/Personnalisation de Lux/,Palette],[/Lux/,Monitor],[/OpenMind/,Code2],
  [/utilisation|Usage/i,Gauge],[/effort/i,SlidersHorizontal],[/Mémoire/,BookMarked],[/Skills|Plugins/,Blocks],
  [/Historique/,History],[/File prioritaire/,Zap],[/Fichiers/,FileUp],[/Export/,Download],[/Badge/,BadgeCheck],
  [/Avant-première/,FlaskConical],[/nouveautés/,Rocket],[/Support/,LifeBuoy],[/Alexandrie/,MessageSquare],
];
const iconFor=(f:string)=>FEATURE_ICONS.find(([re])=>re.test(f))?.[1]??Check;

function PlanCard({plan,current,highlighted,pending,onChoose,nav}:{plan:Plan,current:boolean,highlighted:boolean,pending:boolean,onChoose:()=>void,nav:(path:string)=>void}){
  const cta=current?'Ton offre actuelle':`Passer à ${plan.name}`;
  return <article id={`offre-${plan.id}`} className={`price-card ${plan.highlight?`is-${plan.highlight}`:''} ${highlighted?'is-target':''} ${current?'is-current':''}`}>
    <header>
      <h2>{plan.name}</h2>
      {current?<span className="price-flag">Ton offre</span>:plan.highlight==='popular'&&<span className="price-flag popular"><span className="green-dot"/>Le plus populaire</span>}
    </header>
    <p className="price-tagline">{plan.tagline}</p>
    <div className="price-amount"><sup>€</sup><strong>{plan.price}</strong><span>/ mois</span></div>
    <button className={plan.highlight==='popular'?'primary price-cta':'secondary price-cta'} disabled={current||pending} onClick={onChoose}>
      {pending&&<Loader2 size={16} className="spin-icon"/>}{cta}
    </button>
    <ul className="price-features">{plan.features.map(f=>{const Icon=iconFor(f);return <li key={f}><Icon size={18} strokeWidth={1.6}/>{f}</li>})}</ul>
    <footer className="price-foot">
      <span>{plan.id==='max'?'Utilisation étendue, sous réserve de mesures de prévention des abus.':'Sans engagement, résiliable à tout moment.'}</span>
      <button className="inline-link" onClick={()=>nav('/parametres/utilisation')}>En savoir plus sur les limites</button>
    </footer>
  </article>;
}

/** Offres proposées à l’achat : l’offre Gratuite n’est pas affichée. */
const PAID=PLAN_ORDER.filter(id=>PLANS[id].price>0);

type Cell=boolean|string;
const COMPARE:{group:string,rows:[string,Cell,Cell,Cell,Cell][]}[]=[
  {group:'Alexandrie',rows:[
    ['Chat Alexandrie',true,true,true,true],
    ['Modèles',...Array(3).fill(`${MODEL_NAMES.main}, Flash`),`+ ${MODEL_VARIANTS.max}`] as [string,Cell,Cell,Cell,Cell],
    ['Utilisation','Découverte','Étendue','5× BASIC','20× BASIC'],
    ['Niveaux d’effort','Faible, Moyen','Tous','Tous','Tous'],
    ['Mémoire personnalisée',false,true,true,true],
    ['Historique des conversations',true,'Illimité','Illimité','Illimité'],
    ['Projets',false,true,true,true],
    ['Stockage de fichiers',false,'5 Go','20 Go','100 Go'],
    ['Documents volumineux',false,false,'500 pages','500 pages'],
    ['Pièces jointes images et PDF',true,true,true,true],
    ['Fichiers plus volumineux',false,false,true,true],
    ['Export des conversations',false,false,true,true],
    ['File prioritaire aux heures de pointe',false,false,true,true],
  ]},
  {group:'Outils',rows:[
    [`OpenMind · ${MODEL_NAMES.guided} (guidé)`,'4 par jour',true,true,true],
    [`OpenMind · ${MODEL_NAMES.main} (Normal)`,false,true,'Plus de projets','Plus de projets'],
    ['Skills et Plugins',false,true,true,true],
    ['Lux',false,false,false,true],
    ['Lux dans le cloud',false,false,false,true],
    ['Tâches Lux planifiées',false,false,false,true],
    ['Personnalisation de Lux',false,false,false,true],
  ]},
  {group:'Compte',rows:[
    ['Accès anticipé aux nouveautés',false,true,true,true],
    ['Avant-première sur les nouveaux modèles',false,false,false,true],
    ['Badge sur le profil',false,'BASIC','PRO','MAX'],
    ['Support direct',false,false,false,'Sous 24 h'],
  ]},
];

function Compare({current}:{current:PlanId}){
  const cell=(v:Cell)=>v===true?<Check size={16} aria-label="Inclus"/>:v===false?<span className="compare-none" aria-label="Non inclus">–</span>:<span>{v}</span>;
  return <section className="compare" aria-label="Comparer les offres">
    <h2>Comparer les offres</h2>
    <div className="compare-scroll">
      <table>
        <thead><tr><th/>{PAID.map(id=><th key={id} className={id===current?'is-current':''}>{PLANS[id].name}<small>{formatPrice(PLANS[id].price)}{PLANS[id].price?' / mois':''}</small></th>)}</tr></thead>
        {COMPARE.map(g=><tbody key={g.group}>
          <tr className="compare-group"><th scope="rowgroup">{g.group}</th><td colSpan={3}/></tr>
          {g.rows.map(([label,,...cells])=><tr key={label}><th scope="row">{label}</th>{cells.map((c,i)=><td key={i} className={PAID[i]===current?'is-current':''}>{cell(c)}</td>)}</tr>)}
        </tbody>)}
      </table>
    </div>
  </section>;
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
      <p>Plus de possibilités, sans engagement. Change d’offre quand tu veux.</p>
    </div>
    <div className="price-grid">
      {PAID.map(id=><PlanCard key={id} plan={PLANS[id]} current={id===currentPlan} highlighted={id===target} pending={pending===id} onChoose={()=>choose(id)} nav={nav}/>)}
    </div>
    <Compare current={currentPlan}/>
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
