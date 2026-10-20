/**
 * Tarifs d’OpenMind : ALMA gratuit, mode Normal payant (2 € par défaut, paiement unique).
 * La logique ne s’applique qu’aux comptes listés dans OPENMIND_PRICING_ACCOUNTS : les autres ne sont pas concernés.
 *
 * Variables d’environnement (toutes facultatives) :
 *   OPENMIND_PRICING_ACCOUNTS   comptes concernés, séparés par des virgules : adresse complète ou partie avant « @ » (défaut : wedrytheo)
 *   OPENMIND_NORMAL_PRICE_CENTS prix du mode Normal en centimes d’euro (défaut : 200)
 *   OPENMIND_NORMAL_UNLOCKED    comptes ayant déjà payé, en attendant l’enregistrement automatique par le webhook Stripe
 *   STRIPE_SECRET_KEY           clé secrète Stripe : vide = paiement fermé (aucune requête vers Stripe)
 */
export type OpenMindPricing={accounts:string[],priceCents:number,unlocked:string[],stripeKey:string};
export type NormalAccess={pricing:boolean,priceCents:number,unlocked:boolean,billing:boolean};

const list=(v:string)=>v.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);

export function pricingFrom(read:(key:string)=>string):OpenMindPricing{
  const raw=read('OPENMIND_PRICING_ACCOUNTS');
  const price=Number.parseInt(read('OPENMIND_NORMAL_PRICE_CENTS'),10);
  return {
    accounts:list(raw===''?'wedrytheo':raw),
    priceCents:Number.isFinite(price)&&price>0?price:200,
    unlocked:list(read('OPENMIND_NORMAL_UNLOCKED')),
    stripeKey:read('STRIPE_SECRET_KEY').trim(),
  };
}

/** Une entrée « wedrytheo » couvre wedrytheo@… ; une adresse complète ne couvre qu’elle-même. */
export const accountMatches=(email:string,entries:string[])=>{
  const e=email.trim().toLowerCase();
  return entries.some(a=>a.includes('@')?a===e:a===e.split('@')[0]);
};

export function normalAccess(email:string,cfg:OpenMindPricing|null):NormalAccess{
  const pricing=!!cfg&&accountMatches(email,cfg.accounts);
  return {pricing,priceCents:cfg?.priceCents??0,unlocked:!pricing||accountMatches(email,cfg!.unlocked),billing:!!cfg?.stripeKey};
}

export const priceLabel=(cents:number)=>`${(cents/100).toFixed(cents%100?2:0).replace('.',',')} €`;

/**
 * Session Stripe Checkout (paiement unique) pour débloquer le mode Normal.
 * Préparé mais inactif sans STRIPE_SECRET_KEY. Reste à brancher : le webhook `checkout.session.completed`,
 * qui doit enregistrer le compte comme débloqué (aujourd’hui : OPENMIND_NORMAL_UNLOCKED, à la main).
 */
export async function createNormalCheckout(cfg:OpenMindPricing,email:string,origin:string,fetcher:typeof fetch=fetch):Promise<string>{
  const form=new URLSearchParams({
    mode:'payment',
    'line_items[0][quantity]':'1',
    'line_items[0][price_data][currency]':'eur',
    'line_items[0][price_data][unit_amount]':String(cfg.priceCents),
    'line_items[0][price_data][product_data][name]':'OpenMind — mode Normal',
    customer_email:email,
    'metadata[product]':'openmind_normal',
    'metadata[email]':email,
    success_url:`${origin}/openmind?paiement=ok`,
    cancel_url:`${origin}/openmind?paiement=annule`,
  });
  const res=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:`Bearer ${cfg.stripeKey}`,'Content-Type':'application/x-www-form-urlencoded'},body:form});
  const data=await res.json().catch(()=>null) as {url?:string,error?:{message?:string}}|null;
  if(!res.ok||!data?.url)throw new Error(data?.error?.message??`Stripe ${res.status}`);
  return data.url;
}
