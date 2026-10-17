# Base de données Supabase — Alexandrie

Projet Supabase **Alexandrie**, région **eu-west-3 (Paris)**, formule gratuite.
Tableau de bord : https://supabase.com/dashboard/project/spzfavsvhssmgvfsmpjd

## 1. Ce que tu dois faire (10 minutes)

### a. Créer la clé secrète du serveur
1. Ouvre le tableau de bord du projet, puis **Project Settings → API Keys**.
2. Dans **Secret keys**, clique sur **Create new secret key**, nomme-la `serveur-alexandrie`, puis copie la valeur (`sb_secret_…`).
3. Colle-la dans `.env.local`, sur la ligne `SUPABASE_SECRET_KEY=`, qui est déjà préparée avec `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`.

Cette clé contourne toutes les règles d'accès : elle ne doit **jamais** quitter le serveur.
- Pas de préfixe `VITE_`, sinon Vite l'enverrait au navigateur.
- Pas de commit : `.env.local` est ignoré par git.
- Pas de message, pas de capture d'écran.
Si elle fuite, supprime-la dans le même écran et crées-en une autre.

### b. Emails de confirmation et « mot de passe oublié »
Le service d'email intégré à Supabase n'envoie qu'**aux membres de ton organisation Supabase**, et seulement quelques emails par heure. Deux options :

- **Recommandée** : un SMTP gratuit, par exemple Brevo (300 emails/jour) ou Resend (3 000/mois).
  Va dans **Authentication → Emails → SMTP Settings** et renseigne l'hôte, le port, l'identifiant et le mot de passe fournis par le service.
  La confirmation d'email et la réinitialisation du mot de passe fonctionnent alors pour tous les utilisateurs.
- **Pour démarrer tout de suite** : **Authentication → Sign In / Providers → Email → décocher « Confirm email »**.
  Les inscriptions restent limitées aux domaines autorisés (`SCHOOL_EMAIL_DOMAINS`), contrôle fait par le serveur **et** par la base.

### c. Adresses du site
Dans **Authentication → URL Configuration** :
- **Site URL** : `http://localhost:5179` (puis l'adresse Vercel une fois en ligne) ;
- **Redirect URLs** : ajoute `http://localhost:5179/**` et, plus tard, `https://<ton-site>.vercel.app/**`.

### d. Sur Vercel (au moment du déploiement)
Dans **Settings → Environment Variables**, ajoute les trois variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SECRET_KEY`. Coche **Sensitive** pour la secrète.

### Limites de la formule gratuite
- 500 Mo de base, 50 000 utilisateurs actifs par mois, 2 projets actifs par organisation (tu as déjà « Eswor » et « Alexandrie »).
- Le projet se met **en pause après 7 jours sans aucune requête**. Un clic dans le tableau de bord le relance.

## 2. Architecture

```
Navigateur ──(cookies HttpOnly)──▶ Serveur Alexandrie (Vite en local, fonction Vercel en ligne) ──▶ Supabase (Paris)
                                     │  jeton de l'utilisateur → historique, export RGPD (la RLS s'applique)
                                     │  clé secrète         → quotas, requêtes IA, réglages, journal, espace Analyse
                                     └▶ API Claude
```

- **Bascule automatique** : quand `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SECRET_KEY` sont renseignées, le serveur utilise la base. Le terminal affiche alors « Données : Supabase ». Sans elles, rien ne change : le fichier local `data/alexandrie.json` reste utilisé.
- **Navigateur** : il ne parle **jamais** directement à Supabase, et aucune clé n'apparaît dans le code du site.
- **Utilisateurs** : ils ont un compte Supabase Auth et deux cookies `HttpOnly; SameSite=Lax` :
  - `alx_at`, le jeton d'accès, valable une heure et renouvelé automatiquement ;
  - `alx_rt`, le jeton de rafraîchissement.

  Les jetons sont vérifiés localement (ES256), sans appel réseau.
- **Administrateur** : il se connecte toujours avec `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (`.env.local`), jamais via Supabase.
  - Sa session est un cookie signé (HMAC), valable 7 jours sur toutes les instances Vercel.
  - Changer l'email ou le mot de passe invalide toutes ses sessions.
  - Le serveur lui crée un compte interne dans la base, pour que ses requêtes soient comptées. L'adresse admin ne peut pas servir à une inscription publique, et la base le garantit.
- **Historique** (`src/lib/conversations.ts`) :
  - à la connexion, le navigateur recharge les conversations du compte ;
  - ensuite, chaque modification est envoyée au serveur (`PUT /api/conversations/:id`) ;
  - à la déconnexion, l'historique quitte le navigateur ;
  - les conversations créées dans ce navigateur avant la synchronisation sont reprises, sauf si le navigateur appartenait à un autre compte ;
  - seul le nom des pièces jointes est conservé ;
  - l'historique de l'administrateur reste dans son navigateur.
- **Espace Analyse** (`server/admin-supabase.ts`) :
  - à chaque requête admin, `admin_snapshot()` lit les données réelles et le serveur les remet au format de `server/admin.ts`, qui calcule tous les écrans à l'identique ;
  - les écritures (statut, quota, préférences, réglages) vont directement en base et sont journalisées avec les valeurs avant et après ;
  - la mesure d'audience passe par la validation de `admin.ts`, puis elle est agrégée dans `analytics_daily`.
- **Fichiers** :
  - `server/supabase.ts` : client REST, RPC et Auth, sans dépendance npm ;
  - `server/supabase-store.ts` : sessions, comptes, quotas, historique, admin, RGPD ;
  - `server/admin-supabase.ts` : espace Analyse ;
  - `supabase/migrations/` : 15 migrations, déjà appliquées au projet ;
  - `supabase/tests/security_test.sql` : tests d'accès.

## 3. Tables

| Table | Contenu | Accès utilisateur | Accès admin |
| --- | --- | --- | --- |
| `profiles` | email, pseudonyme, rôle, statut, quota individuel, nb de requêtes, inscription, dernière connexion | son profil ; seul le pseudonyme est modifiable | lecture ; modification via fonctions |
| `conversations`, `messages` | historique (texte ; nom et type des pièces jointes seulement) | les siennes, lecture, écriture et suppression | **aucun** |
| `ai_requests` | une ligne par requête IA : date, heure, modèle, jetons entrée/sortie/cache, coût, durée, statut | les siennes, lecture | lecture |
| `daily_usage` | compteur du jour (Europe/Paris) par utilisateur | le sien, lecture | lecture |
| `app_settings` | quota par défaut, budget, modèles autorisés, modèle par défaut, limites Opus, max tokens… | aucun | lecture ; modification via `admin_update_settings` |
| `events` | journal : type, date, identifiants, avant/après des actions admin | aucun | lecture |
| `analytics_daily` | mesure d'audience agrégée par jour, sans donnée personnelle | aucun | lecture |

## 4. Quotas : comment c'est garanti
`ai_begin` (serveur uniquement) fait **dans une seule transaction** :
1. vérifie le compte (actif), le modèle (autorisé), le quota du jour (verrou sur la ligne de l'utilisateur) et la limite Opus ;
2. vérifie le budget global et celui du modèle (verrou global : les réservations sont sérialisées) ;
3. incrémente le compteur et réserve le **pire coût possible** ;
4. ou refuse, avec un code (`quota`, `budget`, `model_disabled`, `account_suspended`…) et une trace dans les statistiques.

`ai_finish` enregistre ensuite le coût réel, les jetons et la durée. Si la réponse a échoué avant tout texte, la requête est **remboursée** et ne compte pas dans le quota.
Le jour change à minuit, heure de Paris : aucune tâche planifiée n'est nécessaire, le compteur du jour est une nouvelle ligne.

Vérifié : 8 requêtes simultanées pour un quota de 4 donnent exactement 4 acceptées et 4 refusées.

## 5. Tests
- **Base de données** : colle `supabase/tests/security_test.sql` dans l'éditeur SQL de Supabase. Chaque bloc se termine volontairement par une « erreur » `TESTS OK : n/n`, qui annule tout ce que le test a écrit. Résultat actuel : 47/47, 5/5, 5/5, 7/7 et 4/4.
- **Serveur** : `npm test` donne 73 tests, dont ceux du mode Supabase contre un faux Supabase en mémoire. Ils couvrent :
  - les jetons (signature, expiration, jetons forgés) et les en-têtes (la clé secrète ne part jamais avec une requête utilisateur) ;
  - l'inscription et la connexion ;
  - le quota de 4, la requête unique en cours et le remboursement ;
  - l'historique privé et la reconnexion ;
  - l'export et la suppression avec mot de passe ;
  - la session admin sur plusieurs instances ;
  - l'espace Analyse calculé sur les données de la base, les écritures admin et la mesure d'audience.

## 6. RGPD
- **Hébergement dans l'UE** (Paris). Sous-traitants à citer dans la politique de confidentialité : Supabase (base et comptes) et Anthropic (génération des réponses).
- **Minimisation** :
  - pas d'adresse IP ni de User-Agent dans la base ;
  - le journal ne contient aucun contenu de message ;
  - les pièces jointes ne sont pas conservées, seulement leur nom.
- **Confidentialité** : les administrateurs n'ont aucun accès aux conversations, et la base le garantit (tests T14 et T11).
- **Droit d'accès / portabilité** : `export_my_data()` renvoie un JSON complet (profil, conversations, requêtes, compteurs).
- **Droit à l'effacement** : suppression du compte Auth → cascade sur le profil, les conversations, les messages et les compteurs. Les statistiques sont conservées **anonymisées**.
- **Conservation** : `purge_old_data()` supprime le journal (365 jours par défaut), les métadonnées de requêtes (395 jours), les compteurs quotidiens (90 jours) et la mesure d'audience (395 jours). Attention : le budget est calculé sur les requêtes conservées.

## 7. Ce qui reste à faire de ton côté
1. Créer la clé secrète et la coller dans `.env.local` (étape 1.a), puis relancer `npm start`.
2. Choisir l'option pour les emails (étape 1.b), puis renseigner les adresses du site (étape 1.c).
3. Faire un premier essai réel :
   - inscription d'un utilisateur, une question, déconnexion puis reconnexion : la conversation doit revenir ;
   - côté admin, l'espace Analyse doit afficher cette requête.
4. Au déploiement, ajouter les trois variables `SUPABASE_*` sur Vercel (étape 1.d).
