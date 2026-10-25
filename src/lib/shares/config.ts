/**
 * Actions Alexandrie : intentions de souscription sans engagement (aucun paiement, la société n’existe pas encore).
 * Partagé par le serveur (qui calcule tout) et la page (qui affiche une estimation avant d’envoyer).
 * Prix en centimes : 1,00 € + 0,015 centime par action déjà prise, arrondi au centime (1,00 € → 1,14 €).
 */
export const TOTAL_SHARES=935;
export const BASE_PRICE_CENTS=100;
/** Pas en millièmes de centime (entier) : le calcul reste exact, même pile sur un demi-centime. */
export const PRICE_STEP_MILLI=15;
export const PRICE_STEP_CENTS=PRICE_STEP_MILLI/1000;
/** Invitations au plus : sous le seuil du « cercle restreint » (moins de 150 personnes). */
export const MAX_INVITES=150;

export const euros=(cents:number,digits=2)=>(cents/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:digits,maximumFractionDigits:digits});

/** Prix de l’action n° `taken` + 1 (0 = la première). */
export const priceCents=(taken:number)=>Math.round((BASE_PRICE_CENTS*1000+PRICE_STEP_MILLI*taken)/1000);
/** Prix de `qty` actions quand `taken` sont déjà prises : somme action par action. */
export function orderCents(taken:number,qty:number){let s=0;for(let i=taken;i<taken+qty;i++)s+=priceCents(i);return s}
/** Montant total si toutes les actions sont prises (≈ 1 000 €). */
export const GOAL_CENTS=orderCents(0,TOTAL_SHARES);
/** Objectif affiché, à l’euro inférieur (« 1 000 € ») ; la barre utilise le vrai total. */
export const GOAL_LABEL=euros(Math.floor(GOAL_CENTS/100)*100,0);

/** Seuils des paliers d’avantages (détail dans tiers.ts) ; palier atteint pour une quantité, 0 si aucun. */
export const TIER_MINS=[1,10,50,100];
export const tierMin=(qty:number)=>[...TIER_MINS].reverse().find(m=>qty>=m)??0;
