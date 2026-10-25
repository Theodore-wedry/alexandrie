import {PLANS} from '../plans';
import {TIER_MINS, tierMin} from './config';

/**
 * Avantages des futurs actionnaires, cumulatifs. Rien n’est activé aujourd’hui : ils le seront à la création
 * de la société, après souscription réelle (bulletin signé, versement). Les noms d’offres viennent de plans.ts.
 */
export type Tier={min:number,title:string,perks:string[]};
export const TIERS:Tier[]=[
  {min:TIER_MINS[0],title:'1 action',perks:['Badge « Actionnaire » numéroté sur ton profil','Ton nom dans les crédits d’Alexandrie']},
  {min:TIER_MINS[1],title:'10 actions',perks:[`Offre ${PLANS.rat.name} à vie`]},
  {min:TIER_MINS[2],title:'50 actions',perks:[`1 an de ${PLANS.ramses.name} offert`,'Lux en avant-première']},
  {min:TIER_MINS[3],title:'100 actions',perks:['Badge « Fondateur »',`${PLANS.ramses.name} à vie`]},
];
/** Palier atteint pour une quantité (null : aucune action). */
export const tierOf=(qty:number)=>TIERS.find(t=>t.min===tierMin(qty))??null;
