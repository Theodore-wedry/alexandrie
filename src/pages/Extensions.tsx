import {useState} from 'react';
import {ArrowUpRight, BarChart3, BookOpenText, Check, Code2, LineChart, Megaphone, NotebookPen, Presentation, Radar, Rocket, Send, Sparkles, Target, Users, type LucideIcon} from 'lucide-react';
import {siCalendly, siCanva, siDropbox, siFigma, siGithub, siGmail, siGooglecalendar, siGoogledocs, siGoogledrive, siGooglesheets, siHubspot, siNotion, siShopify, siSlack, siStripe, siTrello, type SimpleIcon} from 'simple-icons';
import {accountKey, read, save} from '../storage';
import {requiredPlan, usePlan} from '../lib/plans';
import {Modal} from '../components/Modal';
import {PluginsIcon, SkillsIcon} from '../components/BrandIcons';
import {SkillPreview, type PreviewKind} from '../components/SkillPreview';

type Item={id:string,name:string,text:string,brand?:SimpleIcon,icon?:LucideIcon,colors?:[string,string],preview?:PreviewKind,deliverable?:string};

// Logos des Skills : tuiles en dégradé façon icônes d’application.
const SKILLS:Item[]=[
  {id:'analyse-financiere',preview:'bars',deliverable:'Tableau des ratios et synthèse',icon:BarChart3,colors:['#2bd27a','#0d7a45'],name:'Analyse financière',text:'Ratios clés, points de vigilance et synthèse à partir d’un bilan.'},
  {id:'business-plan',preview:'doc',deliverable:'Document structuré, section par section',icon:Presentation,colors:['#ffb23e','#f0631a'],name:'Business plan',text:'Un plan complet, du marché aux prévisions, section par section.'},
  {id:'previsionnel',preview:'line',deliverable:'Tableau prévisionnel sur 3 ans',icon:LineChart,colors:['#3fe0b0','#0f7a72'],name:'Prévisionnel financier',text:'Chiffre d’affaires, charges et trésorerie sur trois ans.'},
  {id:'etude-marche',preview:'target',deliverable:'Rapport de marché',icon:Target,colors:['#ff7a8f','#e0204a'],name:'Étude de marché',text:'Taille du marché, concurrents, tendances et opportunités.'},
  {id:'veille',preview:'radar',deliverable:'Comparatif des concurrents',icon:Radar,colors:['#b39cff','#6a2be0'],name:'Veille concurrentielle',text:'Ce que font tes concurrents, résumé et comparé.'},
  {id:'pitch',preview:'slides',deliverable:'Trame de présentation',icon:Rocket,colors:['#ff86d0','#b62fd6'],name:'Pitch investisseurs',text:'Un pitch clair, du problème à la demande de financement.'},
  {id:'marketing',preview:'funnel',deliverable:'Plan d’action et calendrier',icon:Megaphone,colors:['#ffd04a','#f2820f'],name:'Plan marketing',text:'Cibles, messages, canaux et calendrier de lancement.'},
  {id:'prospection',preview:'mail',deliverable:'Séquence de 3 emails',icon:Send,colors:['#6db3ff','#2459e8'],name:'Prospection commerciale',text:'Séquences d’emails personnalisées et relances.'},
  {id:'compte-rendu',preview:'checklist',deliverable:'Liste des décisions et actions',icon:NotebookPen,colors:['#4fd0ff','#0a6fb0'],name:'Compte rendu de réunion',text:'Décisions, actions et responsables, à partir de tes notes.'},
  {id:'synthese',preview:'highlight',deliverable:'Points clés surlignés, avec sources',icon:BookOpenText,colors:['#8f97ff','#3f37c9'],name:'Synthèse documentaire',text:'Les points clés d’un long document, avec les sources.'},
  {id:'recrutement',preview:'people',deliverable:'Fiche de poste et grille d’entretien',icon:Users,colors:['#3fe3cf','#0b8f86'],name:'Recrutement',text:'Fiche de poste, grille d’entretien et questions ciblées.'},
  {id:'revue-code',preview:'code',deliverable:'Corrections commentées',icon:Code2,colors:['#8b98ad','#2b3445'],name:'Revue de code',text:'Bugs, lisibilité et performance, avec corrections proposées.'},
];

const PLUGINS:Item[]=[
  {id:'gmail',brand:siGmail,name:'Gmail',text:'Résumer un fil d’échanges et rédiger une réponse.'},
  {id:'google-drive',brand:siGoogledrive,name:'Google Drive',text:'Retrouver, lire et résumer tes documents.'},
  {id:'google-agenda',brand:siGooglecalendar,name:'Google Agenda',text:'Préparer ta journée et planifier tes rendez-vous.'},
  {id:'google-docs',brand:siGoogledocs,name:'Google Docs',text:'Rédiger et mettre en forme directement dans tes documents.'},
  {id:'google-sheets',brand:siGooglesheets,name:'Google Sheets',text:'Analyser tes tableaux et créer des formules.'},
  {id:'notion',brand:siNotion,name:'Notion',text:'Interroger tes pages et préparer de nouvelles notes.'},
  {id:'slack',brand:siSlack,name:'Slack',text:'Faire le point sur une conversation d’équipe.'},
  {id:'dropbox',brand:siDropbox,name:'Dropbox',text:'Accéder à tes fichiers partagés.'},
  {id:'github',brand:siGithub,name:'GitHub',text:'Comprendre un dépôt et relire une pull request.'},
  {id:'trello',brand:siTrello,name:'Trello',text:'Créer et mettre à jour des cartes depuis le chat.'},
  {id:'hubspot',brand:siHubspot,name:'HubSpot',text:'Retrouver un contact et préparer un rendez-vous client.'},
  {id:'stripe',brand:siStripe,name:'Stripe',text:'Suivre tes paiements et ton chiffre d’affaires.'},
  {id:'shopify',brand:siShopify,name:'Shopify',text:'Analyser tes ventes et rédiger tes fiches produits.'},
  {id:'figma',brand:siFigma,name:'Figma',text:'Décrire une maquette et en extraire les textes.'},
  {id:'canva',brand:siCanva,name:'Canva',text:'Préparer les textes de tes visuels et présentations.'},
  {id:'calendly',brand:siCalendly,name:'Calendly',text:'Proposer des créneaux et suivre tes réservations.'},
];

const PAGES={
  skills:{kicker:'Skills',items:SKILLS,
    title:'Des compétences prêtes à l’emploi.',
    lead:'Un Skill est une méthode éprouvée qu’Alexandrie applique pour toi : la bonne structure, les bonnes questions et le bon format de rendu, sans avoir à tout réexpliquer à chaque fois.',
    steps:[['Active un Skill','Depuis cette page, en un clic.'],['Donne ton contexte','Un document, des chiffres ou quelques lignes.'],['Reçois un livrable','Structuré, prêt à partager ou à retravailler.']]},
  plugins:{kicker:'Plugins',items:PLUGINS,
    title:'Tes outils, connectés à Alexandrie.',
    lead:'Un Plugin relie Alexandrie à un outil que tu utilises déjà. Elle peut alors retrouver un document, résumer un échange ou préparer un brouillon, avec les accès que tu autorises.',
    steps:[['Connecte un outil','En quelques clics, avec ton compte.'],['Choisis les accès','Lecture seule ou plus, c’est toi qui décides.'],['Demande à Alexandrie','Elle s’appuie sur tes outils pour répondre.']]},
} as const;

function BrandLogo({icon}:{icon:SimpleIcon}){
  return <svg viewBox="0 0 24 24" width={20} height={20} role="img" aria-label={icon.title} fill={`#${icon.hex}`}><path d={icon.path}/></svg>;
}

export function ExtensionsPage({kind,nav,notify}:{kind:'skills'|'plugins',nav:(path:string)=>void,notify:(m:string)=>void}){
  const p=PAGES[kind];
  const plan=usePlan();
  const required=requiredPlan(e=>e.extensions);
  const hasAccess=plan.entitlements.extensions;
  const storageKey=accountKey(`alex-${kind}`);
  const [enabled,setEnabled]=useState<string[]>(()=>read<string[]>(storageKey,[]));
  const [blocked,setBlocked]=useState<Item|null>(null);

  const toggle=(it:Item)=>{
    if(!hasAccess){setBlocked(it);return}
    const next=enabled.includes(it.id)?enabled.filter(x=>x!==it.id):[...enabled,it.id];
    setEnabled(next);save(storageKey,next);
    if(!enabled.includes(it.id))notify(`${it.name} activé`);
  };

  const card=(it:Item,i:number)=>{
          const on=enabled.includes(it.id);
          const action=<button className={`extension-toggle ${on?'on':''}`} aria-pressed={on} onClick={()=>toggle(it)}>
            {on?<><Check size={13}/>Activé</>:kind==='plugins'?'Connecter':'Activer'}
          </button>;
          if(it.preview)return <article key={it.id} className="skill-card" style={{animationDelay:`${i*30}ms`,'--skill':it.colors![1],'--skill-soft':it.colors![0]} as React.CSSProperties}>
            <div className="skill-preview"><SkillPreview kind={it.preview} color={it.colors![1]}/></div>
            <div className="skill-body">
              <h3>{it.name}</h3>
              <p>{it.text}</p>
              <span className="skill-deliverable">{it.deliverable}</span>
            </div>
            {action}
          </article>;
          return <article key={it.id} style={{animationDelay:`${i*30}ms`}}>
            <span className="extension-icon is-brand">{it.brand&&<BrandLogo icon={it.brand}/>}</span>
            <div><h3>{it.name}</h3><p>{it.text}</p></div>
            {action}
          </article>;
        };

  return <section className="extensions-page">
    <div className="extensions-inner">
      <div className="extensions-hero">
        <span className="soon-pill">{kind==="skills"?<SkillsIcon size={14}/>:<PluginsIcon size={14}/>}{p.kicker} · Inclus dès l’offre {required.name}</span>
        <h1>{p.title}</h1>
        <p>{p.lead}</p>
      </div>
      <div className={kind==='skills'?'skills-grid':'extensions-grid plugins'}>{p.items.map(card)}</div>
      <h2 className="module-subtitle">Comment ça marche</h2>
      <ol className="extensions-steps">{p.steps.map(([t,d],i)=><li key={t}><span>{String(i+1).padStart(2,'0')}</span><strong>{t}</strong><p>{d}</p></li>)}</ol>
      {hasAccess
        ?<p className="module-foot"><Sparkles size={14}/>{p.kicker} inclus dans ton offre {plan.name}.</p>
        :<div className="module-unlock">
          <div>
            <span className="section-kicker">Comment les débloquer</span>
            <h2>Skills et Plugins sont inclus à partir de l’offre {required.name}.</h2>
            <p>{required.price} € par mois, sans engagement.</p>
          </div>
          <button className="primary" onClick={()=>nav(`/abonnement#${required.id}`)}>Prendre l’abonnement<ArrowUpRight size={16}/></button>
        </div>}
      {kind==='plugins'&&<p className="illustration-note">Les marques citées appartiennent à leurs propriétaires respectifs.</p>}
    </div>
    {blocked&&<Modal label="Abonnement requis" onClose={()=>setBlocked(null)}>
      <div className="modal-icon">{blocked.brand?<BrandLogo icon={blocked.brand}/>:<SkillsIcon size={22}/>}</div>
      <h2>Il faut prendre l’abonnement</h2>
      <p>{blocked.name} fait partie des {p.kicker}, inclus à partir de l’offre <strong>{required.name}</strong> ({required.price} € par mois).</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>setBlocked(null)}>Plus tard</button>
        <button className="primary" onClick={()=>{setBlocked(null);nav(`/abonnement#${required.id}`)}}>Prendre l’abonnement</button>
      </div>
    </Modal>}
  </section>;
}
