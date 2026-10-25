# Architecture d'Alexandrie

Complément de `CLAUDE.md`. État au 19/10/2026 (commit `6b7be9f`).

## Vue d'ensemble

```
Navigateur (React, src/)
   │  fetch /api/*  — cookies HttpOnly, aucune clé côté client
   ▼
Serveur Alexandrie (server/)
   ├─ en local : plugin Vite (server/claude.ts), dans le même processus que `vite`
   └─ en ligne : une fonction Vercel (server/vercel.ts → .deploy/api/index.mjs, 300 s max)
   │
   ├──▶ API Claude (server/llm.ts, SDK officiel, streaming)
   ├──▶ Supabase (server/supabase.ts : REST + RPC + Auth, à la main)   ← si SUPABASE_* définies
   │      sinon fichier JSON data/alexandrie.json (server/store.ts)
   ├──▶ Resend (emails de double authentification, facultatif)
   └──▶ Stripe (Checkout du mode Normal d'OpenMind, inactif sans STRIPE_SECRET_KEY)
```

Ordre de traitement d'une requête `/api/*` (identique dans les deux points d'entrée) :
blocage IP (Vercel seulement) → `ipBanAdmin` → `recruitment` → `admin` → `api` → 404.

## Le parcours d'un message de chat

1. `src/components/Composer.tsx` : l'utilisateur écrit, choisit l'effort (Faible / Moyen / Fort) et le modèle affiché.
2. `src/lib/api.ts` → `streamChat()` envoie un `ChatRequest` à `POST /api/chat` : historique, pièces jointes (base64 pour le dernier message seulement), personnalisation, mémoire, projet, `mode` (`openmind` / `alma` pour OpenMind).
3. `server/api.ts` → `chat()` (mode fichier) ou `chatDb()` (mode Supabase) :
   - authentifie (`requireUser` / `whoDb`) ;
   - construit le prompt système (`systemPrompt()` : `BASE_PROMPT` + ton + mémoire + projet, ou prompt OpenMind / mode guidé Alex 2) ;
   - classe la demande (`server/router.ts` → `classify()` : regex locales, gratuites, aucun appel IA) → `haiku` / `sonnet` / `opus` ;
   - applique les garde-fous (`server/budget.ts` → `decide()` : modèle actif, part d'Opus ≤ 10 %, plafonds par modèle, budget global, pire coût) ;
   - réserve quota + coût (Supabase : RPC `ai_begin`, transactionnelle) ;
   - appelle Claude en streaming (`server/llm.ts`), avec repli de sécurité et cache de prompt si activés ;
   - enregistre le coût réel (`ai_finish`, ou `record()` en mode fichier) ; rembourse si échec avant le premier mot.
4. Le navigateur affiche le flux mot par mot (`MessageMarkdown`, fondu) et sauvegarde la conversation (`src/lib/conversations.ts` → `PUT /api/conversations/:id` en mode Supabase).

Effort : `effortFor()` décale d'un cran l'effort réglé pour le modèle choisi (Faible = −1, Fort = +1), avec un plafond (`medium` pour Haiku, `high` sinon).

## Authentification

- Utilisateurs (mode Supabase) : Supabase Auth, cookies `alx_at` (1 h) et `alx_rt`, jetons vérifiés localement (ES256).
- Utilisateurs (mode fichier) : scrypt + cookie `alx_session` (30 jours), `server/auth.ts`.
- Administrateur : **jamais dans la base**. `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (scrypt) dans `.env.local` / Vercel ; session = cookie signé HMAC, 7 jours.
- Double authentification (`server/two-factor.ts`) : seulement les comptes dont l'identifiant est `theowedry` ou `wedrytheo`, avec un code personnel (`PERSONAL_CODE_HASH`).
- Blocage (`server/ip-ban.ts`, table `ip_bans`) : appareil + IP bannis après 3 mots de passe différents refusés, en ligne seulement. Débloquer = supprimer la ligne ou passer par Analyse → Sécurité.
- `SCHOOL_EMAIL_DOMAINS` : si rempli, limite les inscriptions à ces domaines.

## Routes API

| Route | Rôle |
| --- | --- |
| `GET /api/status` | santé du serveur, clé API présente |
| `POST /api/auth/signup`, `/login`, `/logout`, `GET /api/auth/me` | comptes |
| `POST /api/auth/2fa`, `/api/auth/2fa/resend` | double authentification |
| `POST /api/chat` | chat et OpenMind (streaming) |
| `GET/DELETE /api/conversations`, `PUT/DELETE /api/conversations/:id` | historique (Supabase) |
| `GET /api/account/export`, `DELETE /api/account` | RGPD : export et suppression |
| `GET /api/openmind/access` | accès au mode Normal d'OpenMind (offre lue côté serveur) et compteur du mode guidé |
| `/api/recrutement/*` | test de recrutement (`/rejoindre`), corrigé par l'IA côté serveur |
| `/api/admin/*` | espace Analyse : stats, réglages, utilisateurs, limites, budget, journal, requêtes, sécurité, IP, recrutement, export |
| `POST /api/metrics` | mesure d'audience agrégée, sans cookie de suivi |

## Pages (front)

Routeur maison dans `src/App.tsx` (pas de react-router) : `nav(path)` + `history.pushState`.

| Route | Page |
| --- | --- |
| `/`, `/decouvrir` | landing (`pages/Landing.tsx`, `LandingParts.tsx`) |
| `/inscription`, `/connexion` | `pages/Signup.tsx` |
| `/chat`, `/chat/:id` | le chat |
| `/openmind` | `pages/OpenMind.tsx` (chargée à la demande) |
| `/lux` | `pages/ModulePage.tsx` (vitrine) |
| `/projets`, `/projets/:id` | `pages/Projects.tsx` |
| `/memoire` | `pages/Memory.tsx` |
| `/skills`, `/plugins` | `pages/Extensions.tsx` (« bientôt ») |
| `/abonnement` (`#rat`, `#ramses`, `#max`) | `pages/Pricing.tsx` |
| `/parametres/:section` | `pages/Settings.tsx` (`general`, `personnalisation`, `compte`, `abonnement`, `utilisation`, `donnees`, `raccourcis`, `a-propos`) |
| `/work` | accueil de l'espace de travail |
| `/beta` | `pages/Beta.tsx` |
| `/rejoindre` | `pages/Recruit.tsx` |
| `/analyse`, `/analyse/*` | espace admin (`src/admin/`) |
| `/mentions-legales`, `/confidentialite`, `/contact` | `pages/Legal.tsx` |

## Stockage côté navigateur

`src/storage.ts` : `localStorage`, une clé par compte (`alex-conversations@<id>`…). Contient réglages, offre simulée, projet OpenMind en cours (`alexandrie-openmind`), mémoire. Les pièces jointes lourdes restent en mémoire le temps de la session.

## Base Supabase

Tables principales : `profiles`, `conversations`, `messages`, `ai_requests`, `daily_usage`, `app_settings`, `events`, `analytics_daily`, plus `login_challenges`, `ip_bans`, recrutement et monitoring. RLS partout ; l'admin n'a **aucun** accès aux conversations des utilisateurs. Détails, RGPD et garanties de quota : `docs/SUPABASE.md`.

## Réglages modifiables sans code

Depuis l'espace Analyse (stockés dans `app_settings` ou le fichier JSON, validés par `sanitizeSettings()` dans `server/config.ts`) : quota quotidien, budget global en €, modèles actifs, modèle par défaut, part et budget d'Opus, seuil de complexité, mots-clés de routage, max tokens et effort par modèle, taille de l'historique envoyé, cache de prompt, repli de sécurité, taille max des pièces jointes.

## Variables d'environnement

Voir `.env.example` (commenté). Serveur uniquement : `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `PERSONAL_CODE_HASH`, `RESEND_API_KEY`, `MAIL_FROM`, `SCHOOL_EMAIL_DOMAINS`, `OPENMIND_PRICING_ACCOUNTS`, `OPENMIND_NORMAL_PRICE_CENTS`, `OPENMIND_NORMAL_UNLOCKED`, `STRIPE_SECRET_KEY`.
Front (build) : `VITE_ADMIN` seulement. Outils locaux : `ALEXANDRIE_API_PROXY`, `ALEXANDRIE_DATA`.
⚠ `npm run vercel:env` ne copie pas encore les variables `OPENMIND_*` ni `STRIPE_SECRET_KEY` : à ajouter à la main sur Vercel ou dans `scripts/vercel-env.sh`.

## Déploiement

`scripts/deploy-vercel.sh` : `tsc` + `vite build`, puis esbuild regroupe `server/vercel.ts` en un seul fichier, et `npx vercel deploy` envoie le dossier `.deploy/`. Les secrets ne sont jamais copiés : Vercel les lit dans ses variables d'environnement. En ligne, le disque (`/tmp`) n'est pas durable : Supabase est obligatoire en production.
