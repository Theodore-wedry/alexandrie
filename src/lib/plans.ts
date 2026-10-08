import {read, type Effort} from '../storage';
import {createStore, useStore} from './store';

export type PlanId='gratuit'|'rat'|'pro'|'ramses';

export type Entitlements={
  messagesPerDay:number,
  /** 0 : OpenMind non inclus. */
  openmindProjectsPerMonth:number,
  lux:boolean,
  luxCustomization:boolean,
  efforts:Effort[],
  memory:boolean,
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

// Quotas exacts, affichés dans la page Utilisation. PRO et RAMSÈS sont des multiples de RAT.
const RAT_MESSAGES_PER_DAY=50;
const RAT_PROJECTS_PER_MONTH=5;
const ALL_EFFORTS:Effort[]=['faible','moyen','fort'];

export const PLANS:Record<PlanId,Plan>={
  gratuit:{
    id:'gratuit',name:'Gratuit',price:0,tagline:'Pour découvrir Alexandrie',badge:null,stripePriceId:null,
    features:['Alexandrie','Niveaux d’effort Faible et Moyen','Historique des conversations','Pièces jointes images et PDF'],
    entitlements:{messagesPerDay:4,openmindProjectsPerMonth:0,lux:false,luxCustomization:false,efforts:['faible','moyen'],memory:false,exportConversations:false,extensions:false,largeFiles:false,priorityQueue:false},
  },
  rat:{
    id:'rat',name:'RAT',price:2,tagline:'Pour un usage quotidien',badge:'RAT',stripePriceId:null,
    features:['Usage étendu d’Alexandrie','Accès à OpenMind','Tous les niveaux d’effort, y compris Fort','Mémoire personnalisée','Historique illimité','Accès anticipé aux nouveautés'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH,lux:false,luxCustomization:false,efforts:ALL_EFFORTS,memory:true,exportConversations:false,extensions:false,largeFiles:false,priorityQueue:false},
  },
  pro:{
    id:'pro',name:'PRO',price:20,tagline:'Pour travailler sérieusement',badge:'PRO',highlight:'popular',stripePriceId:null,
    features:['Tout RAT','5× plus d’utilisation','File prioritaire aux heures de pointe','Fichiers plus volumineux','Export des conversations','Skills et Plugins dès leur sortie'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY*5,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH*5,lux:false,luxCustomization:false,efforts:ALL_EFFORTS,memory:true,exportConversations:true,extensions:true,largeFiles:true,priorityQueue:true},
  },
  ramses:{
    id:'ramses',name:'RAMSÈS',price:99,tagline:'L’expérience complète',badge:'RAMSÈS',highlight:'accent',stripePriceId:null,
    features:['Tout PRO','20× plus d’utilisation','Accès à Lux','Personnalisation de Lux (nom et apparence)','Avant-première sur les nouveaux modèles','Support direct'],
    entitlements:{messagesPerDay:RAT_MESSAGES_PER_DAY*20,openmindProjectsPerMonth:RAT_PROJECTS_PER_MONTH*20,lux:true,luxCustomization:true,efforts:ALL_EFFORTS,memory:true,exportConversations:true,extensions:true,largeFiles:true,priorityQueue:true},
  },
};
export const PLAN_ORDER:PlanId[]=['gratuit','rat','pro','ramses'];

/** Offre courante. Source de vérité future : la session serveur, mise à jour par les webhooks Stripe. */
const storedPlan=read<string>('alex-plan','gratuit');
export const planStore=createStore<PlanId>(storedPlan in PLANS?storedPlan as PlanId:'gratuit',{key:'alex-plan'});
export const usePlan=()=>PLANS[useStore(planStore)];
export const formatPrice=(price:number)=>`${price} €`;

/** Première offre qui inclut un droit donné, pour les étiquettes « RAT », « PRO »… */
export const requiredPlan=(has:(e:Entitlements)=>boolean)=>PLANS[PLAN_ORDER.find(id=>has(PLANS[id].entitlements))??'ramses'];
