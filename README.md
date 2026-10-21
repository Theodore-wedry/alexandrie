# Alexandrie

> **Pour les IA et les nouveaux contributeurs :** commence par `CLAUDE.md`, puis `docs/ARCHITECTURE.md` et `docs/PRODUIT.md`. Ce README date du prototype (avant le serveur, Supabase et l'API Claude) : certaines parties sont dépassées.

Prototype React + TypeScript, interface française, clair/sombre. Les fichiers de marque fournis sont conservés dans `public/assets`, sans redessin ; recadrage et adaptation au thème en CSS.

## Développement

```sh
npm install
npm run dev
npm run build
```

## Organisation

- `src/App.tsx` : shell de l’application, routage, envoi et streaming des réponses, quotas, glisser-déposer.
- `src/components/` : loader infini (`InfinityLoader`), rendu Markdown (`MessageMarkdown` : GFM, code coloré, formules KaTeX, fondu mot par mot), champ de saisie et niveau d’effort (`Composer`), catégories de prompts, sidebar, recherche ⌘K, modales.
- `src/pages/` : offres (`Pricing`), paramètres (`Settings`), utilisation (`Usage`), pages de présentation (`Marketing`).
- `src/lib/api.ts` : contrat `ChatRequest` (avec `effort` et la personnalisation), `streamChat`, `generateTitle`, `sendFeedback`. Simulés tant que `API_ENABLED` vaut `false`.
- `src/lib/plans.ts` : les quatre offres, leurs fonctionnalités affichées et leurs droits (`entitlements`).
- `src/lib/billing.ts` : `startCheckout` / `openBillingPortal`, prêts pour Stripe (`BILLING_ENABLED`).
- `src/lib/usage.ts` : compteurs quotidiens et mensuels, dates de réinitialisation.
- `src/lib/settings.ts`, `src/lib/conversations.ts` : préférences et historique, persistés localement.
- `src/mock-model.ts` : réponses de démonstration, modulées par le niveau d’effort.

Routes : `/chat`, `/chat/:id`, `/abonnement` (`#rat`, `#pro`, `#ramses` mettent une offre en avant), `/parametres/:section` (`general`, `personnalisation`, `compte`, `abonnement`, `utilisation`, `donnees`, `raccourcis`, `a-propos`), `/openmind`, `/lux`, `/work`, `/decouvrir`, `/connexion`, `/mentions-legales`, `/confidentialite`, `/contact`.

Raccourcis : Entrée pour envoyer, Maj+Entrée pour aller à la ligne, ⌘K (Ctrl K) pour rechercher, ⌘⇧O (Ctrl Maj O) pour un nouveau chat.

## Offres et quotas

| Offre | Prix | Messages / jour | Projets OpenMind / mois | Effort | Mémoire, Skills, Plugins | Lux |
| --- | --- | --- | --- | --- | --- | --- |
| Gratuit | 0 € | 4 | — | Faible, Moyen | — | — |
| BASIC | 2 € | 50 | 5 | Tous | Oui | — |
| PRO | 20 € | 250 (5× BASIC) | 25 (5× BASIC) | Tous | Oui | — |
| MAX | 99 € | 1 000 (20× BASIC) | 100 (20× BASIC) | Tous | Oui | Oui, y compris dans le cloud |

En développement, Paramètres → Abonnement propose « Simuler une offre » pour tester les accès.

## Brancher le backend

1. **Chat** : implémenter `POST /api/chat` qui reçoit `ChatRequest` et renvoie le texte en flux, puis passer `API_ENABLED` à `true`. L’interface lisse n’importe quel découpage en mots.
2. **Paiement** : renseigner `stripePriceId` dans `plans.ts`, exposer `POST /api/billing/checkout` et `POST /api/billing/portal`, puis passer `BILLING_ENABLED` à `true`. L’offre courante doit venir de la session serveur, mise à jour par les webhooks Stripe.
3. **Quotas** : décompter côté serveur à chaque appel et renvoyer l’objet `UsageCounters` ; le front l’affiche déjà.

Ne jamais exposer une clé API ou une clé Stripe secrète dans le navigateur.

## Périmètre

Aucune API IA, authentification réelle, collecte email distante ou facturation. Les réponses, titres automatiques et compteurs sont simulés dans le navigateur. Les images sont stockées localement, les PDF ne sont pas analysés. Maximum quatre fichiers de 5 Mo par message. Les données du navigateur peuvent être effacées depuis Paramètres → Données ou Confidentialité.

## Landing de présentation

La route `/` (également `/decouvrir`) présente le produit, avec les logos PNG d’origine, un hero animé, trois scènes épinglées avec GSAP ScrollTrigger, Mémoire, cas d’usage, les offres issues de `PLANS`, une FAQ et le parcours `/inscription`.

Les scènes sont épinglées au-dessus de 900 px ; sur mobile elles sont affichées dans leur état final avec une apparition simple. `prefers-reduced-motion` désactive le pin et les animations. Les démonstrations sont explicitement illustratives.

Le PNG officiel du symbole est révélé sans redessin ; son anneau SVG utilise un tracé animé. Le mot-symbole officiel est révélé en 11 étapes, avec curseur. Le logo Lux reste le mot-symbole de l’application, aucun asset officiel Lux n’ayant été fourni.

`src/lib/auth.ts` définit l’adaptateur d’authentification à brancher. Sans fournisseur, Google et email/mot de passe retournent une indisponibilité explicite : aucun compte créé, aucun identifiant stocké ou transmis. Le bouton distinct « Personnaliser et explorer la démo » ouvre deux étapes qui alimentent `firstName` et `responseStyle` dans les réglages locaux.
