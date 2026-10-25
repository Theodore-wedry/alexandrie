import {read, type Effort} from '../storage';
import {createAccountStore, useStore} from './store';
import {MODEL_NAMES, MODEL_VARIANTS} from './brand/models';

export type ThemePref='light'|'dark'|'system';
export type TextSize='small'|'medium'|'large';
export type Tone='neutre'|'chaleureux'|'direct';
export type Language='fr'|'en';
export type ResponseLength='courte'|'equilibree'|'detaillee';
export type ResponseLanguage='auto'|'fr'|'en';
export type MemoryItem={id:string,text:string,created:number};
export type Expertise='debutant'|'intermediaire'|'expert';
export type ModelId='aikida-1-ultra'|'aikida-1'|'aikida-1-flash';

export const MODELS:{id:ModelId,name:string,description:string}[]=[
  {id:'aikida-1-ultra',name:MODEL_VARIANTS.max,description:'Pour tes défis les plus difficiles'},
  {id:'aikida-1',name:MODEL_NAMES.main,description:'Pour le travail complexe et les tâches quotidiennes'},
  {id:'aikida-1-flash',name:MODEL_VARIANTS.flash,description:'Le plus rapide, pour les réponses simples'},
];
export const FORMATS=['Listes à puces','Tableaux','Exemples concrets','Étapes numérotées','Résumé au début','Sources et références','Schémas en texte','Emojis'];
export const EXPERTISE:{id:Expertise,label:string,text:string}[]=[
  {id:'debutant',label:'Débutant',text:'Explique simplement, sans jargon.'},
  {id:'intermediaire',label:'Intermédiaire',text:'Des explications claires, quelques termes techniques.'},
  {id:'expert',label:'Expert',text:'Va droit au technique, sans détour.'},
];
export const modelName=(id:ModelId)=>MODELS.find(m=>m.id===id)?.name??MODEL_NAMES.main;

export type Settings={
  theme:ThemePref,
  language:Language,
  textSize:TextSize,
  firstName:string,
  /** Comment Alexandrie doit t’appeler. */
  nickname:string,
  aboutMe:string,
  responseStyle:string,
  tone:Tone,
  email:string,
  avatar:string|null,
  effort:Effort,
  model:ModelId,
  /** Mode guidé d’OpenMind dans le chat (valeur `alma`, compte admin uniquement, vérifié par le serveur). */
  alma:boolean,
  /** Mémoire : « Qui es-tu ? » */
  job:string,
  interests:string,
  /** Mémoire : « Comment Alexandrie doit te répondre » */
  responseLength:ResponseLength,
  responseLanguage:ResponseLanguage,
  /** Mémoire étendue */
  city:string,
  company:string,
  sector:string,
  goals:string,
  currentProjects:string,
  tools:string,
  expertise:Expertise,
  formats:string[],
  avoid:string,
  memoryEnabled:boolean,
  /** Ce qu’Alexandrie retient, modifiable et supprimable. */
  memories:MemoryItem[],
};

export const EFFORTS:{id:Effort,label:string,description:string}[]=[
  {id:'faible',label:'Faible',description:'Réponses rapides et directes'},
  {id:'moyen',label:'Moyen',description:'Équilibre vitesse et profondeur'},
  {id:'fort',label:'Fort',description:'Réflexion approfondie, plus lent'},
];
export const effortLabel=(effort:Effort)=>EFFORTS.find(e=>e.id===effort)?.label??'Moyen';

const defaults:Settings={
  // Reprend les préférences de la version précédente si elles existent.
  theme:read<ThemePref>('alex-theme-v2','system'),
  language:'fr',
  textSize:'medium',
  firstName:read<string|null>('alex-user',null)||'',
  nickname:'',
  aboutMe:'',
  responseStyle:'',
  tone:'neutre',
  email:'',
  avatar:null,
  effort:'moyen',
  model:'aikida-1',
  alma:false,
  job:'',
  interests:'',
  responseLength:'equilibree',
  responseLanguage:'auto',
  city:'',
  company:'',
  sector:'',
  goals:'',
  currentProjects:'',
  tools:'',
  expertise:'intermediaire',
  formats:[],
  avoid:'',
  memoryEnabled:true,
  memories:[],
};

export const settingsStore=createAccountStore<Settings>({key:'alex-settings'},(key,prev)=>{
  const saved=read<Partial<Settings>|null>(key,null);
  if(saved)return {...defaults,...saved};
  // Nouveau compte sur cet appareil : profil et mémoire vides, mais on garde le thème, la langue et la taille du texte.
  return prev?{...defaults,firstName:'',theme:prev.theme,language:prev.language,textSize:prev.textSize}:defaults;
});
export const useSettings=()=>useStore(settingsStore);
export const updateSettings=(patch:Partial<Settings>)=>settingsStore.set(s=>({...s,...patch}));

export const systemTheme=()=>window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light';
export const resolveTheme=(pref:ThemePref):'light'|'dark'=>pref==='system'?systemTheme():pref;
