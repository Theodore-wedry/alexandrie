import {ArrowUpRight, BarChart3, BookOpenCheck, Calendar, FileSpreadsheet, FileText, HardDrive, Layers, Mail, MessagesSquare, NotebookPen, Presentation, Puzzle, Target} from 'lucide-react';

type Item={icon:typeof Mail,name:string,text:string};
type Page={kicker:string,title:string,lead:string,items:Item[],steps:[string,string][]};

const PAGES:Record<'skills'|'plugins',Page>={
  skills:{
    kicker:'Skills',
    title:'Des compétences prêtes à l’emploi.',
    lead:'Un Skill est une méthode éprouvée qu’Alexandrie applique pour toi : la bonne structure, les bonnes questions et le bon format de rendu, sans avoir à tout réexpliquer à chaque fois.',
    items:[
      {icon:BarChart3,name:'Analyse financière',text:'Ratios clés, points de vigilance et synthèse à partir d’un bilan.'},
      {icon:Presentation,name:'Business plan',text:'Un plan complet, du marché aux prévisions, section par section.'},
      {icon:Target,name:'Étude de marché',text:'Taille du marché, concurrents, tendances et opportunités.'},
      {icon:NotebookPen,name:'Compte rendu de réunion',text:'Décisions, actions et responsables, à partir de tes notes.'},
      {icon:FileSpreadsheet,name:'Analyse de données',text:'Lecture d’un tableau, tendances et conclusions actionnables.'},
      {icon:BookOpenCheck,name:'Synthèse documentaire',text:'Les points clés d’un long document, avec les sources.'},
    ],
    steps:[['Choisis un Skill','Depuis le champ de saisie ou cette page.'],['Donne ton contexte','Un document, des chiffres ou quelques lignes.'],['Reçois un livrable','Structuré, prêt à partager ou à retravailler.']],
  },
  plugins:{
    kicker:'Plugins',
    title:'Tes outils, connectés à Alexandrie.',
    lead:'Un Plugin relie Alexandrie à un outil que tu utilises déjà. Elle peut alors retrouver un document, résumer un échange ou préparer un brouillon, avec les accès que tu autorises.',
    items:[
      {icon:HardDrive,name:'Google Drive',text:'Retrouver, lire et résumer tes documents.'},
      {icon:Layers,name:'Notion',text:'Interroger tes pages et préparer de nouvelles notes.'},
      {icon:Mail,name:'Gmail',text:'Résumer un fil d’échanges et rédiger une réponse.'},
      {icon:Calendar,name:'Google Agenda',text:'Préparer ta journée et tes rendez-vous.'},
      {icon:MessagesSquare,name:'Slack',text:'Faire le point sur une conversation d’équipe.'},
      {icon:FileText,name:'Dropbox',text:'Accéder à tes fichiers partagés.'},
    ],
    steps:[['Connecte un outil','En quelques clics, avec ton compte.'],['Choisis les accès','Lecture seule ou plus, c’est toi qui décides.'],['Demande à Alexandrie','Elle s’appuie sur tes outils pour répondre.']],
  },
};

export function ExtensionsPage({kind,nav}:{kind:'skills'|'plugins',nav:(path:string)=>void}){
  const p=PAGES[kind];
  return <section className="extensions-page">
    <div className="extensions-inner">
      <div className="extensions-hero">
        <span className="soon-pill"><Puzzle size={13} strokeWidth={1.7}/>{p.kicker} · Bientôt</span>
        <h1>{p.title}</h1>
        <p>{p.lead}</p>
      </div>
      <div className="extensions-grid">
        {p.items.map((it,i)=><article key={it.name} style={{animationDelay:`${i*40}ms`}}>
          <span className="extension-icon"><it.icon size={18} strokeWidth={1.6}/></span>
          <div><h3>{it.name}</h3><p>{it.text}</p></div>
          <span className="extension-soon">Bientôt</span>
        </article>)}
      </div>
      <h2 className="module-subtitle">Comment ça marchera</h2>
      <ol className="extensions-steps">{p.steps.map(([t,d],i)=><li key={t}><span>{String(i+1).padStart(2,'0')}</span><strong>{t}</strong><p>{d}</p></li>)}</ol>
      <div className="module-unlock">
        <div>
          <span className="section-kicker">Disponibilité</span>
          <h2>Inclus dès leur sortie avec PRO et RAMSÈS.</h2>
          <p>Les exemples ci-dessus illustrent ce qui est prévu ; la liste définitive sera annoncée au lancement.</p>
        </div>
        <button className="secondary" onClick={()=>nav('/abonnement#pro')}>Voir les offres<ArrowUpRight size={16}/></button>
      </div>
    </div>
  </section>;
}
