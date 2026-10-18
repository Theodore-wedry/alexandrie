import {ArrowUpRight, Bug, Calculator, ClipboardList, Cloud, FilePlus2, Gamepad2, GitBranch, LayoutDashboard, Newspaper, Paintbrush, Palette, Plus, Rocket, Check, Clock, Code2, Download, Eye, FileArchive, FileImage, FileSpreadsheet, FileText, Folder, FolderTree, HardDriveDownload, LayoutTemplate, ListChecks, MessageSquareText, Moon, PenLine, Smartphone, Sparkles, Sunrise, Wand2} from 'lucide-react';
import {PLANS, type PlanId} from '../lib/plans';
import {MessageMarkdown} from '../components/MessageMarkdown';

const CODE='```tsx\n'+`import {services} from './services';

export default function Accueil() {
  return (
    <main className="page">
      <header className="hero">
        <h1>Cabinet Moreau</h1>
        <p>Conseil en stratégie pour les PME.</p>
        <a href="#contact" className="bouton">
          Prendre rendez-vous
        </a>
      </header>
      <section className="services">
        {services.map((s) => (
          <article key={s.titre}>
            <h2>{s.titre}</h2>
            <p>{s.texte}</p>
          </article>
        ))}
      </section>
    </main>
  );
}`+'\n```';

function OpenMindShowcase(){
  return <>
    <div className="om-window" aria-label="Illustration d’un projet OpenMind">
      <div className="om-bar"><i/><i/><i/><span>openmind · cabinet-moreau</span></div>
      <div className="om-panes">
        <div className="om-chat">
          <div className="om-user">Crée la page d’accueil d’un cabinet de conseil, sobre et rassurante.</div>
          <div className="om-steps">
            {['Analyse de la demande','Structure : Accueil, Services, Contact','Écriture de Accueil.tsx','Styles et responsive','Aperçu prêt'].map((t,i)=><div key={t} style={{animationDelay:`${.3+i*.45}s`}}><Check size={13}/>{t}</div>)}
          </div>
          <div className="om-files">
            <span><FolderTree size={13}/>src</span>
            <span className="active"><FileText size={12}/>Accueil.tsx</span>
            <span><FileText size={12}/>services.ts</span>
            <span><FileText size={12}/>styles.css</span>
          </div>
        </div>
        <div className="om-code"><MessageMarkdown text={CODE}/></div>
        <div className="om-preview">
          <div className="om-preview-bar"><Eye size={12}/>Aperçu</div>
          <div className="om-site">
            <strong>Cabinet Moreau</strong>
            <p>Conseil en stratégie pour les PME.</p>
            <span className="om-btn">Prendre rendez-vous</span>
            <div className="om-cards">{['Diagnostic','Stratégie','Accompagnement'].map(c=><div key={c}><b>{c}</b><i/><i/></div>)}</div>
          </div>
        </div>
      </div>
    </div>
    <p className="illustration-note">Illustration du fonctionnement prévu.</p>

    <h2 className="module-subtitle">Ton tableau de bord OpenMind</h2>
    <OpenMindDashboard/>
  </>;
}

const PROJECTS=[
  {name:'Cabinet Moreau',type:'Site vitrine',status:'Prêt',tone:'ok',progress:100,stack:['React','CSS'],when:'il y a 2 h'},
  {name:'Suivi des devis',type:'Outil interne',status:'En cours',tone:'run',progress:62,stack:['TypeScript','SQL'],when:'il y a 10 min'},
  {name:'Quiz culture G',type:'Petit jeu',status:'Exporté',tone:'done',progress:100,stack:['JavaScript'],when:'hier'},
];

function OpenMindDashboard(){
  return <div className="om-dash" aria-label="Illustration du tableau de bord OpenMind">
    <div className="om-dash-head">
      <div><strong>Tableau de bord</strong><span>Tous tes projets, au même endroit.</span></div>
      <span className="om-dash-new"><Plus size={14}/>Nouveau projet</span>
    </div>

    <div className="om-stats">
      {[
        {icon:FolderTree,v:'3',l:'Projets actifs'},
        {icon:FileText,v:'128',l:'Fichiers générés'},
        {icon:GitBranch,v:'14',l:'Versions enregistrées'},
        {icon:Eye,v:'En ligne',l:'Aperçu en direct',live:true},
      ].map(x=><div key={x.l}><x.icon size={16} strokeWidth={1.6}/><strong>{x.live&&<i className="green-dot pulse"/>}{x.v}</strong><span>{x.l}</span></div>)}
    </div>

    <div className="om-bento">
      <section className="om-tile span-7">
        <h3>Mes projets</h3>
        <div className="om-projects">
          {PROJECTS.map(p=><div key={p.name} className="om-project">
            <div className="om-project-main"><strong>{p.name}</strong><span>{p.type} · {p.when}</span></div>
            <div className="om-project-stack">{p.stack.map(t=><em key={t}>{t}</em>)}</div>
            <div className="om-project-status"><span className={`om-status ${p.tone}`}>{p.status}</span><div className="om-progress"><i style={{width:`${p.progress}%`}}/></div></div>
          </div>)}
        </div>
      </section>
      <section className="om-tile span-5">
        <h3>Historique des versions</h3>
        <ol className="om-timeline">
          {[['v4','Formulaire de contact ajouté','2 h'],['v3','Affichage mobile corrigé','5 h'],['v2','Section Services créée','hier'],['v1','Première version','hier']].map(([v,t,w])=><li key={v}><b>{v}</b><span>{t}</span><small>{w}</small></li>)}
        </ol>
      </section>
      <section className="om-tile span-7">
        <h3>Ce que tu peux créer</h3>
        <div className="om-chips">
          {[[LayoutTemplate,'Site vitrine'],[Rocket,'Landing page'],[Palette,'Portfolio'],[Newspaper,'Blog'],[ListChecks,'Outil interne'],[LayoutDashboard,'Tableau de bord'],[ClipboardList,'Formulaire'],[Calculator,'Calculateur'],[Gamepad2,'Petit jeu'],[Wand2,'Quiz interactif']].map(([I,t])=>{const Icon=I as typeof Code2;return <span key={t as string}><Icon size={14} strokeWidth={1.6}/>{t as string}</span>})}
        </div>
      </section>
      <section className="om-tile span-5">
        <h3>Langages et outils</h3>
        <div className="om-langs">{['HTML','CSS','JavaScript','TypeScript','React','Python','SQL','Node.js'].map(l=><code key={l}>{l}</code>)}</div>
      </section>
      <section className="om-tile span-12">
        <h3>En un clic</h3>
        <div className="om-actions">
          {[[Bug,'Corriger un bug'],[FilePlus2,'Ajouter une page'],[Smartphone,'Rendre responsive'],[Paintbrush,'Changer le style'],[MessageSquareText,'Expliquer le code'],[Download,'Exporter en .zip']].map(([I,t])=>{const Icon=I as typeof Code2;return <span key={t as string}><Icon size={15} strokeWidth={1.6}/>{t as string}</span>})}
        </div>
      </section>
    </div>
  </div>;
}

const SORTING=[
  {file:'facture_mars.pdf',icon:FileText,folder:'Factures'},
  {file:'contrat_bail.pdf',icon:FileText,folder:'Contrats'},
  {file:'IMG_2041.jpg',icon:FileImage,folder:'Photos'},
  {file:'devis_client.xlsx',icon:FileSpreadsheet,folder:'Tableurs'},
];

export function LuxHighlights(){
  return <>
    <div className="lux-highlights">
      <div><Clock size={18} strokeWidth={1.6}/><strong>24 h/24</strong><span>Il travaille même quand tu n’es pas là.</span></div>
      <div><Smartphone size={18} strokeWidth={1.6}/><strong>Depuis ton téléphone</strong><span>Tu lui confies une tâche, où que tu sois.</span></div>
      <div><Sparkles size={18} strokeWidth={1.6}/><strong>À ton image</strong><span>Un nom et une apparence que tu choisis.</span></div>
      <div><Cloud size={18} strokeWidth={1.6}/><strong>Dans le cloud</strong><span>Avec MAX, il continue même ordinateur éteint.</span></div>
    </div>
  </>;
}

export function LuxSortingSchema(){
  return <>
    <div className="lux-schema" aria-label="Schéma : Lux classe les fichiers dans les bons dossiers">
      <div className="lux-col">
        <span className="lux-col-title"><HardDriveDownload size={14}/>Téléchargements</span>
        {SORTING.map((s,i)=><div key={s.file} className="lux-file" style={{animationDelay:`${i*.6}s`}}><s.icon size={14}/>{s.file}</div>)}
      </div>
      <div className="lux-flow" aria-hidden="true">
        {SORTING.map((s,i)=><span key={s.file} style={{animationDelay:`${i*.6}s`}}><i/></span>)}
        <div className="lux-hub"><span className="lux-mascot"/><b>Lux</b><small>trie et renomme</small></div>
      </div>
      <div className="lux-col">
        <span className="lux-col-title"><Folder size={14}/>Documents</span>
        {SORTING.map((s,i)=><div key={s.folder} className="lux-folder" style={{animationDelay:`${.4+i*.6}s`}}><Folder size={14}/>{s.folder}<small>+1</small></div>)}
      </div>
    </div>
  </>;
}

export function LuxResponsibilities(){
  return <>
    <div className="capabilities">
      {[
        {icon:FolderTree,t:'Ranger tes fichiers',d:'Classer chaque nouveau document dans le bon dossier, au fil de l’eau.'},
        {icon:PenLine,t:'Renommer en lot',d:'Des noms clairs et datés pour des centaines de fichiers.'},
        {icon:FileText,t:'Préparer tes dossiers',d:'Administratif, banque, impôts : les bonnes pièces au bon endroit.'},
        {icon:FileSpreadsheet,t:'Tenir tes tableaux à jour',d:'Reporter chaque semaine les mêmes chiffres, sans oubli.'},
        {icon:FileArchive,t:'Sauvegarder chaque soir',d:'Copier et compresser ce qui compte avant la nuit.'},
        {icon:Sunrise,t:'Préparer ta journée',d:'Ouvrir tes fichiers et réunir ce qu’il faut avant que tu arrives.'},
      ].map(c=><article key={c.t}><c.icon size={18} strokeWidth={1.6}/><div><h3>{c.t}</h3><p>{c.d}</p></div></article>)}
    </div>
  </>;
}

export function LuxShowcase(){
  return <>
    <LuxHighlights/>
    <h2 className="module-subtitle">Exemple : ranger ton dossier Téléchargements</h2>
    <LuxSortingSchema/>
    <h2 className="module-subtitle">Exemple : une tâche confiée depuis ton téléphone</h2>
    <div className="lux-remote">
      <div className="lux-phone">
        <div className="lux-phone-notch"/>
        <div className="lux-msg me">Prépare le dossier pour mon rendez-vous à la banque demain.</div>
        <div className="lux-msg">C’est noté. Je m’en occupe sur ton ordinateur et je te préviens quand c’est prêt.</div>
      </div>
      <div className="lux-arrow" aria-hidden="true"><i/></div>
      <div className="lux-tasks">
        <span className="lux-col-title"><Moon size={14}/>Sur ton ordinateur, pendant ce temps</span>
        {['Retrouve tes 3 derniers bulletins de salaire','Exporte tes relevés de compte du trimestre','Range le tout dans Banque / RDV 10 octobre','Compresse le dossier en un seul fichier','T’envoie un résumé sur ton téléphone'].map((t,i)=><div key={t} style={{animationDelay:`${.4+i*.55}s`}}><Check size={13}/>{t}</div>)}
      </div>
    </div>
    <p className="illustration-note">Illustrations du fonctionnement prévu. Lux n’agit qu’avec les accès que tu lui donnes.</p>

    <h2 className="module-subtitle">Des responsabilités, au pluriel</h2>
    <LuxResponsibilities/>
  </>;
}

const MODULES:Record<'openmind'|'lux',{name:string,logo:string,plan:PlanId,title:string,lead:string}>={
  openmind:{name:'OpenMind',logo:'/assets/openmind.png',plan:'rat',
    title:'De l’idée à ce qui fonctionne.',
    lead:'OpenMind est l’agent de code d’Alexandrie. Tu décris ce que tu veux construire ; il écrit le code, l’affiche à côté de la conversation avec un aperçu en direct, et le fait évoluer avec toi jusqu’au projet que tu peux télécharger.'},
  lux:{name:'Lux',logo:'/assets/lux.webp',plan:'max',
    title:'Ton agent, 24 h/24.',
    lead:'Lux travaille pour toi jour et nuit. Tu lui confies une tâche depuis ton téléphone, il s’en occupe sur ton ordinateur, ou dans le cloud avec MAX : ranger, préparer, renommer, sauvegarder. Tu peux lui donner autant de responsabilités que tu veux, avec les accès que tu choisis.'},
};

export function ModulePage({kind,hasAccess,nav,onOpenAlma}:{kind:'openmind'|'lux',hasAccess:boolean,nav:(path:string)=>void,onOpenAlma?:()=>void}){
  const m=MODULES[kind];
  const plan=PLANS[m.plan];
  return <section className="module-page">
    <div className="module-inner">
      <div className={`module-logo is-${kind}`}><img src={m.logo} alt={m.name}/></div>
      <h1>{m.title}</h1>
      <p className="module-lead">{m.lead}</p>

      {hasAccess&&<div className="module-tool" role="status">
        <div className="module-tool-head"><span className="green-dot"/>Ton accès à {m.name} est actif</div>
        {kind==='openmind'&&onOpenAlma
          ?<><p>Compte administrateur : OpenMind est disponible dès maintenant en mode ALMA, dans une nouvelle conversation.</p>
            <button className="primary" onClick={onOpenAlma}>Ouvrir OpenMind (mode ALMA)<ArrowUpRight size={16}/></button></>
          :<p>{m.name} est inclus dans ton offre. Tu le retrouveras ici dès son lancement, sans autre démarche.</p>}
      </div>}

      {kind==='openmind'?<OpenMindShowcase/>:<LuxShowcase/>}

      {!hasAccess&&<div className="module-unlock">
        <div>
          <span className="section-kicker">Comment le débloquer</span>
          <h2>{m.name} est inclus {kind==='lux'?'avec l’offre MAX':'à partir de l’offre BASIC'}.</h2>
          <ul>
            <li><Check size={15}/>{kind==='lux'?'Avec':'À partir de'} l’offre {plan.name}, {plan.price} € par mois</li>
            <li><Check size={15}/>Sans engagement, change d’offre quand tu veux</li>
          </ul>
        </div>
        <button className="primary" onClick={()=>nav(`/abonnement#${m.plan}`)}>Voir l’offre {plan.name}<ArrowUpRight size={16}/></button>
      </div>}
      {hasAccess&&<p className="module-foot"><Sparkles size={14}/>Inclus dans ton offre.</p>}
    </div>
  </section>;
}
