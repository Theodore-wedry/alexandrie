import {BarChart3, CreditCard, Database, Info, Keyboard, SlidersHorizontal, Sparkles, UserCircle} from 'lucide-react';

export const APP_VERSION='0.2.0';

export const SECTIONS=[
  {id:'general',label:'Général',icon:SlidersHorizontal},
  {id:'personnalisation',label:'Personnalisation',icon:Sparkles},
  {id:'compte',label:'Compte',icon:UserCircle},
  {id:'abonnement',label:'Abonnement',icon:CreditCard},
  {id:'utilisation',label:'Utilisation',icon:BarChart3},
  {id:'donnees',label:'Données',icon:Database},
  {id:'raccourcis',label:'Raccourcis clavier',icon:Keyboard},
  {id:'a-propos',label:'À propos',icon:Info},
] as const;
export type SectionId=typeof SECTIONS[number]['id'];
export const isSection=(s:string):s is SectionId=>SECTIONS.some(x=>x.id===s);
