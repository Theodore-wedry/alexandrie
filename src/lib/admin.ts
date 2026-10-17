import {read} from '../storage';
import {createStore, useStore} from './store';

/**
 * Version admin : compilée à part (`npm run dev:admin` / `npm run build:admin`).
 * Dans la version publique, le bouton n’existe pas et le mode admin est toujours inactif.
 * Simulation côté navigateur uniquement : le vrai contournement des quotas devra être un rôle serveur.
 */
export const ADMIN_BUILD=import.meta.env.VITE_ADMIN==='true';

export const adminStore=createStore<boolean>(ADMIN_BUILD&&read('alex-admin',false),{key:'alex-admin'});
export const isAdmin=()=>ADMIN_BUILD&&adminStore.get();
export const useAdmin=()=>ADMIN_BUILD&&useStore(adminStore);
