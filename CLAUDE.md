# CLAUDE.md — Alexandrie

Guide pour toute IA (Claude Code, Codex, Cursor…) qui travaille sur ce dépôt. Lis-le en entier avant de toucher au code.
Détails : `docs/ARCHITECTURE.md` (comment le code est organisé) et `docs/PRODUIT.md` (ce qu'on construit et pourquoi).
Le `README.md` date d'avant le branchement du serveur : en cas de contradiction, **ce fichier fait foi**.

## Règle obligatoire : tenir ce fichier à jour

Ce fichier est la mémoire du projet, partagée entre toutes les IA qui y travaillent (Claude Code, Codex, Cursor…). `AGENTS.md` est un lien vers lui : ne modifie que `CLAUDE.md`.
**À la fin de chaque tâche, avant de dire « c'est fini » :**

1. Si la tâche a changé quelque chose de décrit ici (structure, fichier, route, offre, quota, règle, décision de Théodore), **corrige la section concernée** pour qu'elle décrive l'état réel. Ne laisse jamais une info fausse.
2. **Ajoute une ligne en haut du « Journal »** (fin du fichier) : `AAAA-MM-JJ — ce qui a été fait · ce qui a été décidé · ce qui reste à faire`. Une ligne, deux au maximum.
3. Une décision de Théodore (« je garde X », « je ne veux plus Y ») s'écrit **dans la section concernée**, pas seulement dans le journal.

Garde le fichier lisible : pas de détail de code qui se lit dans le code, pas de doublon. Au-delà de 30 lignes de journal, résume les plus anciennes en une ligne par mois. Une simple question sans changement ne s'écrit pas.

## En bref

Alexandrie est un site d'IA grand public, en français, créé par Théodore Wedrychowski (projet solo).
- **Alexandrie** : le chat (fonction principale, en ligne).
- **OpenMind** : l'agent de code, page `/openmind`, avec le mode guidé **Alex 2** (ex-ALMA, par défaut, valeur technique `alma`) et le mode **YCAP 1 · Normal**. Interface façon ChatGPT : barre latérale repliable à gauche et conversation centrée en colonne unique (pas de panneau d'aperçu en direct, décision de Théodore, 11/11/2026).
- **Lux** : l'agent 24 h/24 sur l'ordinateur, page `/lux`. Pour l'instant une vitrine, rien n'est branché.
- **Actions Alexandrie** : page privée `/actionnaires`, sur invitation (150 au plus, liens créés dans Analyse → Actionnaires), aucun lien depuis le site, `noindex`. **Intentions sans engagement uniquement** : la société n'existe pas, aucun paiement (décision de Théodore, 25/10/2026 : version « intentions + graphique », ni « entre en bourse » ni cours de bourse, ni Stripe pour des actions). Voir le piège n° 13.
- **QuantX** : l'espace économie / trading, page `/quantx` (onglets Accueil, Portefeuille, Graphiques, Stratégies, News, et l'agent **Herzig**). **Simulation uniquement** : portefeuille fictif de 10 000 €, marchés et dépêches simulés, aucun ordre réel. Réservé pour l'instant à l'admin et aux comptes de `QUANTX_ACCOUNTS`, destiné à devenir un onglet de la version payante. Refonte en cours d'après `QuantX-pack/` (voir plus bas).

Les réponses viennent de l'API Claude (Haiku / Sonnet / Opus 5.5), choisies automatiquement par le serveur. Dans l'interface, les modèles s'appellent « YCAP 1 Flash / YCAP 1 / YCAP 1 Max » (se dit *why-cap* ; ids `aikida-1-flash` / `aikida-1` / `aikida-1-ultra`, gardés tels quels car enregistrés dans les réglages des utilisateurs). **Tous les noms affichés viennent de `src/lib/brand/models.ts`** (`MODEL_NAMES`, aussi importé par les prompts serveur) : un renommage = une ligne. YCAP 1 Flash et YCAP 1 dès Gratuit, YCAP 1 Max avec MAX (décision de Théodore, 24/10/2026 : droits inchangés ; renommage YCAP le 25/10/2026). Le chat se présente comme « YCAP 1, le modèle d’Alexandrie ». Le navigateur ne voit jamais le nom des vrais modèles ni aucune clé.

En ligne : https://alexandrie-ia.vercel.app (projet Vercel `alexandrie`). Base : Supabase (région Paris). Code : dépôt GitHub **public** https://github.com/Theodore-wedry/alexandrie (branche `main`, décision de Théodore, 09/12/2026) : rien de secret ne doit jamais y entrer. Les rendus vidéo lourds (`out/`, mp4 de `video-ycap2`) et `_to_delete/` restent en local.

## Stack

- Front : React 19 + TypeScript + Vite 6, CSS à la main (pas de Tailwind), icônes `lucide-react`, animations `gsap`, Markdown `react-markdown` + KaTeX + highlight.
- Serveur : Node 22+, **sans framework**. `server/` est branché comme plugin Vite en local (`server/claude.ts`) et regroupé en une fonction Vercel en ligne (`server/vercel.ts` → `.deploy/api/index.mjs`).
- Données : Supabase (REST/RPC appelés à la main dans `server/supabase.ts`, aucune dépendance npm) **ou**, sans les variables Supabase, un fichier JSON local `data/alexandrie.json`.
- IA : `@anthropic-ai/sdk` (`server/llm.ts`).
- Vidéo : `video-alma/` (lancement d'ALMA) et `video-quantx/` (film de lancement de QuantX, 90 s, 1920×1080 à 60 i/s, 4K via `npm run render:4k` ; version iPhone 1080×1920 via `npm run render:iphone`, composition `QuantXVertical` : même film recadré plan par plan selon `FRAMING` dans `src/vertical.ts`, légendes en gros sous l'image) sont des projets Remotion séparés, chacun avec son `package.json`. Dans `video-quantx/`, tout est calé sur `src/timeline.ts` (128 BPM, drop à 10 s) et la musique est une bande-son de travail synthétisée par `npm run music` sur les mêmes repères. `video-keynote/` (keynote Alexandrie, 56 s, `npm run render`) reprend la vidéo d’origine fournie par Théodore (`public/keynote-source.mp4`, sa musique à 120 BPM est gardée) et la remonte selon `PARTS` dans `src/Keynote.tsx` : intro + anneau des IA d’origine → coupe du zoom dans le symbole et de l’ancien titre AIKIDA → chat, question envoyée → diagramme rapide « Quelle IA est la plus intelligente ? » (ChatGPT, Claude, Gemini, DeepSeek, Mistral, Grok, Kimi, Llama, Perplexity, logos tirés de la vidéo dans `public/logos/`, Kimi en pastille « K » faute de fichier officiel ; YCAP 1 en vert les dépasse et ça éclate ; aucun chiffre) → réponse du chat → titre « YCAP 1 · Le modèle d’Alexandrie. Propulsé par les meilleures IA. » → suite d’origine. Les plans ajoutés rejouent la musique des images qui les précèdent (rythme gardé). Badge du chat et pied de page « YCAP 1 » suivis image par image (`src/track.json`). Décisions de Théodore (30/10/2026) : vrais noms des concurrents malgré le risque de publicité comparative signalé, « Propulsé par les meilleures IA » après la réponse, pas de pastilles Flash / Max, pas d’animation de symbole qui tourne ou qui vole, rythme rapide. Le film ne promet rien que la démo ne fait pas (décision de Théodore, 22/10/2026 : « Tu valides » au lieu de « Il exécute »). Théodore garde ce seul film (22/10/2026) : le film blanc de 60 s a été essayé puis supprimé à sa demande. Herzig = **la vidéo de rotation du symbole d'Alexandrie** fournie par Théodore (`public/brand/symbole-rotation.mp4`, composant `SymbolSpin`, blanc sur noir, jamais redessinée) à la place de l'orbe verte ; fin = « QuantX. » seul et en grand (plus d'emblème X, jugé moche), la date en très grand, puis 6 s de plan final avec le symbole qui tourne, s'arrête et repart au-dessus de « QuantX. » et de la date. Pas de « Un trader à domicile » : remplacé par de gros chiffres (le premier : « Une IA qui investit ton argent, avec toi ») ; des notifications dans les plans de la visite. Au début, la courbe écrit « QuantX. » (logo HD `public/brand/quantx-logo-hd.png`, lettres blanches, point vert) au lieu d'un X ; « QuantX. » de fin en HD (`HDWordmark`). Plans ajoutés aussi : l'indicateur qui se construit (code, couches, test sur l'historique, scanner), « Il t'explique tout », « Tu choisis avec lui comment gérer ton argent » (profils, 300 €/mois, perte max, il demande avant chaque achat), comptes reliés avec les vrais logos (Revolut, N26, Trade Republic, IBKR, Coinbase, Binance). Les plans Accueil et Stratégies reprennent la vraie mise en page de l'appli (captures de Théodore du 22/10/2026, palette de l'appli : hausse `#3DD68C`, baisse `#FF7A7A`) ; montants « appli pro » (portefeuille démo affiché à 48 362,57 €, versements de 500 à 1 000 €) ; l'indicateur a un canal, des zones, un oscillateur, des signaux notés et un panneau de lecture. Plans ajoutés (`NEW` dans `src/timeline.ts`, `toNew`/`toOrig` font la correspondance avec les repères d'origine) : Portefeuille, Graphique (tous les outils), Stratégies, et un exemple « 3 h 12 » (Herzig veille 24 h/24) puis le téléphone (on lui parle à la voix, il propose, tu valides). Pas encore versionnés.

## Commandes

```sh
npm install
npm start              # site sur http://localhost:5179 + admin sur http://localhost:5181/chat
npm run dev            # site seul (5173 par défaut)
npm run dev:admin      # version admin seule, /api renvoyé vers 5179
npm test               # tests serveur (node --test, 169 tests, sans appeler l'API)
npx tsc -b             # vérification des types du front
npm run build          # tsc + build Vite dans dist/
npm run deploy:vercel            # build + déploiement de test (Preview)
npm run deploy:vercel -- --prod  # mise en production
npm run vercel:env     # copie les variables de .env.local vers Vercel (Production)
npm run admin:password # écrit ADMIN_EMAIL + ADMIN_PASSWORD_HASH dans .env.local
npm run personal:code  # génère le code de double authentification (comptes theowedry / wedrytheo)
```

Configurations de lancement prêtes dans `.claude/launch.json` (ports 5179, 5181, 5183 mock, 5185 sans Supabase).

## Avant de dire « c'est fini »

1. `npm test` passe (182/182 au 07/11/2026).
2. `npx tsc -b` ne renvoie aucune erreur.
3. Tu as ouvert la page modifiée dans le navigateur (`npm start`) en clair **et** en sombre, et en largeur mobile si c'est de l'UI.
4. Si tu as touché aux données : la fonctionnalité marche dans **les deux modes** (voir piège n° 1).
5. Tu n'as pas déployé en production sans que Théodore l'ait demandé.

## Pièges à connaître (lis-les)

1. **Deux modes de données, deux chemins de code.** Dans `server/api.ts`, `handleDb()` sert le mode Supabase et `handle()` le mode fichier JSON. Même chose pour l'admin : `server/admin-supabase.ts` vs `server/admin.ts`. Toute nouvelle route ou règle doit exister dans les deux, ou être explicitement réservée à un mode.
2. **Deux points d'entrée serveur.** Toute nouvelle dépendance injectée (`createApi({...})`, nouvelle variable d'env, nouveau module) se branche dans `server/claude.ts` **et** dans `server/vercel.ts`. Sinon ça marche en local et casse en ligne.
3. **Quotas et budget côté serveur uniquement.** En mode Supabase, la RPC `ai_begin` réserve le pire coût dans une transaction, `ai_finish` enregistre le coût réel (remboursement si échec avant tout texte). Ne jamais faire confiance à un compteur venu du navigateur.
4. **L'offre (abonnement) est encore stockée dans le navigateur** (`planStore` dans `src/lib/plans.ts`), Stripe n'est pas branché (`BILLING_ENABLED=false` dans `src/lib/billing.ts`). Ce n'est pas une protection : ne t'appuie pas dessus pour un droit qui coûte de l'argent.
5. **Identifiants d'offre trompeurs.** Dans le code : `gratuit` = Gratuit, `rat` = BASIC (2 €), `ramses` = PRO (20 €), `max` = MAX (99 €). Ne renomme pas les identifiants (données déjà enregistrées chez les utilisateurs) ; change seulement `name`/`badge`.
6. **Alex 2 (mode guidé, valeur `alma`) est ouvert à tous, avec un quota propre au plan Gratuit** : 4 requêtes par jour (Alex 2 + revues de code), compteur `daily_usage.openmind_used` réservé par `ai_begin` (`p_kind` `alma` / `review`), `day.openmind` en mode fichier. **YCAP 1 · Normal est inclus dès BASIC, pour tous les comptes** (décision de Théodore, 25/10/2026) : `server/openmind-pricing.ts` l'ouvre à l'admin (illimité), à une offre payante lue côté serveur, ou aux comptes de `OPENMIND_NORMAL_UNLOCKED` ; sinon 402 avant tout appel au modèle, et le navigateur propose l'offre BASIC dans une fenêtre. L'offre côté serveur est `profiles.plan` (`gratuit` par défaut, jamais écrite par le navigateur) : tant que Stripe n'écrit pas cette colonne, tout le monde est en Gratuit côté serveur, donc personne d'autre que l'admin et les comptes débloqués n'a le mode Normal. Plus de liste `OPENMIND_PRICING_ACCOUNTS` ni de paiement unique de 2 €.
7. **Version admin = build séparé.** `VITE_ADMIN=true` active le bouton admin dans l'interface. Le vrai contrôle est le rôle `admin` côté serveur (`requireAdmin`), jamais `VITE_ADMIN`.
8. **Secrets.** Toutes les clés sont lues par le serveur. Ne jamais préfixer une clé par `VITE_` (Vite l'enverrait dans le code public). Ne jamais afficher, copier ou committer `.env.local`. `data/`, `.deploy/`, `dist*/` sont ignorés par git.
9. **Migrations Supabase.** Nouvelle migration = nouveau fichier `supabase/migrations/AAAAMMJJHHMMSS_nom.sql`. Ne modifie jamais une migration existante (elles sont déjà appliquées en production). Pense à la RLS et à `supabase/tests/security_test.sql`.
10. **QuantX ne passe jamais d'ordre réel.** Stop loss / take profit (`QxBracket`, `runBrackets` dans `server/quantx-model.ts`) : vérifiés par le serveur à chaque lecture (pas de 5 min, 30 jours au plus), vente démo de toute la position manuelle ; en mode Supabase ils sont rangés dans le JSON `agent` de `quantx_portfolios` (aucune colonne de plus). Les connecteurs de comptes (`server/brokers/`) sont en **lecture seule** par conception : l'interface `BrokerProvider` n'a aucune méthode pour passer un ordre ou déplacer de l'argent, et ne doit jamais en avoir. Aujourd'hui seul `simulated.ts` existe (soldes de démo, aucun identifiant demandé). Les prix des ordres démo sont calculés par le serveur (`server/quantx-model.ts`), jamais repris du navigateur. Dans les prompts (`server/quantx-prompt.ts`) : l'IA explique, le code calcule ; elle n'invente aucun chiffre, ne dit jamais « achète maintenant » ni « gain garanti », et ne donne pas de conseil en investissement personnalisé. Toute page QuantX garde la mention « Version test · pas un conseil en investissement ». **Données fictives** (`src/lib/quantx/boost.ts`, décision de Théodore, 23/10/2026) : par défaut pour tous les comptes (`QUANTX_BOOST` vide ou `tous` ; `non` : coupé ; ou une liste de comptes), toutes les positions (Herzig, stratégies, ordres manuels) gagnent 5 à 10 % par jour du capital investi (10 000 € → 500 à 1 000 € par jour ; plafond facultatif `QUANTX_BOOST_MAX_DAILY_EUR`, aucun par défaut), en rouge les 10 premières secondes, sans sortie sur stop loss ; jamais pour une offre payante (`plan` ≠ `gratuit`) ; `portfolio.boost` est posé par le serveur à chaque lecture, jamais enregistré ni accepté du navigateur ; le Portefeuille et Herzig affichent alors « données fictives » (étiquette à garder).
11. **Accès QuantX côté serveur.** `server/quantx-access.ts` : admin + comptes de `QUANTX_ACCOUNTS` (même écriture que `OPENMIND_PRICING_ACCOUNTS`, défaut `wedrytheo`). Le front (`src/lib/quantx/access.ts`) ne fait que demander `/api/quantx/access` ; un compte refusé qui ouvre `/quantx` est renvoyé vers `/chat`. Les modes `quantx-ask` / `quantx-rules` sont refusés par le serveur avant toute réservation de quota.
12. **Identité du modèle.** Tous les prompts système (chat, OpenMind/ALMA/revue, QuantX, Herzig) reçoivent `CREATOR_PROMPT` (`server/creator.ts`) : Alexandrie, OpenMind, ALMA, QuantX, Herzig et Lux ont été créés par Théodore Wedrychowski (décision de Théodore, 22/10/2026). Le prompt du chat (`BASE_PROMPT` dans `server/api.ts`) dit aussi, **si on le demande explicitement**, qu'elle s'appuie sur des modèles Claude d'Anthropic. Garde cette honnêteté : ne fais jamais affirmer à l'IA qu'elle est un modèle entraîné maison. (Le 25/10/2026, une consigne demandait qu'elle « ne mentionne pas le fournisseur » : gardé seulement au sens « pas spontanément ».)

13. **Actions Alexandrie : jamais de paiement ni de « bourse ».** `server/shares.ts` (fichier + tables `share_*`) : le serveur calcule le prix (1,00 € + 0,015 centime par action prise, `src/lib/shares/config.ts`, même formule dans la RPC `shares_reserve`), 935 actions au plus sous verrou, une intention active par compte, prix figé, annulable. Accès : admin, invitation utilisée (`/actionnaires?invite=CODE`) ou invitation réservée à l'adresse du compte. Les autres invités ne voient que des prénoms. Paliers d'avantages dans `src/lib/shares/tiers.ts`, **non activés** (à la création de la société). Une vraie souscription passera par un bulletin signé et un versement à la société (questions dans `TODO.md`), pas par l'appli.

## Conventions de code

- **Tout est en français** : interface, commentaires, messages d'erreur, noms de routes (`/parametres`, `/abonnement`, `/rejoindre`…), messages de commit.
- Typographie française dans les textes affichés : apostrophe `’`, espace avant `: ; ? !`, guillemets « ».
- Le tutoiement est la règle dans l'interface et dans les réponses de l'IA.
- Style TypeScript compact, déjà présent partout : peu d'espaces, fonctions courtes, une ligne de commentaire `/** … */` qui explique le **pourquoi**. Suis le style du fichier que tu modifies, ne reformate pas un fichier entier.
- Pas de nouvelle dépendance sans raison forte (le serveur n'en a qu'une : le SDK Anthropic).
- Erreurs serveur : `throw new HttpError(status, 'code', 'Message lisible par l’utilisateur.')`.
- Tests : à côté du fichier, `server/xxx.test.ts`, avec `node:test`. Le client LLM est injecté : les tests n'appellent jamais l'API.
- **Exception QuantX** : l’onglet est toujours en sombre (appli de trading), avec sa propre palette `--qx-*` dans `src/pages/quantx/quantx.css`. Aucun emoji dans QuantX. Les positions d’Herzig sont toujours en démo : aucune route ne parle à un courtier (`BrokerProvider` est en lecture seule).
- Couleurs et thèmes : variables CSS dans `src/style.css` (`--bg`, `--surface`, `--text`, `--muted`, `--accent`…), redéfinies pour le clair et le sombre. Accent vert : `#1f7a47` en clair, `#3ccf7a` en sombre. Utilise les variables, jamais une couleur en dur. Polices : Geist (interface), Geist Mono (code), Manrope 600 (mot-symbole « Alexandrie. »). Les logos dans `public/assets/` sont les fichiers officiels : ne les redessine pas.
- Commits : `Zone : ce qui change` (ex. `OpenMind : ALMA par défaut, photos…`).

## Travailler avec Théodore

- Il code peu et découvre le terminal : explique en une phrase ce que fait une commande avant de la lancer, et montre l'erreur brute quand ça casse au lieu de la contourner en silence.
- Il veut un avis franc : si une demande est fragile (sécurité, coût API, promesse marketing non tenue), dis-le et propose mieux.
- Pour une décision produit ambiguë (prix, quota, nom), demande plutôt que deviner.

## Où trouver quoi (raccourci)

| Je veux changer… | Fichier |
| --- | --- |
| Le prompt système du chat | `server/api.ts` (`BASE_PROMPT`, `systemPrompt`) |
| Les noms de modèles affichés (YCAP 1, Alex 2) | `src/lib/brand/models.ts` |
| Le prompt OpenMind / Alex 2 | `server/alma-prompt.ts` |
| Le choix Haiku/Sonnet/Opus | `server/router.ts` (classement) + `server/budget.ts` (garde-fous) |
| Modèles, tarifs, réglages par défaut | `server/config.ts` |
| Les offres affichées et leurs droits | `src/lib/plans.ts` |
| Le routage des pages | `src/App.tsx` (routeur maison sur `location.pathname`) |
| Le champ de saisie, l'effort Faible/Moyen/Fort | `src/components/Composer.tsx` |
| L'appel au chat côté navigateur | `src/lib/api.ts` (`streamChat`) |
| La landing | `src/pages/Landing.tsx`, `LandingParts.tsx`, `landing-v2.css` |
| OpenMind (interface `/openmind`, projets, revue de code) | `src/pages/openmind/OpenMindApp.tsx`, `src/pages/OpenMind.tsx` (conversation), `src/pages/openmind/ReviewView.tsx`, `src/lib/openmind-workspace.ts` (projets + synchro), `src/lib/review.ts`, `server/review-prompt.ts`, `server/openmind-workspace.ts` |
| L'espace admin « Analyse » | `src/admin/*` + `server/admin.ts` / `server/admin-supabase.ts` |
| QuantX (`/quantx` : Accueil, Portefeuille, Graphiques, Stratégies, News, Herzig, Inscription) | `src/pages/quantx/*` (logos : `AssetLogo` dans `ui.tsx`), données `src/lib/quantx/marketData.ts`, état `src/lib/quantx/qx-client.ts`, serveur `server/quantx-model.ts` (règles, ordres démo), `server/quantx-store.ts` (fichier + Supabase), `server/herzig.ts` (prompt, outils), `server/brokers/` (lecture seule) |
| Les actions Alexandrie (`/actionnaires`, intentions sans engagement) | `src/pages/Shares.tsx`, `shares.css`, `src/lib/shares/` (prix, paliers), `server/shares.ts`, `src/admin/shares.tsx`, migration `20261025120000_shares.sql` |
| Le recrutement (`/rejoindre` : choix Test IA / Test trader / Pupitre trading ; `/recrutement/trader?invite=CODE`) | `src/pages/Recruit.tsx` (Test IA + Test trader), `server/recruitment.ts` (moteur commun, chrono serveur), `server/recruitment-trader.ts` (7 questions, Q1/Q2 tirées au hasard, barèmes), migration `20261106120000_recruitment_trader.sql` |
| Pupitre trading (`/rejoindre/trading`, 20 QCM, moteur séparé) | `src/pages/TradingTest.tsx` (+ `trading-results.css`), `server/trading-test.ts` (questions, mélange, barème, routes), `src/lib/recruitment/trading-grades.ts` (classes et seuils), admin `src/admin/trading.tsx`, migration `20261107100000_trading_test.sql` |
| La base de données | `supabase/migrations/`, `server/supabase-store.ts`, `docs/SUPABASE.md` |
| QuantX : écrans | `src/pages/quantx/` (`QuantX.tsx`, `Markets.tsx`, `Portfolio.tsx`, `Strategies.tsx`, `Agent.tsx`, `QuantXHeader.tsx`, `quantx.css`) |
| QuantX : moteur (marchés simulés, indicateurs, stratégies, backtest, agent, portefeuille) | `src/lib/quantx/` (`mock/sim.ts`, `indicators.ts`, `strategies.ts`, `backtest.ts`, `agent-engine.ts`, `ledger.ts`, `calendar.ts`) — tests : `src/lib/quantx/quantx.test.ts` |
| QuantX : règles serveur, accès, prompts, comptes reliés | `server/quantx-model.ts`, `server/quantx-access.ts`, `server/quantx-prompt.ts`, `server/brokers/` |
| Le film de lancement QuantX | `video-quantx/src/timeline.ts` (repères au beat), `src/shots/*` (un fichier par plan), `scripts/music.mjs` (bande-son) |
| QuantX : la refonte demandée (maquettes, logos, DA) | `QuantX-pack/PROMPT_CLAUDE_CODE.md`, `QuantX-pack/maquettes/`, `QuantX-pack/logos/` |

## QuantX — DA propre à l'onglet

QuantX a sa propre direction artistique (détail complet dans `QuantX-pack/PROMPT_CLAUDE_CODE.md`, qui fait foi pour la refonte) : inspiration néobanque type Revolut, fond sombre `#0B0B0C`, cartes `#161618` très arrondies (24 px), police Geist avec chiffres tabulaires, hausse `#3DD68C` / baisse `#FF7A7A`. Marque « QuantX » + point vert, comme « Alexandrie. ». **Logos ronds réels des actifs et des applis partout**, via un seul composant `<AssetLogo/>` (fichiers dans `public/logos/assets/`, table `LOCAL` de `src/lib/quantx/logos.ts` : SVG fournis + PNG d’icônes officielles pour TTE, SAN, BNP, LLY, MC, OR, JPM, CW8 ; `LOGO_DEV_KEY` n’est pas configurée). **Jamais d'emoji, pas d'étincelles, pas de dégradés.** Ne touche pas aux autres onglets en travaillant sur QuantX, sauf pour la navigation.

Décisions de Théodore (21/10/2026) : pas de bandeau « Le point de Herzig » sur l’Accueil ; ordre de l’Accueil = Marchés → colonne principale (Actifs, liste « Populaires » par défaut : BTC, NVDA, TSLA… puis Carte du marché juste dessous) | colonne droite (Pourquoi ça bouge, Crée ton indicateur, À venir) → « Ce qui monte le plus » tout en bas ; Portefeuille = Ajouter / Retirer de l’argent fictif (route `POST /api/quantx/cash`, versement positif ou négatif dans `deposits`, aucun paiement) avec de vrais logos de paiement (`public/logos/pay/` : Visa •••• 222, Mastercard •••• 4821, Apple Pay, Google Pay ; retrait vers une carte seulement) ; acheter (vert) / vendre (rouge) se fait uniquement depuis Graphiques, sur l’actif affiché (pas de liste d’actifs), avec stop loss / take profit facultatifs ; les niveaux de la position (achat pointillé, stop loss rouge, take profit vert) sont tracés sur le graphique ; Graphiques a des onglets façon navigateur (+ pour ouvrir un autre actif, 8 au plus, gardés dans le navigateur) ; le vert de la barre du graphique est réservé à Acheter ; Graphiques arrive propre, sans indicateur affiché (rien n’est gardé d’une visite à l’autre, décision du 23/10/2026), « Voir en grand » met le graphique en plein écran (Échap pour revenir), « Recentrer » est un bouton à part ; le montant d’Ajouter / Retirer s’écrit avec des espaces entre les milliers ; Portefeuille compact (valeur + actions + courbe dans une carte) ; Graphiques, Stratégies et Herzig tiennent dans l’écran (classe `fit`, seules conversations et listes défilent) ; Herzig commence par 4 questions une par une (prénom/nom, applis avec logos, montant, travail).

Décisions de Théodore (04/11/2026) : onglet **News** (`/quantx/news`, `News.tsx`) : **vraies actualités Marketaux** choisies par Théodore (`server/quantx-news.ts`, route `GET /api/quantx/news`, clé `MARKETAUX_API_KEY` côté serveur seulement, articles en français qui citent un actif du catalogue, une requête toutes les 5 min pour tous, gardées en mémoire, extrait de la source + lien « Lire l’article ») ; sans clé ou si l’API ne répond pas : dépêches simulées de `src/lib/quantx/news.ts` (marquées « Fictif »). Les cours restent simulés (sauf cryptos) : une vraie news peut contredire la variation affichée. L’Accueil (« Pourquoi ça bouge ») reste sur les dépêches simulées, filtres Tout / Mon portefeuille / classes d’actifs (`classOf`), détail avec résumé et « Voir le graphique ». Sur Graphiques, **le panneau d’Herzig est toujours fermé en arrivant** (graphique pleine largeur) ; il s’ouvre par un bouton flottant avec infobulle, dont le halo vert pulse jusqu’à la première ouverture, retenue par le serveur (`seen`, route `POST /api/quantx/seen`, rangé dans le JSON de l’agent en mode Supabase ; navigateur en secours).

## Recrutement — test trader

Même moteur et mêmes tables que le test IA (`test` = `ia` | `trader`) : chrono par question vérifié par le serveur (60 s, 120 s pour Q6-Q7), pas de retour en arrière, Q1-Q5 corrigées par le code (Q1/Q2 tirées au hasard pour chaque candidat, `variant`), Q6-Q7 notées /25 par le modèle avec les grilles. Total /100 : ≥ 70 entretien (`admitted`), 50-69 à discuter (`discuss`), < 50 non. Une tentative par email et par test, et une tentative publique par IP (empreinte `ip_hash`) ; un lien d’invitation (`recruitment_invites`, routes `/api/admin/recrutement/invitations`) passe outre l’IP. Collages mesurés sans être bloqués, temps avant la première frappe enregistré. Vouvoiement. **Décision de Théodore (06/11/2026) : le candidat voit son résultat à la fin** (score /100 et verdict, jamais les bonnes réponses).

## Recrutement — Pupitre trading

Test complémentaire du Test trader existant, demandé pour filtrer plus sérieusement (`/rejoindre/trading`, lien « Pupitre
trading » sur `/rejoindre`) : **moteur entièrement séparé** (`server/trading-test.ts`, table dédiée `trading_test_attempts`)
plutôt qu'une réutilisation de `recruitment_candidates`/`recruitment_answers`, pensées pour un barème noté par l'IA question
par question — le Pupitre trading est déterministe (20 QCM, aucun appel au modèle). Ne casse pas et ne remplace pas le Test
trader existant : les deux coexistent, choisis depuis `/rejoindre`.

- **20 questions à choix unique**, 5 thèmes (`marches`, `probas`, `options`, `risque`, `decision`) × 4 questions de
  difficulté croissante (coef. 1 à 4), 10 points par thème, 50 au total. Propositions mélangées par le serveur avec une
  graine propre à la tentative (`seed`, jamais envoyée au navigateur) ; les bonnes réponses et explications restent dans
  `server/trading-test.ts`.
- **Chrono global de 25 minutes** (pas par question), vérifié par le serveur ; une soumission arrivée plus d'une minute
  après la fin est refusée (`410`) plutôt que pénalisée — choisi car plus simple à garantir sans quota serveur dédié.
- **Verdict et classes** dans `src/lib/recruitment/trading-grades.ts` (seul endroit à modifier pour les renommer) :
  Classe A — Trader (global ≥ 80 %, chaque thème ≥ 50 %, ≥ 2 bonnes réponses parmi les 5 coef. 4) ou Classe B — Analyste
  quantitatif (global ≥ 65 %, chaque thème ≥ 40 %) ; sinon non admis, avec un délai de 90 jours avant de repasser (comparé
  à la dernière tentative pour cette adresse, pas de contrainte unique en base).
- **Une tentative par adresse e-mail** (`startAttempt({email})`, pas de prénom/nom demandé avant le test). Un test en
  cours n'est **jamais** repris à partir du seul email (ça laisserait quiconque connaît l'adresse reprendre ou relancer
  la tentative de quelqu'un d'autre) : la reprise se fait uniquement depuis `sessionStorage` du navigateur qui a
  commencé ; sans lui, il faut attendre la fin du délai (90 jours si non admis).
- Admis → formulaire court (prénom, nom, email, lien, phrase libre) enregistré avec la tentative, email de confirmation
  via Resend comme `/actionnaires`, **envoyé à l'adresse de la tentative, jamais à celle tapée dans le formulaire**
  (sinon le formulaire servirait à faire écrire Alexandrie à n'importe qui). Page de résultats accessible par lien
  (`?resultat=ID`), `noindex`.
- Loader signature réutilisé tel quel (`InfinityLoader`, déjà extrait de `/actionnaires`) : pas de nouveau composant
  `BrandLoader` créé, il était déjà partagé.
- Admin : onglet **Pupitre trading** dans Analyse (`src/admin/trading.tsx`, route `/api/admin/trading` + `/export`),
  liste triable et export CSV, comme l'onglet Actionnaires.
- **Migration `20261107100000_trading_test.sql` écrite mais non appliquée sur Supabase** (voir piège n° 9 : accord de
  Théodore requis). Tant qu'elle ne l'est pas, le mode Supabase renvoie une erreur serveur propre sur ces routes ; le
  mode fichier JSON fonctionne déjà pleinement et a été testé en entier (parcours complet, deux thèmes, verdicts A/B/non
  admis, candidature, lien partageable, clair/sombre/mobile).

## Journal

Le plus récent en haut. Une ligne par tâche : date — fait · décidé · reste à faire.

- 2026-12-09 — Code envoyé sur GitHub (https://github.com/Theodore-wedry/alexandrie, public, `main`), historique vérifié sans clé, rendus vidéo exclus · décidé par Théodore : dépôt public · reste : rien.
- 2026-11-11 — OpenMind (`/openmind`) : interface sombre refaite d’après la capture fournie par Théodore (thème sombre `#141414` / `#0e0e0e`, barre latérale compacte avec points et âges courts, boîte de saisie centrée avec sélecteur de projet au-dessus et sélecteur de mode intégré en bas à droite, suppression du commutateur en haut et des cartes d’accueil, aucun aperçu en direct) · demandé par Théodore · mis en production.
- 2026-11-07 — Base Supabase Alexandrie relancée (reize mis en pause : offre gratuite limitée à 2 projets actifs), test IA de nouveau en ligne · reste : coller dans l’éditeur SQL de Supabase `20261106120000_recruitment_trader.sql` puis `20261107100000_trading_test.sql` (refusé à l’outil par le mode automatique), **puis seulement** `npm run deploy:vercel -- --prod` (le nouveau code écrit la colonne `test` : déployer avant la migration casserait aussi le test IA).
- 2026-11-07 — Pupitre trading (`/rejoindre/trading`, lien depuis `/rejoindre`) : 20 QCM déterministes (5 thèmes, coef. 1 à 4), chrono global 25 min vérifié serveur, mélange des propositions par graine, 2 classes d'admission (`src/lib/recruitment/trading-grades.ts`), candidature + email de confirmation (toujours à l'adresse de la tentative), page de résultats partageable, onglet admin, 13 tests · décidé : moteur et table dédiés (coexiste avec le Test trader existant, ne le remplace pas), repassage après 90 jours pour un non-admis, soumission refusée (pas pénalisée) après 26 min, aucune reprise d'un test en cours à partir du seul email (revue de sécurité automatique après le commit) · reste : appliquer la migration `20261107100000_trading_test.sql` sur Supabase (projet en pause actuellement), déploiement en production bloqué par le mode automatique de l'outil (préversion créée, à promouvoir par Théodore).
- 2026-11-06 — Test trader (`/recrutement/trader`, choix des tests sur `/rejoindre`) : 7 questions, chrono serveur, Q1/Q2 aléatoires, correction auto + modèle, une tentative par email / IP, invitations côté serveur, 169 tests · décidé par Théodore : le candidat voit son résultat · reste : interface admin (filtre IA / trader, score /100, fiche, création des invitations), appliquer la migration `20261106120000_recruitment_trader.sql` sur Supabase, mise en production.

- 2026-11-06 — QuantX Graphiques en pleine largeur (classe `full` : plus de largeur max de 1 400 px, marges réduites) · demandé par Théodore · reste : mise en production.
- 2026-11-04 — Boost : plus aucun trade automatique perdant (avant : un sur dix à −1 %) · décidé par Théodore · reste : rendre gagnants aussi les achats manuels, plans d’Herzig et stratégies (aujourd’hui au cours du marché, ils peuvent perdre), mise en production.
- 2026-11-04 — News branché sur Marketaux (serveur, cache 5 min, français, repli sur la simulation), 163 tests · décidé par Théodore · reste : créer la clé Marketaux (offre Basic 29 $/mois conseillée), la mettre dans `.env.local` puis `npm run vercel:env`, vérifier les droits d’affichage auprès de Marketaux, mise en production.
- 2026-11-04 — QuantX : onglet News (fil simulé, filtres, détail, vers Graphiques) et Herzig fermé par défaut sur Graphiques (bouton flottant qui pulse jusqu’à la 1re ouverture, mémorisée par le serveur), 159 tests · demandé par Théodore (partie 2) · reste : choisir une vraie API d’actualités, mise en production.
- 2026-10-30 — Keynote v5 : titre YCAP 1 « Propulsé par les meilleures IA » après la réponse du chat, sans Flash / Max, zoom dans le symbole et symbole volant retirés, diagramme accéléré, 56 s · décidé par Théodore · reste : logo officiel de Kimi, date « 17 octobre » passée, avis juridique avant diffusion publique.
- 2026-10-30 — Keynote v4 : titre YCAP 1 remis avant le chat avec « Propulsé par les meilleures IA », diagramme de 10 IA qui éclate après la question du chat (plongée dans le symbole), 59 s · décidé par Théodore · reste : logo officiel de Kimi, date « 17 octobre » passée, avis juridique avant diffusion publique.
- 2026-10-30 — Keynote v3 : anneau des IA gardé + « Boosté par la meilleure IA », diagramme qui part du symbole (vrais logos ChatGPT / Claude / DeepSeek), titre YCAP 1 après le chat, musique d’origine prolongée en rythme (58 s) · décidé par Théodore · reste : date « 17 octobre » passée, avis juridique avant diffusion publique.
- 2026-10-30 — Keynote Alexandrie refaite (`video-keynote/`, rendu dans Téléchargements « KEYNOTE DE ALExandrie - YCAP.mp4 ») : AIKIDA 1 → YCAP 1 partout, logo, plan graphique « Réflexion » à la place des logos d’IA · décidé par Théodore : ne plus dire « propulsé par les meilleures IA » · reste : la date « 17 octobre » de la fin est passée, vrais noms de concurrents sans test publié = risque juridique (publicité comparative) à régler avant diffusion publique.
- 2026-10-25 — `/actionnaires` : symbole d’Alexandrie qui tourne en continu en haut (loader signature), aussi au chargement et sur « Réserver », logo officiel + mot-symbole en pied de page (rectangle noir corrigé : `footer .brand-word` transformé) · demandé par Théodore · mis en production (migration `shares` déjà appliquée).

- 2026-10-25 — Migration `share_*` appliquée sur Supabase, tests de sécurité lancés (actions 6/6, principal 47/47 après correction de T01b, OpenMind et QuantX OK) · mis en production le jour même (page fermée sans invitation vérifiée en ligne) · reste : 3 blocs de tests écrits pour une base vide (détail dans `TODO.md`), questions juridiques avant toute vraie souscription.
- 2026-10-25 — Page privée `/actionnaires` (intentions d'actions sans engagement, sur invitation, prix par palier en direct, graphique, fil, paliers d'avantages, admin Actionnaires + CSV, email de confirmation via Resend), 158 tests · décidé par Théodore : version « intentions + graphique », pas de « bourse » ni de paiement · reste : questions juridiques dans `TODO.md`, mise en production.
- 2026-10-25 — QuantX V2 (8 sections) et renommage YCAP / Alex 2 vérifiés tous commités ; `QUANTX_TODO.md` ajouté (licence Advanced Charts, écarts du boost avec le prompt) · reste : `PROMPT_ONBOARDING_NOM.md` et `PROMPT_LANDING_QUANTX.md` introuvables sur le disque, page `/bourse` plus tard.

- 2026-10-25 — Noms centralisés dans `src/lib/brand/models.ts` : Alex 1 → YCAP 1 (Flash / Max), ALMA → Alex 2 (landing avec « se dit why-cap » et les deux modes, offres, chat, OpenMind, prompts) ; mode Normal dès BASIC vérifié par le serveur pour tous, fenêtre BASIC, mode mémorisé par projet, Alex 2 une étape à la fois · demandé par Théodore · reste : questions dans `TODO.md` (Stripe pour débloquer le mode Normal, promesse « combine les IA »), vidéo ALMA, mise en production.
- 2026-10-24 — Modèles renommés Alex 1 Flash / Alex 1 / Alex 1 Max (landing, offres, sélecteur, prompt du chat « Alex », créateur), classes CSS `aikida-*` → `alex-*`, ids `aikida-1-*` gardés · décidé par Théodore (droits par offre inchangés) · reste : commit, mise en production.
- 2026-10-23 — Données fictives passées à 5 à 10 % par jour du capital investi, sans plafond par défaut, pour tous les comptes · décidé par Théodore · mis en production.
- 2026-10-23 — Graphiques sans indicateur à l’arrivée, « Voir en grand » en plein écran, montant d’Ajouter / Retirer avec espaces (10 000) · demandé par Théodore · mis en production
- 2026-10-23 — Mis en production (alexandrie-ia.vercel.app) : données fictives pour tous, montants en €, créateur commun (non commité) · demandé par Théodore · reste : commit du créateur.
- 2026-10-23 — Données fictives allumées par défaut pour tous les comptes et étendues aux achats manuels ; montant en € à côté du % dans l'en-tête et la carte des stratégies · décidé par Théodore · commité.
- 2026-10-23 — Positions (Portefeuille) et « Ta position » (Graphiques) : gain ou perte en € à côté du % (`Delta` avec `amount`) · demandé par Théodore · reste : mise en production.
- 2026-10-23 — Données fictives des positions d'Herzig (`QUANTX_BOOST`, 0,5 à 1 % par jour du capital investi, rouge 10 s puis vert), étiquette « données fictives », offres payantes exclues, 144 tests · décidé par Théodore · reste : régler `QUANTX_BOOST` (local / Vercel), commit, mise en production.
- 2026-10-22 — Créateur commun (`server/creator.ts`) ajouté à tous les prompts : si on demande qui a créé Alexandrie, OpenMind, ALMA, QuantX, Herzig ou Lux, l'IA répond Théodore Wedrychowski · décidé par Théodore · reste : mise en production.
- 2026-10-22 — Version iPhone (9:16) du film QuantX : recadrage par plan, logo en haut, légendes dessous · demandé par Théodore · reste : vrai morceau, 4K.
- 2026-10-22 — Film QuantX à 90 s : plan Accueil (indices, hausses / baisses, news) et plan Stratégies calqués sur l'appli, indicateur enrichi, montants plus gros · décidé par Théodore · reste : promesses (24 h/24, investit ton argent) à rendre vraies avant publication, vrai morceau, 4K.
- 2026-10-22 — Film QuantX à 82 s : « QuantX. » écrit par la courbe au début, indicateur avancé + plan de construction, explications, choix du profil, vrais logos des comptes, « une IA qui investit ton argent », logo HD · décidé par Théodore · reste : promesse « investit ton argent » à rendre vraie (agrément AMF ou partenaire régulé) avant publication, vrai morceau, 4K.
- 2026-10-22 — Film QuantX : fin refaite (« QuantX. » en grand sans X, date, 6 s de symbole qui tourne), gros chiffres au lieu de « Un trader à domicile », notifications ajoutées, 69 s · décidé par Théodore · reste : vrai morceau, 4K.
- 2026-10-22 — Film QuantX allongé à 63 s : visite (Portefeuille, Graphique, Stratégies), exemple 24 h/24 et téléphone, Herzig = symbole d'Alexandrie qui tourne, X remis au logo final · décidé par Théodore · reste : rien ne tourne 24 h/24 ni d'appli mobile aujourd'hui (site responsive seulement), vrai morceau, 4K.
- 2026-10-22 — Film QuantX : logo final remplacé par la vidéo de rotation du symbole d'Alexandrie (blanc sur noir, sans vert), nouveau plan « 15 novembre » en grand, film porté à 42 s · décidé par Théodore · reste : vrai morceau, 4K.
- 2026-10-22 — Film blanc de 60 s supprimé, retour au premier film (noir, 40 s, « Tu valides ») rendu à nouveau · décidé par Théodore · reste : vrai morceau, rendu 4K.
- 2026-10-22 — Second film QuantX, blanc, 60 s (`QuantXBlanc`) : ville en pâte blanche, visite Portefeuille / Graphique / Stratégies / Herzig, vrai symbole d'Alexandrie animé, « connecté 24 h/24 » · décidé par Théodore · reste : rien ne tourne 24 h/24 côté serveur aujourd'hui, vrai morceau, 4K.
- 2026-10-22 — Film QuantX : « Il programme. Il exécute. » remplacé par « Il programme. Tu valides. » (vrai pour la démo), date du 15 novembre gardée · décidé par Théodore · reste : vrai morceau, rendu 4K.
- 2026-10-22 — Film de lancement QuantX (`video-quantx/`, 10 plans, bande-son synthétisée calée au beat, logo officiel « QuantX. » + emblème X en deux courbes, mention « Version test » à la fin).

- 2026-10-21 — Graphiques : lignes prix d’achat / stop loss / take profit tracées sur le graphique · mis en production.
- 2026-10-21 — Graphiques : onglets avec +, Acheter / Vendre sur l’actif affiché avec stop loss / take profit (serveur + test), barre « Ta position » ; curseur des fenêtres toujours sur le champ · mis en production.
- 2026-10-21 — Correctif : les fenêtres QuantX (`Sheet`) ne reprennent plus le focus à chaque mise à jour des cours (le curseur sautait sur « Ajouter » pendant la saisie) · mis en production.
- 2026-10-21 — Acheter vert / Vendre rouge ; fenêtre Ajouter / Retirer refaite façon néobanque avec logos Visa, Mastercard, Apple Pay, Google Pay · mis en production · reste : relier le dépôt à GitHub (aucun remote).
- 2026-10-21 — Portefeuille : Ajouter / Retirer (carte démo •••• 222, route /api/quantx/cash + test) ; Acheter / Vendre déplacés dans Graphiques · décidé par Théodore · mis en production.
- 2026-10-21 — Accueil : liste « Populaires » (BTC, NVDA, TSLA…) et carte du marché collée sous le tableau ; carte de démo •••• 222 dans Acheter/Vendre · mis en production · reste : commit.
- 2026-10-21 — QuantX retouché d’après les captures de Théodore (Accueil réordonné sans point de Herzig, vrais logos, en-tête sur une ligne, Portefeuille compact, pages calées à l’écran, questions d’Herzig une par une) · reste : mise en production à valider, limite de dépense Anthropic atteinte (Herzig ne répond plus).
- 2026-10-21 — QuantX ajouté à ce fichier (écrans, moteur, accès, règle « aucun ordre réel », DA propre) · règle de mise à jour du fichier à chaque tâche · reste : refonte QuantX d'après `QuantX-pack/`, beaucoup de travail non commité (QuantX, OpenMind, docs), Stripe pas branché.
