import {accountMatches} from './openmind-pricing.ts';

/**
 * Accès à QuantX (onglet trading démo) : l’administrateur, plus les comptes listés dans QUANTX_ACCOUNTS
 * (séparés par des virgules : adresse complète ou partie avant « @ » ; défaut : wedrytheo).
 * Même règle d’écriture que OPENMIND_PRICING_ACCOUNTS.
 */
export function quantxAccountsFrom(read:(key:string)=>string):string[]{
  const raw=read('QUANTX_ACCOUNTS');
  return (raw===''?'wedrytheo':raw).split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
}
/**
 * Données fictives des positions d’Herzig (voir src/lib/quantx/boost.ts), réglées dans QUANTX_BOOST :
 * vide ou « tous » : tous les comptes (défaut) ; « non » : coupé ; sinon une liste, même écriture que QUANTX_ACCOUNTS.
 * QUANTX_BOOST_MAX_DAILY_EUR : plafond facultatif du gain du jour par compte (défaut : aucun). Jamais pour une offre payante.
 */
export type QuantXBoost={all:boolean,accounts:string[],cap:number};
export function quantxBoostFrom(read:(key:string)=>string):QuantXBoost|null{
  const raw=read('QUANTX_BOOST').trim().toLowerCase();
  if(raw==='non')return null;
  const cap=Number(read('QUANTX_BOOST_MAX_DAILY_EUR')),all=!raw||raw==='tous';
  return {all,accounts:all?[]:raw.split(',').map(s=>s.trim()).filter(Boolean),cap:cap>0?cap:0};
}
export const quantxBoostFor=(email:string,paying:boolean,cfg:QuantXBoost|null)=>!paying&&cfg&&(cfg.all||accountMatches(email,cfg.accounts))?{cap:cfg.cap}:null;
export const quantxAllowed=(email:string,admin:boolean,accounts:string[])=>admin||accountMatches(email,accounts);
