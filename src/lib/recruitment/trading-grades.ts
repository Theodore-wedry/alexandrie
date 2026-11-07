/**
 * Test de recrutement « Pupitre trading » (/rejoindre/trading) : les deux classes d'admission et les thèmes,
 * en un seul endroit pour que Théodore puisse les renommer en une ligne. Aucune bonne réponse ici :
 * fichier importable par le serveur comme par le navigateur.
 */
export type TradingTheme='marches'|'probas'|'options'|'risque'|'decision';

export const THEMES:{id:TradingTheme,label:string}[]=[
  {id:'marches',label:'Marchés & produits'},
  {id:'probas',label:'Mathématiques & probabilités'},
  {id:'options',label:'Options & volatilité'},
  {id:'risque',label:'Risque & microstructure'},
  {id:'decision',label:'Raisonnement & prise de risque'},
];

export const CLASS_A='Classe A — Trader';
export const CLASS_B='Classe B — Analyste quantitatif';

/** Seuils d'admission. Global et par thème sont des pourcentages (0-100), `elite` : nombre de bonnes réponses parmi les 5 coef. 4. */
const GLOBAL_A=80,MIN_THEME_A=50,ELITE_A=2;
const GLOBAL_B=65,MIN_THEME_B=40;

export type TradingVerdict={admitted:boolean,grade:'A'|'B'|null,className:string|null};

export function verdictOf(globalPct:number,themePct:Record<TradingTheme,number>,elite:number):TradingVerdict{
  const minTheme=Math.min(...THEMES.map(t=>themePct[t.id]));
  if(globalPct>=GLOBAL_A&&minTheme>=MIN_THEME_A&&elite>=ELITE_A)return {admitted:true,grade:'A',className:CLASS_A};
  if(globalPct>=GLOBAL_B&&minTheme>=MIN_THEME_B)return {admitted:true,grade:'B',className:CLASS_B};
  return {admitted:false,grade:null,className:null};
}
