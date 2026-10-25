/**
 * Accès au mode Normal d’OpenMind (YCAP 1 · Normal) : inclus dès l’offre BASIC, pour tous les comptes.
 * Le mode guidé (Alex 2, valeur `alma`) reste gratuit, avec son quota propre au plan Gratuit (voir api.ts).
 * L’offre est lue côté serveur (`profiles.plan` / `plan` du fichier), jamais dans le navigateur.
 *
 * Variables d’environnement (toutes facultatives) :
 *   OPENMIND_NORMAL_UNLOCKED  comptes débloqués à la main, séparés par des virgules : adresse complète ou partie avant « @ »,
 *                             en attendant que le webhook Stripe écrive l’offre en base
 */
export type OpenMindPricing={unlocked:string[]};
/** `pricing` : le mode Normal dépend de l’offre (toujours vrai, gardé pour le navigateur) ; `priceCents` : prix de BASIC. */
export type NormalAccess={pricing:boolean,priceCents:number,unlocked:boolean,billing:boolean};

const list=(v:string)=>v.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);

export function pricingFrom(read:(key:string)=>string):OpenMindPricing{
  return {unlocked:list(read('OPENMIND_NORMAL_UNLOCKED'))};
}

/** Une entrée « wedrytheo » couvre wedrytheo@… ; une adresse complète ne couvre qu’elle-même. */
export const accountMatches=(email:string,entries:string[])=>{
  const e=email.trim().toLowerCase();
  return entries.some(a=>a.includes('@')?a===e:a===e.split('@')[0]);
};

/** Prix mensuel de BASIC, affiché dans la fenêtre qui propose l’offre. */
export const BASIC_PRICE_CENTS=200;

/** Admin (illimité), offre payante côté serveur, ou compte débloqué à la main. */
export function normalAccess(email:string,cfg:OpenMindPricing|null,who:{admin:boolean,paying:boolean}):NormalAccess{
  const unlocked=who.admin||who.paying||(!!cfg&&accountMatches(email,cfg.unlocked));
  return {pricing:true,priceCents:BASIC_PRICE_CENTS,unlocked,billing:false};
}

export const priceLabel=(cents:number)=>`${(cents/100).toFixed(cents%100?2:0).replace('.',',')} €`;
