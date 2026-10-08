import {LineChart, Briefcase, Code2, PenLine, Search, type LucideIcon} from 'lucide-react';

export type PromptItem={text:string,/** Titre de conversation associé, utilisé par la génération simulée. */title:string};
export type PromptCategory={id:string,label:string,icon:LucideIcon,prompts:PromptItem[]};

export const PROMPT_CATEGORIES:PromptCategory[]=[
  {id:'finance',label:'Économie & Finance',icon:LineChart,prompts:[
    {text:'Explique-moi simplement l’impact d’une hausse des taux directeurs sur l’économie.',title:'Impact d’une hausse des taux'},
    {text:'Analyse ce bilan et ce compte de résultat, et donne-moi les principaux ratios : ',title:'Analyse financière'},
    {text:'Compare livret A et assurance-vie.',title:'Livret A ou assurance-vie'},
    {text:'Explique-moi les ETF simplement.',title:'Les ETF simplement'},
    {text:'Comment fonctionnent les intérêts composés ? Donne-moi un exemple chiffré.',title:'Les intérêts composés'},
  ]},
  {id:'business',label:'Business & Stratégie',icon:Briefcase,prompts:[
    {text:'Aide-moi à structurer un business plan pour lancer mon activité.',title:'Structure de business plan'},
    {text:'Fais une analyse SWOT de mon projet : ',title:'Analyse SWOT'},
    {text:'Comment fixer le bon prix pour mon offre ?',title:'Fixer le prix d’une offre'},
    {text:'Prépare un pitch de 60 secondes pour présenter mon entreprise à des investisseurs.',title:'Pitch investisseurs'},
    {text:'Propose une stratégie de lancement pour un nouveau produit sur le marché français.',title:'Stratégie de lancement'},
  ]},
  {id:'code',label:'Code',icon:Code2,prompts:[
    {text:'Écris une fonction Python qui trie une liste de dictionnaires par date.',title:'Tri Python par date'},
    {text:'Écris une requête SQL pour trouver les 10 meilleurs clients par chiffre d’affaires.',title:'Top 10 clients en SQL'},
    {text:'Quelle est la différence entre let, const et var en JavaScript ?',title:'let, const et var en JavaScript'},
    {text:'Relis ce code et propose des améliorations de lisibilité et de performance : ',title:'Revue de code'},
    {text:'Aide-moi à corriger cette erreur : ',title:'Correction d’erreur'},
  ]},
  {id:'redaction',label:'Rédaction pro',icon:PenLine,prompts:[
    {text:'Rédige un email professionnel pour relancer un client qui n’a pas répondu.',title:'Relance client par email'},
    {text:'Rédige un compte rendu de réunion clair à partir de ces notes : ',title:'Compte rendu de réunion'},
    {text:'Reformule ce texte dans un ton plus professionnel : ',title:'Reformulation professionnelle'},
    {text:'Rédige une proposition commerciale pour ',title:'Proposition commerciale'},
    {text:'Écris une annonce LinkedIn pour présenter notre nouveau service.',title:'Annonce LinkedIn'},
  ]},
  {id:'analyse',label:'Analyse & Recherche',icon:Search,prompts:[
    {text:'Fais une synthèse structurée de ce document en 5 points clés : ',title:'Synthèse de document'},
    {text:'Réalise une étude de marché rapide sur ',title:'Étude de marché'},
    {text:'Compare ces trois options selon le coût, le délai et le risque : ',title:'Comparaison d’options'},
    {text:'Quelles sont les grandes tendances du secteur ',title:'Tendances sectorielles'},
    {text:'Aide-moi à interpréter ces données et à en tirer des conclusions : ',title:'Interprétation de données'},
  ]},
];
