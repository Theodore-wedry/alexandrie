import {randomBytes, randomUUID} from 'node:crypto';
import {MAX_INVITES, TOTAL_SHARES, BASE_PRICE_CENTS, PRICE_STEP_CENTS, orderCents, priceCents, tierMin} from '../src/lib/shares/config.ts';
import type {Store} from './store.ts';
import {SERVICE, type Supabase} from './supabase.ts';

/**
 * Actions Alexandrie (page privée /actionnaires) : intentions de souscription SANS ENGAGEMENT.
 * Aucun paiement n’existe ici : la société n’est pas créée, et une vraie souscription passera par un bulletin
 * signé et un versement sur le compte de la société (voir TODO.md). Le prix est toujours calculé par le serveur.
 * Une seule interface pour les deux modes de données (piège n° 1) : fichier JSON ou tables share_*.
 */
export type ShareIntent={id:string,userId:string,email:string,firstName:string,qty:number,amountCents:number,status:'active'|'cancelled',createdAt:number,cancelledAt?:number};
export type ShareInvite={code:string,email:string|null,usedBy:string|null,usedEmail:string|null,usedAt:number|null,createdAt:number};
export type PricePoint={at:number,taken:number,priceCents:number};
export type SharesData={intents:ShareIntent[],invites:ShareInvite[],history:PricePoint[]};

export class SharesError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}

export type SharesStore={
  /** Intentions actives (prénom, quantité, date), historique des prix. */
  snapshot:()=>Promise<{active:ShareIntent[],history:PricePoint[]}>,
  mine:(userId:string)=>Promise<ShareIntent|null>,
  /** Réserve sous verrou : jamais plus de TOTAL_SHARES, une intention active par compte, prix figé au moment de l’intention. */
  reserve:(input:{userId:string,email:string,firstName:string,qty:number},now:number)=>Promise<ShareIntent>,
  cancel:(userId:string,now:number)=>Promise<boolean>,
  all:()=>Promise<ShareIntent[]>,
  invites:{
    list:()=>Promise<ShareInvite[]>,
    add:(rows:ShareInvite[])=>Promise<void>,
    remove:(code:string)=>Promise<boolean>,
    /** Lie un code libre (ou réservé à cette adresse) au compte ; true si le compte a désormais accès. */
    claim:(code:string,userId:string,email:string,now:number)=>Promise<boolean>,
    allowed:(userId:string,email:string)=>Promise<boolean>,
  },
};

const REFUSED={
  exists:()=>new SharesError(409,'exists','Tu as déjà une réservation. Annule-la pour en faire une autre.'),
  soldOut:(left:number)=>new SharesError(409,'sold_out',left?`Il ne reste que ${left} action${left>1?'s':''}.`:'Toutes les actions ont été réservées.'),
};

/** Quantité demandée : entier de 1 à TOTAL_SHARES. */
export function cleanQty(value:unknown){
  const n=Number(value);
  if(!Number.isInteger(n)||n<1||n>TOTAL_SHARES)throw new SharesError(400,'invalid',`Choisis un nombre entier d’actions, entre 1 et ${TOTAL_SHARES}.`);
  return n;
}
/** Code d’invitation : 10 caractères lisibles (sans 0/O ni 1/I). */
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode=()=>[...randomBytes(10)].map(b=>ALPHABET[b%ALPHABET.length]).join('');
export const cleanCode=(value:unknown)=>{const s=String(value??'').trim().toUpperCase();return /^[A-Z0-9]{6,20}$/.test(s)?s:null};
const cleanEmail=(value:unknown)=>{const s=String(value??'').trim().toLowerCase();return s?/^[^\s@",()]+@[^\s@",()]+\.[^\s@",()]+$/.test(s)&&s.length<=200?s:undefined:null};
/** Prénom affiché aux autres invités : premier mot du nom, sinon « Un invité » (jamais l’adresse). */
export const firstNameOf=(name:string)=>(name.trim().split(/\s+/)[0]??'').slice(0,30)||'Un invité';

/** Invitations demandées par l’admin : 1 à 20 d’un coup, ou une seule réservée à une adresse ; jamais plus de MAX_INVITES. */
export function makeInvites(body:Record<string,unknown>,existing:number,now:number):ShareInvite[]{
  const email=cleanEmail(body.email);
  if(email===undefined)throw new SharesError(400,'invalid','Adresse email invalide.');
  const count=email?1:Number(body.count??1);
  if(!Number.isInteger(count)||count<1||count>20)throw new SharesError(400,'invalid','De 1 à 20 invitations à la fois.');
  if(existing+count>MAX_INVITES)throw new SharesError(409,'too_many',`${MAX_INVITES} invitations au plus (il en reste ${Math.max(0,MAX_INVITES-existing)}).`);
  return Array.from({length:count},()=>({code:newCode(),email,usedBy:null,usedEmail:null,usedAt:null,createdAt:now}));
}

/** Ce que voit un invité : totaux réels, historique, dernières intentions (prénom seulement), la sienne. */
export function publicState(active:ShareIntent[],history:PricePoint[],mine:ShareIntent|null){
  const taken=active.reduce((s,i)=>s+i.qty,0),raised=active.reduce((s,i)=>s+i.amountCents,0);
  return {
    total:TOTAL_SHARES,taken,remaining:Math.max(0,TOTAL_SHARES-taken),raisedCents:raised,goalCents:orderCents(0,TOTAL_SHARES),
    priceCents:priceCents(Math.min(taken,TOTAL_SHARES-1)),firstPriceCents:priceCents(0),
    history:history.slice(-400),
    feed:[...active].sort((a,b)=>b.createdAt-a.createdAt).slice(0,12).map(i=>({firstName:i.firstName,qty:i.qty,at:i.createdAt})),
    mine:mine?{qty:mine.qty,amountCents:mine.amountCents,createdAt:mine.createdAt}:null,
  };
}

/** Une cellule qui commence par = + - @ serait lue comme une formule par Excel (un prénom piégé) : on la neutralise. */
const csvCell=(v:unknown)=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[";\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
/** Export pour la future souscription (point-virgule : s’ouvre directement dans Excel en français). */
export function intentsCsv(rows:ShareIntent[]){
  const head=['Prénom','Email','Actions','Montant (€)','Statut','Palier','Date'];
  const lines=rows.map(r=>[r.firstName,r.email,r.qty,(r.amountCents/100).toFixed(2).replace('.',','),r.status==='active'?'Active':'Annulée',tierMin(r.qty)||'',new Date(r.createdAt).toISOString()]);
  return '﻿'+[head,...lines].map(l=>l.map(csvCell).join(';')).join('\r\n');
}

/* ───────── Mode fichier ───────── */

export function fileShares(store:Store):SharesStore{
  const data=()=>store.data.shares??={intents:[],invites:[],history:[]};
  const active=()=>data().intents.filter(i=>i.status==='active');
  const taken=()=>active().reduce((s,i)=>s+i.qty,0);
  const point=(now:number)=>{const t=taken();data().history.push({at:now,taken:t,priceCents:priceCents(Math.min(t,TOTAL_SHARES-1))});if(data().history.length>2000)data().history.splice(0,data().history.length-2000)};
  return {
    async snapshot(){return structuredClone({active:active(),history:data().history})},
    async mine(userId){return structuredClone(active().find(i=>i.userId===userId)??null)},
    async reserve({userId,email,firstName,qty},now){
      if(active().some(i=>i.userId===userId))throw REFUSED.exists();
      const t=taken();
      if(t+qty>TOTAL_SHARES)throw REFUSED.soldOut(TOTAL_SHARES-t);
      const intent:ShareIntent={id:randomUUID(),userId,email,firstName,qty,amountCents:orderCents(t,qty),status:'active',createdAt:now};
      data().intents.push(intent);point(now);store.save();
      return structuredClone(intent);
    },
    async cancel(userId,now){
      const i=active().find(x=>x.userId===userId);
      if(!i)return false;
      i.status='cancelled';i.cancelledAt=now;point(now);store.save();
      return true;
    },
    async all(){return structuredClone(data().intents)},
    invites:{
      async list(){return structuredClone(data().invites)},
      async add(rows){data().invites.push(...structuredClone(rows));store.save()},
      async remove(code){const before=data().invites.length;data().invites=data().invites.filter(i=>i.code!==code);store.save();return data().invites.length<before},
      async claim(code,userId,email,now){
        const inv=data().invites.find(i=>i.code===code);
        if(!inv)return false;
        if(inv.usedBy)return inv.usedBy===userId;
        if(inv.email&&inv.email!==email)return false;
        Object.assign(inv,{usedBy:userId,usedEmail:email,usedAt:now});store.save();
        return true;
      },
      async allowed(userId,email){return data().invites.some(i=>i.usedBy===userId||(i.email===email&&!i.usedBy))},
    },
  };
}

/* ───────── Mode Supabase (clé secrète ; verrou et calcul du prix dans la base) ───────── */

type IntentRow={id:string,user_id:string,email:string,first_name:string,qty:number,amount_cents:number,status:'active'|'cancelled',created_at:string,cancelled_at:string|null};
type InviteRow={code:string,email:string|null,used_by:string|null,used_email:string|null,used_at:string|null,created_at:string};
const ms=(s:string|null)=>s?new Date(s).getTime():0;
const enc=encodeURIComponent;
const fromIntent=(r:IntentRow):ShareIntent=>({id:r.id,userId:r.user_id,email:r.email,firstName:r.first_name,qty:r.qty,amountCents:Number(r.amount_cents),status:r.status,createdAt:ms(r.created_at),...(r.cancelled_at?{cancelledAt:ms(r.cancelled_at)}:{})});
const fromInvite=(r:InviteRow):ShareInvite=>({code:r.code,email:r.email,usedBy:r.used_by,usedEmail:r.used_email,usedAt:r.used_at?ms(r.used_at):null,createdAt:ms(r.created_at)});

export function supabaseShares(sb:Supabase):SharesStore{
  const sel=<T>(table:string,query:string)=>sb.rest.select<T>(table,query,SERVICE);
  return {
    async snapshot(){
      const [active,history]=await Promise.all([
        sel<IntentRow>('share_intents','select=*&status=eq.active&order=created_at.asc'),
        sel<{at:string,taken:number,price_cents:number}>('share_price_history','select=at,taken,price_cents&order=at.desc&limit=400'),
      ]);
      return {active:active.map(fromIntent),history:history.reverse().map(h=>({at:ms(h.at),taken:h.taken,priceCents:h.price_cents}))};
    },
    async mine(userId){const r=await sel<IntentRow>('share_intents',`select=*&user_id=eq.${enc(userId)}&status=eq.active`);return r[0]?fromIntent(r[0]):null},
    async reserve({userId,email,firstName,qty}){
      const r=await sb.rpc<{error?:'exists'|'sold_out',left?:number,intent?:IntentRow}>('shares_reserve',
        {p_user:userId,p_email:email,p_first_name:firstName,p_qty:qty,p_total:TOTAL_SHARES,p_base:BASE_PRICE_CENTS,p_step:PRICE_STEP_CENTS},SERVICE);
      if(r.error==='exists')throw REFUSED.exists();
      if(r.error==='sold_out')throw REFUSED.soldOut(r.left??0);
      return fromIntent(r.intent!);
    },
    async cancel(userId){return Boolean(await sb.rpc<boolean>('shares_cancel',{p_user:userId,p_total:TOTAL_SHARES,p_base:BASE_PRICE_CENTS,p_step:PRICE_STEP_CENTS},SERVICE))},
    async all(){return (await sel<IntentRow>('share_intents','select=*&order=created_at.asc')).map(fromIntent)},
    invites:{
      async list(){return (await sel<InviteRow>('share_invites','select=*&order=created_at.asc')).map(fromInvite)},
      async add(rows){await sb.rest.insert('share_invites',rows.map(r=>({code:r.code,email:r.email,created_at:new Date(r.createdAt).toISOString()})),SERVICE,{returning:false})},
      async remove(code){return (await sb.rest.delete('share_invites',`code=eq.${enc(code)}`,SERVICE)).length>0},
      async claim(code,userId,email,now){
        const [inv]=await sel<InviteRow>('share_invites',`select=*&code=eq.${enc(code)}`);
        if(!inv)return false;
        if(inv.used_by)return inv.used_by===userId;
        if(inv.email&&inv.email!==email)return false;
        // Condition « encore libre » dans la requête : deux comptes ne peuvent pas prendre le même code.
        const done=await sb.rest.update('share_invites',`code=eq.${enc(code)}&used_by=is.null`,{used_by:userId,used_email:email,used_at:new Date(now).toISOString()},SERVICE);
        return done.length>0;
      },
      async allowed(userId,email){
        // Deux filtres simples plutôt qu’un « or » : l’adresse n’entre jamais dans une expression à analyser.
        const [used,byEmail]=await Promise.all([
          sel<{code:string}>('share_invites',`select=code&used_by=eq.${enc(userId)}&limit=1`),
          sel<{code:string}>('share_invites',`select=code&email=eq.${enc(email)}&used_by=is.null&limit=1`),
        ]);
        return used.length+byEmail.length>0;
      },
    },
  };
}
