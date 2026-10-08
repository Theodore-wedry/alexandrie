# Alexandrie

Prototype React + TypeScript, interface française, sombre/clair. Les fichiers de marque fournis sont conservés dans `public/assets`, sans redessin ; recadrage et adaptation au thème en CSS.

## Développement

```sh
npm install
npm run dev
npm run build
```

## Organisation

- `src/main.tsx` : parcours, composants et état de l’interface.
- `src/style.css` : thèmes, responsive et animations accessibles.
- `src/mock-model.ts` : réponses prédéfinies, à remplacer par un appel serveur avec streaming.
- `src/storage.ts` : types et stockage local, à remplacer par une persistance authentifiée.

Routes : `/`, `/connexion`, `/chat`, `/chat/:id`, `/openmind`, `/lux`, `/mentions-legales`, `/confidentialite`, `/contact`.

Cmd/Ctrl K : nouvelle conversation. Entrée : envoyer. Maj Entrée : nouvelle ligne.

## Périmètre

Aucune API IA, authentification réelle, collecte email distante ou facturation. Les listes d’attente sont des démos explicites. Les images sont stockées localement, les PDF ne sont pas analysés. Maximum quatre fichiers de 5 Mo par message, vingt messages utilisateur par conversation de démo. Les données du navigateur peuvent être effacées depuis Confidentialité. Le prototype n’est pas une application Lux desktop.

## Suite avant lancement

Connecter un backend sécurisé pour AIKIDA 1, les comptes et les fichiers ; ajouter une base pour les conversations et listes d’attente ; mettre en place des droits de modules côté serveur (Alexandrie actif, OpenMind/Lux à venir), puis les abonnements. Remplacer les informations légales provisoires. Ne jamais exposer une clé API dans le navigateur.

## Interface révisée

L’entrée `/` mène directement au chat. La présentation initiale reste accessible sur `/decouvrir`. La navigation compacte propose Alexandrie (messages), OpenMind (code) et LUX (agent ordinateur). Le hub `/work` reste accessible depuis les offres. La page `/abonnement` présente l’offre gratuite et les futurs agents, sans tarifs inventés ni paiement.

Le sélecteur propose deux modes de démonstration AIKIDA 1 : Rapide et Réflexion. Le mode est mémorisé localement et attaché aux réponses ; les délais et le rythme de diffusion diffèrent. Il ne change pas de véritable modèle, car aucune API n’est branchée. Le thème clair est le nouveau thème initial ; le thème sombre reste disponible.
