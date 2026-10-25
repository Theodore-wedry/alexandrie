# QUANTX_TODO — questions ouvertes de QuantX V2

Notées pendant `PROMPT_QUANTX_V2.md` (25/10/2026). Rien n'est bloquant ; à trancher par Théodore.

## Graphique
- **Licence Advanced Charts à obtenir.** `charting_library/` n'est pas dans le dépôt. En attendant, le graphique tourne sur TradingView Lightweight Charts (Apache 2.0) derrière le contrat `ChartEngine` (`src/pages/quantx/chart-engine.ts`) : 49 indicateurs calculés dans le navigateur, 14 outils de dessin, 7 types de graphique. Le jour où la licence arrive, seule l'implémentation de `ChartEngine` change (datafeed `IBasicDataFeed` + `save_load_adapter` à brancher sur Supabase).
- **« La centaine d'indicateurs de TradingView »** : impossible sans Advanced Charts. 49 aujourd'hui.
- **Sauvegarde** : dessins et indicateurs gardés par utilisateur et par actif côté serveur (`layouts` dans le JSON `agent` de `quantx_portfolios`). Les onglets ouverts et l'état replié d'Herzig restent dans le navigateur (`localStorage`), donc pas synchronisés entre appareils.

## Boost (données fictives) — écarts avec le prompt, gardés volontairement
Le prompt V2 demandait un boost **coupé par défaut, limité à une liste blanche, 0,5 à 1 % par jour**. Les décisions de Théodore (CLAUDE.md, 23 et 25/10/2026) disent l'inverse et font foi :
- **Allumé pour tous les comptes par défaut** (`QUANTX_BOOST` vide ou `tous`, `non` pour couper, ou une liste de comptes). Jamais pour une offre payante.
- **5 à 10 % net par jour du capital**, pas 0,5 à 1 %. À confirmer : c'est très loin d'un rendement crédible, même étiqueté « données fictives ».
- **« Coupé si un vrai compte broker est connecté »** : sans objet aujourd'hui, seul `server/brokers/simulated.ts` existe. À ajouter le jour où un vrai connecteur arrive.
- **« Jamais dans la vidéo promo »** : la vidéo (`video-quantx/`) n'utilise pas le moteur, ses chiffres sont écrits à la main.
