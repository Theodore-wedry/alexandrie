import {Logo} from '../components/Logo';
import './legal.css';

// Pages juridiques publiques : accessibles sans connexion.
export const LEGAL_ROUTES=['/mentions-legales','/confidentialite','/conditions-utilisation','/contact'];

type Block=string|{list:string[]}|{facts:[string,string][]};
const MENTIONS:{title:string,body:Block[]}[]=[
  {title:'Présentation de la plateforme',body:[
    'Alexandrie est une plateforme numérique d’intelligence artificielle généraliste, créée et développée par Théodore Wedrychowski.',
    'Elle a pour objectif de mettre à disposition de ses utilisateurs une intelligence artificielle performante, capable d’accompagner tous les usages : recherche et analyse d’informations, rédaction, création, programmation, gestion de projets et prise de décision.',
    'Alexandrie constitue un projet numérique indépendant, développé dans une démarche d’innovation et d’accessibilité aux technologies d’intelligence artificielle.',
  ]},
  {title:'Création et développement',body:[
    {facts:[['Nom de la plateforme','Alexandrie'],['Créateur','Théodore Wedrychowski'],['Conception et développement','Théodore Wedrychowski'],['Année de création','2026']]},
    'Alexandrie est une plateforme indépendante. Elle ne constitue pas le service officiel d’une autre organisation, sauf partenariat expressément établi.',
  ]},
  {title:'Infrastructure et hébergement',body:[
    'Le fonctionnement d’Alexandrie repose sur une infrastructure numérique associant différents services d’hébergement, de gestion des données et de traitement informatique.',
    'L’architecture technique de la plateforme s’appuie notamment sur les services suivants :',
    {list:['Vercel, pour le déploiement et l’hébergement de l’application.','Supabase, pour la gestion des comptes, l’authentification et le stockage des données.','Des infrastructures cloud exploitées par les prestataires techniques concernés.']},
    'Les données peuvent être hébergées ou traitées dans différentes régions géographiques, selon les configurations et les infrastructures des prestataires.',
  ]},
  {title:'Technologies d’intelligence artificielle',body:[
    'Alexandrie est un système d’intelligence artificielle conçu et développé par Théodore Wedrychowski.',
    'La plateforme repose sur une architecture logicielle permettant de mobiliser différentes technologies d’intelligence artificielle afin de proposer des réponses adaptées aux besoins des utilisateurs.',
    'Pour assurer ses capacités de traitement, de raisonnement et de génération de contenu, Alexandrie peut s’appuyer sur des modèles et des infrastructures développés par plusieurs fournisseurs technologiques, notamment :',
    {list:['Anthropic, développeur des modèles Claude.','OpenAI, développeur des modèles GPT.','DeepSeek, développeur de modèles d’intelligence artificielle.','D’autres fournisseurs technologiques compatibles avec l’architecture de la plateforme.']},
    'Ces technologies peuvent être utilisées de manière complémentaire selon la nature des demandes, les performances recherchées et les configurations techniques du service.',
    'Alexandrie constitue une application indépendante disposant de sa propre identité, de son interface et de ses mécanismes de fonctionnement. Son architecture peut néanmoins s’appuyer sur des modèles d’intelligence artificielle externes.',
    'La mention de ces fournisseurs ne constitue pas une affiliation officielle et n’implique pas que l’ensemble de leurs services soit actuellement utilisé.',
  ]},
  {title:'Utilisation du service',body:[
    'L’accès à Alexandrie est destiné à un usage personnel et professionnel.',
    'Les utilisateurs s’engagent à utiliser la plateforme de manière responsable, dans le respect des lois applicables et des règles de fonctionnement du service.',
    'Des limitations techniques, notamment concernant le nombre de requêtes autorisées, peuvent être appliquées afin de garantir une utilisation équitable des ressources.',
  ]},
  {title:'Fiabilité des réponses',body:[
    'Les réponses fournies par Alexandrie sont générées automatiquement à l’aide de technologies d’intelligence artificielle.',
    'Malgré les efforts réalisés pour proposer des informations pertinentes et fiables, certaines réponses peuvent contenir des erreurs, des approximations ou des informations incomplètes.',
    'Les utilisateurs sont invités à vérifier les informations importantes et à exercer leur esprit critique.',
    'Alexandrie constitue un outil d’assistance et ne remplace pas l’avis d’un professionnel qualifié (juridique, médical, financier ou autre).',
  ]},
  {title:'Protection des données personnelles',body:[
    'Dans le cadre de son fonctionnement, Alexandrie peut traiter certaines données nécessaires à la gestion des comptes et à la fourniture du service, notamment :',
    {list:['Le prénom et le nom, lorsqu’ils sont collectés.','L’adresse e-mail.','Les informations de connexion.','Les conversations enregistrées.','Les statistiques d’utilisation.','Les données techniques nécessaires à la sécurité et au fonctionnement de l’application.']},
    'Ces informations sont utilisées pour assurer le fonctionnement du service, gérer les comptes, appliquer les quotas, améliorer les performances et sécuriser la plateforme.',
    'L’accès aux données est limité selon les autorisations attribuées aux utilisateurs et aux administrateurs.',
    'Les modalités détaillées de traitement, les bases légales, les destinataires, les éventuels transferts internationaux et les durées de conservation sont présentés dans la politique de confidentialité.',
  ]},
  {title:'Sécurité informatique',body:[
    'Alexandrie repose sur des mécanismes d’authentification et de contrôle d’accès destinés à protéger les comptes et les informations enregistrées.',
    'L’espace administrateur est distinct de l’espace utilisateur et réservé aux personnes disposant des autorisations nécessaires.',
    'Des mesures techniques et organisationnelles sont prévues pour réduire les risques d’accès non autorisé, de perte ou de divulgation des données.',
  ]},
  {title:'Propriété intellectuelle',body:[
    'La conception originale, l’identité visuelle et les développements propres à Alexandrie sont attribués à Théodore Wedrychowski, sous réserve des droits éventuels de tiers.',
    'Les marques, logiciels, bibliothèques et technologies appartenant à des fournisseurs externes restent la propriété de leurs titulaires respectifs.',
    'Toute reproduction non autorisée des éléments protégés est soumise aux dispositions légales applicables.',
  ]},
  {title:'Disponibilité du service',body:[
    'Alexandrie est proposée dans le cadre d’un projet numérique évolutif.',
    'Certaines fonctionnalités peuvent être modifiées, temporairement interrompues ou améliorées pour des raisons techniques, de sécurité ou de maintenance.',
    'Les limitations de disponibilité ne portent pas atteinte aux droits impératifs reconnus aux utilisateurs.',
  ]},
  {title:'Évolution des mentions légales',body:[
    'Les présentes mentions légales peuvent être mises à jour afin de tenir compte de l’évolution du service, de son infrastructure technique ou des obligations réglementaires.',
    'La date de dernière mise à jour figure en tête du document.',
  ]},
  {title:'Droit applicable',body:[
    'Les présentes mentions légales sont régies par le droit français, sous réserve des dispositions impératives applicables.',
  ]},
];

const TITLES:Record<string,string>={'/mentions-legales':'Mentions légales','/confidentialite':'Politique de confidentialité','/conditions-utilisation':'Conditions d’utilisation','/contact':'Contact'};
const LINKS:[string,string][]=[['/mentions-legales','Mentions légales'],['/confidentialite','Politique de confidentialité'],['/conditions-utilisation','Conditions d’utilisation']];

function renderBlock(b:Block,i:number){
  if(typeof b==='string')return <p key={i}>{b}</p>;
  if('list' in b)return <ul key={i}>{b.list.map(x=><li key={x}>{x}</li>)}</ul>;
  return <dl key={i} className="legal-facts">{b.facts.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function LegalPage({route,nav,onClear}:{route:string,nav:(p:string)=>void,onClear:()=>void}){
  return <div className="legal-page">
    <header className="legal-header"><button onClick={()=>nav('/')} aria-label="Accueil Alexandrie"><Logo/></button><button className="back-link" onClick={()=>nav('/')}>← Retour à l’accueil</button></header>
    <main className="legal">
      <span className="legal-kicker">{route==='/contact'?'Alexandrie':'Informations juridiques'}</span>
      <h1>{route==='/mentions-legales'?'Mentions légales — Alexandrie':TITLES[route]}</h1>
      {route==='/mentions-legales'?<>
        <p className="legal-updated">Dernière mise à jour : 12 octobre 2026</p>
        <ol className="legal-sections">{MENTIONS.map((s,i)=><li key={s.title}><section><h2><span>{String(i+1).padStart(2,'0')}</span>{s.title}</h2>{s.body.map(renderBlock)}</section></li>)}</ol>
        <div className="legal-signature"><p>© 2026 — Alexandrie</p><p>Création et développement : Théodore Wedrychowski</p><p>Tous droits réservés sur les éléments originaux protégés de la plateforme.</p></div>
      </>
      :route==='/conditions-utilisation'?<>
        <p>Les conditions d’utilisation d’Alexandrie sont en cours de rédaction et seront publiées sur cette page.</p>
        <p>En attendant, les règles d’utilisation du service et les informations relatives à la fiabilité des réponses figurent dans les <button className="legal-inline-link" onClick={()=>nav('/mentions-legales')}>mentions légales</button> (sections 5 et 6).</p>
      </>
      :route==='/contact'?<p>Le canal de contact officiel sera communiqué au lancement. Aucun formulaire de contact n’est actif pour le moment.</p>
      :<><p>Ton compte (nom, adresse email) et l’historique de tes conversations sont enregistrés dans une base de données hébergée dans l’Union européenne (Paris). Ton mot de passe n’est jamais stocké en clair.</p><p>Pour générer les réponses, tes messages et les fichiers que tu joins sont transmis au fournisseur du modèle d’IA (Anthropic). Tes préférences et ta Mémoire restent dans le stockage local de ce navigateur. Depuis les Paramètres, tu peux exporter tes données ou supprimer ton compte.</p><button className="secondary" onClick={onClear}>Effacer mes données locales</button></>}
      <nav className="legal-nav" aria-label="Pages juridiques">{LINKS.filter(([p])=>p!==route).map(([p,l])=><button key={p} onClick={()=>nav(p)}>{l}</button>)}</nav>
    </main>
  </div>;
}
