import {PLANS, type PlanId} from './plans';

/**
 * Point d’entrée du paiement. Pour brancher Stripe :
 * 1. renseigner `stripePriceId` dans `plans.ts` ;
 * 2. exposer côté serveur `POST /api/billing/checkout` (création d’une Checkout Session)
 *    et `POST /api/billing/portal` (portail client pour changer ou résilier) ;
 * 3. passer `BILLING_ENABLED` à true. Les webhooks Stripe mettent ensuite à jour l’offre en base.
 * Aucune clé Stripe secrète ne doit transiter par le navigateur.
 */
export const BILLING_ENABLED=false;

export type CheckoutResult={status:'redirect',url:string}|{status:'unavailable'}|{status:'error',message:string};

async function post(path:string,body:unknown):Promise<CheckoutResult>{
  try{
    const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!res.ok)return {status:'error',message:'Le paiement n’a pas pu démarrer. Réessaie dans un instant.'};
    const {url}=await res.json() as {url:string};
    return {status:'redirect',url};
  }catch{return {status:'error',message:'Connexion impossible au service de paiement.'}}
}

export async function startCheckout(plan:PlanId):Promise<CheckoutResult>{
  const priceId=PLANS[plan].stripePriceId;
  if(!BILLING_ENABLED||!priceId)return {status:'unavailable'};
  return post('/api/billing/checkout',{plan,priceId,successUrl:`${location.origin}/parametres/abonnement?statut=ok`,cancelUrl:`${location.origin}/abonnement`});
}

/** Changement d’offre ou résiliation pour un abonné existant. */
export async function openBillingPortal():Promise<CheckoutResult>{
  if(!BILLING_ENABLED)return {status:'unavailable'};
  return post('/api/billing/portal',{returnUrl:`${location.origin}/parametres/abonnement`});
}
