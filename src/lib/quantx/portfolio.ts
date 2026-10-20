import {read} from '../../storage';
import {createAccountStore, useStore} from '../store';
import {apply, fresh, type Order} from './ledger';
import type {PortfolioState, Trade} from './types';

/**
 * Service du portefeuille démo (10 000 € fictifs), gardé dans ce navigateur pour le compte connecté,
 * comme les conversations. Pour un vrai courtier, remplacer `placeOrder` par l’appel à son API.
 */
const valid=(p:PortfolioState|null):p is PortfolioState=>!!p&&p.v===1&&Array.isArray(p.positions)&&Array.isArray(p.trades)&&Number.isFinite(p.cash);
export const portfolioStore=createAccountStore<PortfolioState>({key:'alex-quantx-portfolio',delay:250},key=>{const p=read<PortfolioState|null>(key,null);return valid(p)?p:fresh(Date.now())});
export const usePortfolio=()=>useStore(portfolioStore);

/** Passe un ordre fictif au cours de l’instant ; renvoie l’ordre exécuté ou un message d’erreur lisible. */
export async function placeOrder(o:Omit<Order,'at'>):Promise<Trade>{
  const r=apply(portfolioStore.get(),{...o,at:Date.now()});
  if('error' in r)throw new Error(r.error);
  portfolioStore.set(r.state);
  return r.trade;
}
export function resetPortfolio(){portfolioStore.set(fresh(Date.now()))}
