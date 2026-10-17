import {uid} from '../storage';
import {settingsStore, type Settings} from './settings';

const LENGTH={courte:'des réponses courtes',equilibree:'des réponses de longueur équilibrée',detaillee:'des réponses détaillées'};
const LANGUAGE={auto:'la langue de l’utilisateur',fr:'le français',en:'l’anglais'};
const TONE={neutre:'neutre',chaleureux:'chaleureux',direct:'direct'};

/**
 * Texte de mémoire joint à chaque message (`ChatRequest.memory`).
 * Le serveur l’insérera dans le prompt système du modèle.
 * Le profil rempli à l’accueil est toujours transmis ; les souvenirs dépendent de l’offre.
 */
export function buildMemoryContext(s:Settings,withMemories=true):string|undefined{
  if(!s.memoryEnabled)return;
  const lines=[
    s.firstName&&`Prénom : ${s.firstName}.`,
    s.nickname&&`À appeler : ${s.nickname}.`,
    s.job&&`Métier : ${s.job}.`,
    s.interests&&`Centres d’intérêt : ${s.interests}.`,
    s.city&&`Ville : ${s.city}.`,
    s.company&&`Entreprise : ${s.company}.`,
    s.sector&&`Secteur : ${s.sector}.`,
    s.goals&&`Objectifs : ${s.goals}`,
    s.currentProjects&&`Projets en cours : ${s.currentProjects}`,
    s.tools&&`Outils utilisés : ${s.tools}.`,
    `Niveau d’expertise : ${s.expertise}.`,
    s.formats.length>0&&`Formats préférés : ${s.formats.join(', ')}.`,
    s.avoid&&`À éviter : ${s.avoid}`,
    s.aboutMe&&`À savoir : ${s.aboutMe}`,
    `Préférences : ton ${TONE[s.tone]}, ${LENGTH[s.responseLength]}, en ${LANGUAGE[s.responseLanguage]}.`,
    s.responseStyle&&`Consignes de réponse : ${s.responseStyle}`,
    ...(withMemories?s.memories.map(m=>`Souvenir : ${m.text}`):[]),
  ].filter(Boolean);
  return lines.join('\n');
}

const PATTERNS=[
  /\bje (?:suis|travaille|bosse) (?:comme |en tant que |chez |dans )?[^.?!\n]{3,80}/i,
  /\bj[’']habite (?:à |en |au )[^.?!\n]{2,60}/i,
  /\bmon (?:métier|entreprise|projet|objectif) (?:est|c[’']est) [^.?!\n]{3,80}/i,
  /\bje prépare [^.?!\n]{3,80}/i,
];

/**
 * Repère dans un message les informations durables à retenir.
 * Simulation locale : le modèle s’en chargera côté serveur.
 */
export function rememberFrom(text:string):string[]{
  const s=settingsStore.get();
  const found=PATTERNS.map(re=>re.exec(text)?.[0]).filter((x):x is string=>!!x)
    .map(x=>x.trim().replace(/^je /i,'Tu ').replace(/^j[’']habite/i,'Tu habites').replace(/^mon /i,'Ton ').replace(/\bsuis\b/,'es').replace(/\btravaille\b/,'travailles').replace(/\bbosse\b/,'bosses').replace(/\bprépare\b/,'prépares'))
    .map(x=>x.charAt(0).toUpperCase()+x.slice(1)+'.')
    .filter(x=>!s.memories.some(m=>m.text.toLowerCase()===x.toLowerCase()));
  if(found.length)settingsStore.set(st=>({...st,memories:[...found.map(text=>({id:uid(),text,created:Date.now()})),...st.memories]}));
  return found;
}
