import {ArrowUpRight, Check, Code2, Download, FileSearch, FolderOpen, LayoutTemplate, MonitorSmartphone, Sparkles, Workflow} from 'lucide-react';
import {PLANS, type PlanId} from '../lib/plans';

type Module={
  name:string,
  logo:string,
  plan:PlanId,
  planLabel:string,
  title:string,
  lead:string,
  examples:{icon:typeof Code2,title:string,text:string}[],
};

const MODULES:Record<'openmind'|'lux',Module>={
  openmind:{
    name:'OpenMind',logo:'/assets/openmind.png',plan:'rat',planLabel:'À partir de l’offre RAT',
    title:'De l’idée à ce qui fonctionne.',
    lead:'OpenMind est l’agent de code d’Alexandrie. Décris ce que tu veux construire : il écrit le code, l’affiche à côté de la conversation et le fait évoluer avec toi, jusqu’au projet que tu peux télécharger.',
    examples:[
      {icon:LayoutTemplate,title:'Un site vitrine',text:'« Crée la page d’accueil d’un cabinet de conseil, sobre et rassurante. »'},
      {icon:Workflow,title:'Un outil interne',text:'« Construis un tableau de suivi des devis, avec statuts et relances. »'},
      {icon:Download,title:'Un projet à toi',text:'Le code et l’aperçu côte à côte, puis l’export en .zip pour le continuer ailleurs.'},
    ],
  },
  lux:{
    name:'Lux',logo:'/assets/lux.webp',plan:'ramses',planLabel:'Avec l’offre RAMSÈS',
    title:'Un agent qui travaille sur ton ordinateur.',
    lead:'Lux prend en charge les tâches répétitives de ton quotidien, directement sur ton ordinateur, avec les accès que tu choisis. Tu peux lui donner un nom et une apparence qui te ressemblent.',
    examples:[
      {icon:FolderOpen,title:'Un bureau rangé',text:'Trier les téléchargements, renommer et classer les documents par projet.'},
      {icon:FileSearch,title:'Des dossiers prêts',text:'Rassembler les pièces utiles avant un rendez-vous ou une déclaration.'},
      {icon:MonitorSmartphone,title:'Des routines déléguées',text:'Préparer chaque semaine les mêmes exports, rapports et envois.'},
    ],
  },
};

export function ModulePage({kind,hasAccess,nav}:{kind:'openmind'|'lux',hasAccess:boolean,nav:(path:string)=>void}){
  const m=MODULES[kind];
  const plan=PLANS[m.plan];
  return <section className="module-page">
    <div className="module-inner">
      <div className={`module-logo is-${kind}`}><img src={m.logo} alt={m.name}/></div>
      <h1>{m.title}</h1>
      <p className="module-lead">{m.lead}</p>

      {hasAccess?<div className="module-tool" role="status">
        <div className="module-tool-head"><span className="green-dot"/>Ton accès à {m.name} est actif</div>
        <p>{m.name} ouvre très prochainement. Il apparaîtra ici dès son lancement, sans autre démarche de ta part.</p>
        <div className="module-tool-skeleton" aria-hidden="true"><span/><span/><span/></div>
      </div>:null}

      <h2 className="module-subtitle">Ce que tu pourras faire</h2>
      <div className="module-examples">
        {m.examples.map(e=><article key={e.title}><e.icon size={19} strokeWidth={1.6}/><h3>{e.title}</h3><p>{e.text}</p></article>)}
      </div>

      {!hasAccess&&<div className="module-unlock">
        <div>
          <span className="section-kicker">Comment le débloquer</span>
          <h2>{m.name} est inclus {kind==='lux'?'avec l’offre RAMSÈS':'à partir de l’offre RAT'}.</h2>
          <ul>
            <li><Check size={15}/>{m.planLabel}, {plan.price} € par mois</li>
            <li><Check size={15}/>Sans engagement, change d’offre quand tu veux</li>
          </ul>
        </div>
        <button className="primary" onClick={()=>nav(`/abonnement#${m.plan}`)}>Voir l’offre {plan.name}<ArrowUpRight size={16}/></button>
      </div>}
      {hasAccess&&<p className="module-foot"><Sparkles size={14}/>Inclus dans ton offre.</p>}
    </div>
  </section>;
}
