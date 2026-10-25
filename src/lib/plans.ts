import {read, type Effort} from '../storage';
import {createAccountStore, useStore} from './store';
import {accountStore} from './account';
import {MODEL_VARIANTS, OPENMIND_MODES} from './brand/models';

export type PlanId='gratuit'|'rat'|'ramses'|'max';

export type Entitlements={
  messagesPerDay:number,
  /** 0 : OpenMind non inclus. */
  openmindProjectsPerMonth:number,
  lux:boolean,
  /** Lux exécuté dans le cloud, même ordinateur éteint. */
  luxCloud:boolean,
  luxCustomization:boolean,
  efforts:Effort[],
  memory:boolean,
  /** Projets pour organiser les conversations. */
  projects:boolean,
  /** Accès à la variante Max du modèle. */
  ultra:boolean,
  /** Stockage de fichiers, en Go. */
  storageGb:number,
  exportConversations:boolean,
  /** Skills et Plugins dès leur sortie. */
  extensions:boolean,
  /** Fichiers plus volumineux : la taille exacte sera fixée au branchement du stockage. */
  largeFiles:boolean,
  priorityQueue:boolean,
};

export type Plan={
  id:PlanId,
  name:string,
  /** Prix mensuel en euros. */
  price:number,
  tagline:string,
  /** Ce qui est affiché sur la carte : uniquement ce qui est inclus. */
  features:string[],
  highlight?:'popular'|'accent',
  /** Badge affiché sur le profil. */
  badge:string|null,
  entitlements:Entitlements,
  /** Identifiant de prix Stripe, renseigné au branchement du paiement. */
  stripePriceId:string|null,
};

// Quotas exacts, affichés dans la page Utilisation. PRO et MAX sont des multiples de BASIC.
const RAT_MESSAGES_PER_DAY=50;
const RAT_PROJECTS_PER_MONTH=5;
const ALL_EFFORTS:Effort[]=['faible','moyen','fort'];

export const PLANS:Record<PlanId,Plan>={
  gratuit:{
    id:'gratuit',name:'Gratuit',price:0,tagline:'Pour découvrir Alexandrie',badge:null,stripePriceId:null,
    features:['Alexandrie, le chat',`OpenMind en mode ${OPENMIND_MODES.alma} : 4 requêtes par jour`,'Niveaux d’effort Faible et Moyen','Réponses riches : tableaux, code, formules','Historique des conversations','Recherche dans tes conversations','Pièces jointes images et PDF'],
    entitlements:{messagesPerDay:5,openmindProjectsPerMonth:0,lux:false,luxCloud:false,luxCustomization:false,efforts:['faible','moyen'],projects:false,ultra:false,storageGb:0,memory:false,exportConversations:false,extensions:false,largeFiles:false,priorityQueue:false},
  },
  rat:{
    id:'rat',name:'BASIC',price:2,tagline:'Pour un usage quotidien',badge:'BASIC',stripePriceId:null,
    features:['Usage étendu d’Alexandrie','Accès à OpenMind',`OpenMind en mode ${OPENMIND_MODES.normal}`,'Tous les niveaux d’effort, y compris Fort','Mémoire personnalisée','Skills et Plugins','Projets pour organiser ton travail','Historique illimité','5 Go de stockage pour tes fichiers','Accès anticipé aux nouveautés'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH,lux:false,luxCloud:false,luxCustomization:false,efforts:ALL_EFFORTS,projects:true,ultra:false,storageGb:5,memory:true,exportConversations:false,extensions:true,largeFiles:false,priorityQueue:false},
  },
  ramses:{
    id:'ramses',name:'PRO',price:20,tagline:'Pour travailler sérieusement',badge:'PRO',highlight:'popular',stripePriceId:null,
    features:['Tout BASIC','5× plus d’utilisation','Plus de projets OpenMind, avec export en .zip','File prioritaire aux heures de pointe','Documents jusqu’à 500 pages','20 Go de stockage','Export des conversations','Badge PRO sur ton profil'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY*5,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH*5,lux:false,luxCloud:false,luxCustomization:false,efforts:ALL_EFFORTS,projects:true,ultra:false,storageGb:20,memory:true,exportConversations:true,extensions:true,largeFiles:true,priorityQueue:true},
  },
  max:{
    id:'max',name:'MAX',price:99,tagline:'L’expérience complète',badge:'MAX',highlight:'accent',stripePriceId:null,
    features:['Tout PRO','20× plus d’utilisation',`${MODEL_VARIANTS.max}, notre modèle le plus puissant`,'Accès à Lux, ton agent 24 h/24','Lux dans le cloud : il continue même ordinateur éteint','Tâches Lux planifiées, chaque jour ou chaque semaine','Personnalisation de Lux (nom et apparence)','100 Go de stockage','Avant-première sur les nouveaux modèles','Support direct en moins de 24 h'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY*20,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH*20,lux:true,luxCloud:true,luxCustomization:true,efforts:ALL_EFFORTS,projects:true,ultra:true,storageGb:100,memory:true,exportConversations:true,extensions:true,largeFiles:true,priorityQueue:true},
  },
};
export const PLAN_ORDER:PlanId[]=['gratuit','rat','ramses','max'];

/** Offre courante. Source de vérité future : la session serveur, mise à jour par les webhooks Stripe. */
// Offre PRO (20 €) : identifiant interne « ramses » conservé, ancien « pro » converti.
const storedPlan=(key:string)=>{const id=read<string>(key,'gratuit').replace(/^pro$/,'ramses');return id in PLANS?id as PlanId:'gratuit'};
export const planStore=createAccountStore<PlanId>({key:'alex-plan'},storedPlan);
/** L’administrateur a tous les droits (offre MAX : OpenMind, Lux…), quelle que soit l’offre enregistrée. */
export const currentPlanId=():PlanId=>accountStore.get().user?.role==='admin'?'max':planStore.get();
export const usePlan=()=>{const id=useStore(planStore);const admin=useStore(accountStore).user?.role==='admin';return PLANS[admin?'max':id]};
export const formatPrice=(price:number)=>`${price} €`;

/** Première offre qui inclut un droit donné, pour les étiquettes « BASIC », « MAX »… */
export const requiredPlan=(has:(e:Entitlements)=>boolean)=>PLANS[PLAN_ORDER.find(id=>has(PLANS[id].entitlements))??'max'];
