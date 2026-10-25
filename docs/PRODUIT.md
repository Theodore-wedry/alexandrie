# Alexandrie — le produit

Ce qu'on construit, pour qui, et les décisions déjà prises. À lire avant toute modification visible par les utilisateurs.
État au 19/10/2026.

## Vision

Une IA façon JARVIS, en français, avec un vrai univers de marque. D'abord pour Théodore et ses amis, puis ouverte à plus de monde. Projet solo, fait aussi pour le plaisir : la qualité de la direction artistique compte autant que les fonctionnalités.

Le nom du modèle affiché est une couche de marque (« YCAP 1 », se dit *why-cap*, et « Alex 2 » pour le mode guidé d'OpenMind ; noms dans `src/lib/brand/models.ts`, ids `aikida-1-*` et valeur `alma` gardés tels quels) au-dessus des modèles Claude d'Anthropic. Règle non négociable : on ne prétend jamais avoir entraîné son propre modèle ; si un utilisateur demande quel modèle tourne derrière, l'IA répond honnêtement (obligation de transparence RGPD et crédibilité).

## Les trois produits

| Nom | Ce que c'est | État |
| --- | --- | --- |
| **Alexandrie** | Le chat : réponses riches (Markdown, tableaux, code, formules), effort Faible / Moyen / Fort, catégories de prompts sous le champ, historique groupé par date avec titres auto, projets, mémoire, pièces jointes images/PDF. | En ligne (lancement visé : 17/10/2026). |
| **OpenMind** | Agent de code, interface façon Codex : conversation à gauche, aperçu / code à droite (50/50, aperçu par défaut car le public ne code pas). Questions à choix cliquables (outil `poser_question`). | Page dédiée `/openmind`. |
| ↳ **Alex 2** (ex-ALMA) | Mode guidé d'OpenMind, ouvert par défaut. Reproduit la méthode d'un professeur (HTML/CSS/PHP) suivi par des collègues débutants de Théodore : l'IA ne code pas à la place de l'élève, elle le guide étape par étape dans l'outil « MON SERVEUR », en demandant d'abord ce qui est déjà fait. Code court et simple, sans boilerplate (`<style>` + `<body>`). | Gratuit, prévu pour tous le 25/10/2026. Côté serveur : encore réservé à l'admin. |
| **Lux** | Agent qui tourne 24 h/24 sur l'ordinateur de l'utilisateur (et dans le cloud pour MAX), renommable et personnalisable. | Vitrine seulement, rien n'est branché. |

Noms inspirés de la série *Stalk* (France TV Slash). Une future version portera un nom finissant par « + » (pas encore choisi).

## Offres

| Id dans le code | Nom affiché | Prix / mois | Messages / jour | Projets OpenMind / mois | Particularités |
| --- | --- | --- | --- | --- | --- |
| `gratuit` | Gratuit | 0 € | 5 | 0 | effort Faible et Moyen |
| `rat` | BASIC | 2 € | 50 | 5 | OpenMind, mémoire, projets, skills/plugins |
| `ramses` | PRO | 20 € | 250 (5×) | 25 | file prioritaire, export, gros documents |
| `max` | MAX | 99 € | 1 000 (20×) | 100 | Lux (+ cloud), YCAP 1 Max |

OpenMind : mode guidé Alex 2 gratuit (4 requêtes par jour en Gratuit) ; mode Normal (YCAP 1) dès BASIC, pour tous les comptes, vérifié par le serveur. Tant que Stripe n'écrit pas `profiles.plan`, seuls l'admin et les comptes de `OPENMIND_NORMAL_UNLOCKED` l'ont.

## Points ouverts — à trancher par Théodore, ne pas décider seul

1. **Noms des offres.** Le code affiche BASIC / PRO / MAX ; les décisions antérieures parlaient de RAT (2 €) / PRO (20 €) / RAMSÈS (99 €). Laquelle est la bonne ?
2. **Quota gratuit.** Le code et le réglage serveur par défaut disent 5 messages/jour ; le README et des décisions antérieures disent 4.
3. **Alex 2 (ex-ALMA) ouvert à tous** avec un quota de 4 requêtes par jour en Gratuit. Attention : Alex 2 donne désormais une seule étape par message et chaque « c'est fait » consomme une requête, donc 4 requêtes ≈ 3 étapes par jour. Un quota par séance serait plus juste.
4. **Paiement.** Stripe n'est pas branché (`BILLING_ENABLED=false`) ; l'offre est encore stockée dans le navigateur ; le webhook `checkout.session.completed` qui débloquerait automatiquement OpenMind Normal reste à écrire.
5. **Promesses de la page Offres.** Certaines fonctions listées n'existent pas encore (Lux, YCAP 1 Max, stockage en Go, file prioritaire, support < 24 h). Avant d'encaisser de l'argent, soit les construire, soit les marquer « bientôt ».

## Prochaines fonctionnalités prévues

- OpenMind : interface dédiée avec tous les projets de l'utilisateur dans une barre latérale, et une fonction **Revue de code** (l'utilisateur colle son code, les corrections s'affichent à côté, avec la liste horodatée des changements, enregistrée dans l'historique).
- Recrutement : le test de connaissances IA (`/rejoindre`) sert à trouver des gens pour travailler sur Alexandrie ; résultats suivis dans Analyse.
- Vidéo de lancement d'ALMA : `video-alma/` (Remotion, thème clair, mot-symbole « ALMA. » en Manrope, point vert du logo).

## Direction artistique

- Sobre, beaucoup d'espace, clair et sombre soignés à égalité.
- Logo : symbole infini en lignes fines + mot-symbole « Alexandrie. » avec point vert. Le symbole qui tourne sur lui-même sert d'animation de chargement (`InfinityLoader`).
- Refusés par Théodore : style noir et or « premium », icônes de cadenas (on préfère une page qui explique comment débloquer), fonctionnalités gonflées ou inventées.
