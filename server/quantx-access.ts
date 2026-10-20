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
export const quantxAllowed=(email:string,admin:boolean,accounts:string[])=>admin||accountMatches(email,accounts);
