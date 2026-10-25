# TODO — questions ouvertes

Questions notées pendant le renommage YCAP 1 / Alex 2 (25/10/2026). Rien n'est bloquant, tout est à trancher par Théodore.

## Noms et modèles
- **Variantes du sélecteur** : le prompt ne parlait que de « Alex 1 → YCAP 1 ». J'ai gardé les trois variantes en les renommant **YCAP 1 Flash / YCAP 1 / YCAP 1 Max** (droits inchangés, décision du 24/10). Si tu veux un seul nom « YCAP 1 » sans sélecteur, c'est un changement produit à part.
- **Choix du modèle selon l'offre** : le prompt décrivait Gratuit → Haiku, BASIC → Haiku + quota Sonnet, PRO → Sonnet, « RAMSÈS » → Opus. Le routage existe déjà (`server/router.ts` + `server/budget.ts` : selon la question, avec des garde-fous) : non modifié, comme demandé. À noter : dans le code, `ramses` = PRO (20 €) et `max` = MAX (99 €) ; « RAMSÈS » n'est plus un nom affiché.
- **Prompt caching** : déjà actif sur le prompt système (`server/llm.ts`, `cache_control`). Rien changé.
- **Fournisseur de l'IA** : le prompt demandait que le modèle « ne mentionne pas le fournisseur ». Gardé tel quel : il ne le dit pas spontanément, mais **si on le lui demande explicitement**, il répond honnêtement qu'il s'appuie sur des modèles Claude d'Anthropic, et ne prétend jamais être entraîné par Alexandrie (règle n° 12 de `CLAUDE.md`). Le cacher quand on le demande serait mentir aux utilisateurs.

## OpenMind
- **Mode Normal fermé pour tous les comptes non admin** : la règle « YCAP 1 · Normal dès BASIC » est maintenant vérifiée par le serveur pour tout le monde. Mais Stripe n'écrit pas encore `profiles.plan` : côté serveur, tout le monde est en Gratuit. Donc aujourd'hui **personne ne peut obtenir le mode Normal** sauf l'admin et les comptes listés dans `OPENMIND_NORMAL_UNLOCKED`. À brancher : le webhook Stripe qui écrit l'offre.
- **Paiement unique de 2 €** (`/api/billing/openmind-checkout`) supprimé : il contredisait « inclus dès l'offre BASIC ».
- **Quota d'Alex 2** : une étape par message + 4 requêtes par jour ≈ 3 étapes par jour. Un quota par séance serait plus juste.
- **Mode mémorisé par projet** : gardé dans le navigateur (`localStorage`), pas synchronisé entre appareils.

## Landing et visuels
- **Promesse à corriger** : la section modèle dit « il choisit la meilleure IA et combine leurs forces » avec les logos ChatGPT, Gemini, Mistral, Llama, Perplexity. En vrai, seuls des modèles Claude sont utilisés. C'est une promesse marketing non tenue : à réécrire avant de communiquer.
- **Visuels à refaire** (pas générés par le site) : la vidéo de lancement d'ALMA (`video-alma/`, mot-symbole « ALMA. » partout). Elle pourrait devenir « ALMA devient Alex 2 ».
- **Annonce « ALMA devient Alex 2 »** : aucune bannière ALMA n'existait sur la landing, donc rien à transformer. À ajouter si tu veux l'annoncer.
- **SEO / Open Graph** : `<title>`, description et balises de partage ne citaient aucun nom de modèle : rien à changer. Aucune image `og:image` n'existe.
