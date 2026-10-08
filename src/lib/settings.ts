import {read, type Effort} from '../storage';
import {createStore, useStore} from './store';

export type ThemePref='light'|'dark'|'system';
export type TextSize='small'|'medium'|'large';
export type Tone='neutre'|'chaleureux'|'direct';
export type Language='fr'|'en';
export type ResponseLength='courte'|'equilibree'|'detaillee';
export type ResponseLanguage='auto'|'fr'|'en';
export type MemoryItem={id:string,text:string,created:number};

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
  /** Mémoire : « Qui es-tu ? » */
  job:string,
  interests:string,
  /** Mémoire : « Comment Alexandrie doit te répondre » */
  responseLength:ResponseLength,
  responseLanguage:ResponseLanguage,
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
  theme:read<ThemePref>('alex-theme-v2','light'),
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
  job:'',
  interests:'',
  responseLength:'equilibree',
  responseLanguage:'auto',
  memoryEnabled:true,
  memories:[],
};

export const settingsStore=createStore<Settings>({...defaults,...read<Partial<Settings>>('alex-settings',{})},{key:'alex-settings'});
export const useSettings=()=>useStore(settingsStore);
export const updateSettings=(patch:Partial<Settings>)=>settingsStore.set(s=>({...s,...patch}));

export const systemTheme=()=>window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light';
export const resolveTheme=(pref:ThemePref):'light'|'dark'=>pref==='system'?systemTheme():pref;
