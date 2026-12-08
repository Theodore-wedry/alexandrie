# QuantX — refonte complète (à coller dans Claude Code)

Tu travailles dans le projet **Alexandrie** (dossier `~/Downloads/ALEXANDRIE.dev`). Lis d'abord `CLAUDE.md` et `docs/ARCHITECTURE.md`. QuantX est un onglet d'Alexandrie, réservé pour l'instant au compte admin, avec la même logique de restriction que celle déjà en place.

Mission : **refaire entièrement l'onglet QuantX** d'après les maquettes fournies dans ce pack. Prends le temps qu'il faut : la qualité passe avant la vitesse.

## Ce que contient le pack

- `maquettes/` : 6 écrans de référence en HTML (Inscription, Accueil, Portefeuille, Graphiques, Stratégies, Herzig). Ce sont des maquettes, pas du code à copier tel quel. Lis-les pour la structure, les textes, les espacements, les couleurs et les interactions, puis reconstruis-les proprement avec les composants du projet. La logique de chaque écran est dans le bloc `<script>` en bas du fichier.
- `logos/` : les logos ronds des actifs et des applis (Nvidia, Apple, Microsoft, Bitcoin, Ethereum, Solana, Airbus, Schneider, Tesla, Meta, Alphabet, Trade Republic, N26, Revolut, Interactive Brokers, Coinbase, Binance).

## Règles absolues

1. **Ne casse rien d'existant.** Ne touche pas aux autres onglets (Alexandrie, OpenMind, Lux), sauf pour la navigation.
2. **Les logos, c'est obligatoire et partout.** Toutes les listes, news, positions, comptes et graphiques affichent le vrai logo rond de l'actif ou de l'appli :
   - Copie `logos/*.svg` dans `public/logos/assets/`.
   - Crée **un seul** composant `<AssetLogo symbol="NVDA" size={40} />` utilisé partout.
   - Pour un actif sans fichier fourni : récupère le logo via un fournisseur de logos boursiers (clé dans `.env`, jamais en dur), mets-le en cache, puis repli sur un rond avec l'initiale.
   - **Jamais d'emoji, nulle part.**
3. **Aucun aspect « fait par une IA ».** Pas d'emojis, pas d'étincelles, pas de titres en majuscules façon code, pas de dégradés. Le vert sert aux gains, à l'IA et à Herzig.
4. **Version test.** Badge sobre « Version test » dans le header. Les positions d'Herzig sont prises **en démo** : aucun ordre réel n'est envoyé à un broker, jamais. Petite ligne en bas de page : « Version test · pas un conseil en investissement ». N'écris nulle part que c'est « pour rire ».
5. Pas de nouvelle librairie si un équivalent existe déjà. Seule exception prévue : les graphiques (voir plus bas).

## Direction artistique (à respecter au pixel près)

- Inspiration néobanque (Revolut) : beaucoup d'espace, gros chiffres, cartes très arrondies, listes à pastilles rondes.
- Fond `#0B0B0C`, cartes `#161618`, surfaces secondaires `#1E1E21`, bordures `rgba(255,255,255,0.06)`.
- Texte `#F4F4F5`, texte secondaire `#A1A1AA`.
- Hausse `#3DD68C`, baisse `#FF7A7A`. Sur le graphique : `#089981` et `#F23645`.
- Police Geist (400/500/600/700), chiffres tabulaires partout (`font-variant-numeric: tabular-nums`).
- Rayons : cartes 24 px, boutons en pilule, onglets en pilule dans un conteneur `#161618`.
- Marque : « QuantX » suivi d'un point vert, comme « Alexandrie. ». **Herzig** = un rond blanc avec un « H » noir suivi du point vert.
- Desktop d'abord (conteneur 1200 à 1400 px), qui reste lisible sur mobile : les colonnes passent les unes sous les autres et les tableaux défilent horizontalement.

## Navigation

Header : `QuantX.` · badge « Version test » · onglets **Accueil · Portefeuille · Graphiques · Stratégies · Herzig.** · recherche · pastille du solde (« 10 482,36 € +4,82 % », cliquable vers Portefeuille).

## Les écrans

1. **Inscription** (premier passage)
   - Prénom, nom, e-mail, mot de passe.
   - Secteurs préférés en choix multiple : Tech, Crypto, Luxe, Énergie, Santé, Industrie, Banques, Immobilier, ETF Monde.
   - « Comment tu veux jouer avec ton argent » : Prudent, Équilibré, Dynamique, Audacieux, avec une jauge de risque.
   - Montant de départ, versement mensuel, horizon, expérience.
   - Case à cocher « version test ».
   - Le bouton s'active seulement quand c'est valide, puis ouvre Herzig.
   - Enregistre le profil dans Supabase : c'est le contexte d'Herzig.
2. **Accueil**
   - Bloc vert « Le point de Herzig » (résumé du jour, personnalisé).
   - Indices.
   - « Ce qui monte le plus » : classement par classe d'actifs, sur le jour, la semaine ou le mois.
   - Tableau Actions (onglets Hausses, Baisses, Plus échangées, Ma watchlist) avec mini-courbes.
   - Carte du marché (heatmap par secteur).
   - Colonne de droite : bloc « Crée ton indicateur », news « Pourquoi ça bouge » (filtres Tout et Mes actifs), agenda « À venir ».
3. **Portefeuille** : gros solde centré, courbe et périodes, boutons ronds (Acheter, Vendre, Stratégie, Agent), positions, répartition, résumé d'Herzig, historique des ordres.
4. **Graphiques**, façon TradingView :
   - Utilise **TradingView Lightweight Charts** (open source, licence Apache 2.0, le lien d'attribution « Charting by TradingView » est obligatoire).
   - Bougies, volume, réticule qui suit la souris avec la légende OHLC, échelles de prix et de temps.
   - Barre d'outils de tracé à gauche, unités de 1m à 1S, menu « fx Indicateurs » (MM50, MM200, Bollinger, RSI, MACD, Volume).
   - Bouton vert bien visible **« Créer un indicateur »** : nom, calcul (EMA, SMA, plus haut ou plus bas sur N bougies), période, couleur. L'indicateur est dessiné, ajouté au menu et sauvegardé.
   - Chat Herzig à droite : il ajoute ou retire des indicateurs, crée des alertes et lit le graphique.
5. **Stratégies** : « Mes stratégies » (statut, performance, logos des actifs) et un chat pour en créer une. Il précise l'idée, la traduit en règles, affiche le test sur 6 mois, puis « Enregistrer ».
6. **Herzig** (le cœur du produit)
   - Il se présente, puis propose en grand **« Passer par QuantX »** (compte démo de 10 000 €) ou, en plus petit, de connecter des comptes (Trade Republic, N26, Revolut, Interactive Brokers, Coinbase, Binance).
   - Il pose ses questions (budget, horizon, réaction à une baisse), propose un plan (répartition, versement, garde-fous), puis « Valider et lancer » : il prend les positions **en démo** et les liste avec la raison de chaque achat.
   - À droite : comptes, plans programmés, comptes rendus du lundi.

## Herzig : implémentation

- Branche Herzig sur l'API de modèle déjà utilisée par Alexandrie, via une route serveur. Il reçoit le profil d'inscription, les comptes, les positions démo et les données de marché.
- Écris un prompt système Herzig : ton direct, en français, phrases courtes, toujours expliquer le pourquoi. Il ne promet jamais de rendement et précise que c'est une proposition.
- Pour les actions (« programmer le plan », « prendre une position », « ajouter un indicateur »), utilise des appels d'outils structurés, pas du texte à analyser.
- **Connexion des comptes : pour l'instant simulée** (le bouton marque le compte comme connecté avec des soldes de démo). Prépare une interface `BrokerProvider` pour brancher plus tard Interactive Brokers ou Alpaca (qui ont des API) et un agrégateur bancaire de type Powens ou Bridge. Note : Trade Republic n'a pas d'API publique officielle.

## Données

- Une couche de service unique (`marketData`) avec des données de démonstration réalistes (prix, variations, volumes, news), conçue pour brancher une vraie API plus tard sans toucher l'interface.
- Portefeuille démo, positions, stratégies, indicateurs perso, plans et comptes rendus persistés dans Supabase, par utilisateur.

## Méthode

**Phase 1 : analyse, sans écrire de code.**
1. Récapitule la DA actuelle du projet et ce que tu vas reprendre ou remplacer.
2. Liste les composants à créer.
3. Propose l'architecture des fichiers et le schéma Supabase.
4. Pose-moi tes questions.

Attends ma validation.

**Phase 2 : construction**, écran par écran, dans cet ordre : AssetLogo → navigation → Accueil → Portefeuille → Graphiques → Stratégies → Inscription → Herzig.

**Phase 3 : vérification**
- Build, lint et tests verts.
- Accès non-admin redirigé.
- Chaque écran vérifié à 1440 px et à 390 px.
- Aucun emoji dans tout le code de QuantX (fais une recherche pour le prouver).
- Tous les logos s'affichent.
- Aucune route ne peut envoyer un ordre réel.

Fais-moi un compte rendu de ce qui est fait, de ce qui reste et des décisions que je dois prendre.
