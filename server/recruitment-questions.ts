/**
 * Test de recrutement : les 20 questions, dans l’ordre (difficulté croissante), et leurs critères de correction.
 * Fichier serveur uniquement : le navigateur ne reçoit qu’une question à la fois, jamais la liste ni les critères.
 */
/** `level` : difficulté (test IA) ou thème (test trader), affiché dans l’admin. */
export type RecruitQuestion={level:string,text:string,criteria:string};

export const QUESTIONS:RecruitQuestion[]=[
  {level:'facile',text:'C’est quoi un token d’entrée et un token de sortie ?',
    criteria:'Un token = morceau de texte (~mot/sous-mot) traité par le modèle ; entrée = ce qu’on envoie (prompt, contexte, historique) ; sortie = ce que le modèle génère ; c’est l’unité de facturation et de limite.'},
  {level:'facile',text:'Quelle est la différence entre un LLM et un chatbot comme ChatGPT ?',
    criteria:'Le LLM est le modèle brut qui prédit du texte ; le chatbot est un produit construit autour (interface, prompt système, historique, outils, sécurité).'},
  {level:'facile',text:'À quoi sert un prompt système ?',
    criteria:'Instructions de fond données au modèle avant la conversation (rôle, règles, ton, contraintes), prioritaires et invisibles pour l’utilisateur.'},
  {level:'facile',text:'C’est quoi la fenêtre de contexte ?',
    criteria:'Quantité max de tokens que le modèle peut prendre en compte en une fois (entrée + sortie) ; au-delà il « oublie » / il faut tronquer ou résumer.'},
  {level:'facile',text:'C’est quoi une hallucination et comment la réduire ?',
    criteria:'Le modèle invente une info fausse avec assurance ; réduire via RAG/sources, instructions d’admettre l’ignorance, vérification, outils de recherche, température basse.'},

  {level:'moyen',text:'Que change le paramètre « température » ?',
    criteria:'Contrôle l’aléatoire du choix des tokens ; basse = déterministe/précis, haute = créatif/varié.'},
  {level:'moyen',text:'Fine-tuning vs bon prompting : quand choisir l’un ou l’autre ?',
    criteria:'Prompting d’abord (rapide, pas cher, flexible) ; fine-tuning pour un style/format très spécifique et constant, gros volume, réduire la taille du prompt ; fine-tuning coûteux et n’ajoute pas bien des connaissances à jour.'},
  {level:'moyen',text:'C’est quoi le RAG ?',
    criteria:'Retrieval-Augmented Generation ; on cherche des documents pertinents (souvent par embeddings) et on les injecte dans le contexte pour que le modèle réponde à partir d’eux.'},
  {level:'moyen',text:'C’est quoi un embedding ?',
    criteria:'Représentation d’un texte en vecteur de nombres ; des textes proches en sens ont des vecteurs proches ; sert à la recherche sémantique.'},
  {level:'moyen',text:'C’est quoi le « tool use » / function calling ?',
    criteria:'Le modèle peut demander l’appel d’une fonction externe (API, recherche, code) avec des arguments structurés ; l’app l’exécute et renvoie le résultat au modèle.'},
  {level:'moyen',text:'Quelle différence entre un agent IA et un simple appel à un LLM ?',
    criteria:'Un agent boucle : il planifie, appelle des outils, observe les résultats et décide de la suite jusqu’à atteindre un objectif ; un appel simple = une entrée, une sortie.'},
  {level:'moyen',text:'C’est quoi MCP (Model Context Protocol) ?',
    criteria:'Protocole standard (lancé par Anthropic) pour connecter des modèles/apps à des outils et sources de données externes via des serveurs ; évite d’intégrer chaque outil à la main.'},

  {level:'difficile',text:'C’est quoi une prompt injection et comment s’en protéger ?',
    criteria:'Du contenu externe (page web, email, fichier) contient des instructions qui détournent le modèle ; défense : traiter le contenu externe comme données, séparer instructions/données, limiter les permissions, confirmation humaine pour les actions sensibles, filtrage.'},
  {level:'difficile',text:'Pourquoi les tokens de sortie coûtent généralement plus cher que ceux d’entrée ?',
    criteria:'La sortie est générée token par token, séquentiellement (une passe par token) ; l’entrée est traitée en parallèle en une passe ; donc la sortie consomme plus de calcul/temps GPU.'},
  {level:'difficile',text:'C’est quoi le prompt caching et pourquoi c’est utile ?',
    criteria:'Réutiliser le traitement d’un préfixe de prompt identique (prompt système, gros documents) entre requêtes ; réduit coût et latence.'},
  {level:'difficile',text:'Explique le mécanisme d’attention d’un Transformer en une ou deux phrases.',
    criteria:'Chaque token calcule à quel point les autres tokens sont pertinents pour lui (query/key/value) et combine leurs informations en conséquence ; permet de capter les relations dans tout le contexte en parallèle.'},
  {level:'difficile',text:'Comment tu évaluerais objectivement la qualité d’un agent IA avant de le mettre en prod ?',
    criteria:'Evals : jeu de cas tests représentatifs avec résultats attendus ; métriques (taux de réussite, coût, latence, erreurs) ; tests automatisés + revue humaine ; LLM-as-judge possible avec prudence ; suivi en prod.'},
  {level:'difficile',text:'Ton chat IA est trop lent. Cite des moyens concrets de réduire la latence perçue et réelle.',
    criteria:'Streaming de la réponse ; modèle plus petit/rapide pour les tâches simples ; réduire la taille du prompt/contexte ; prompt caching ; limiter les tokens de sortie ; paralléliser les appels d’outils.'},
  {level:'difficile',text:'Tu conçois un agent qui tourne 24h/24 sur l’ordinateur d’un utilisateur. Quels risques et quelles protections ?',
    criteria:'Risques : actions destructrices, fuite de données, prompt injection, coûts qui explosent, boucles infinies ; protections : permissions minimales, sandbox, confirmation humaine pour les actions irréversibles, logs/audit, limites de budget et de temps, bouton d’arrêt.'},
  {level:'difficile',text:'Comment tu concevrais un routeur qui choisit automatiquement entre un petit et un gros modèle selon la requête ?',
    criteria:'Classifier la difficulté/le type de requête (règles ou petit modèle classifieur) ; petit modèle par défaut pour le simple, gros pour le raisonnement complexe ; fallback/escalade si la réponse est mauvaise ou peu confiante ; mesurer coût/qualité avec des evals ; compromis coût-latence-qualité.'},
];

/**
 * Test rapide, réservé à l’administrateur (bouton « Test rapide » sur /rejoindre) : 3 questions très simples
 * pour vérifier tout le parcours en une minute. À retirer une fois le test validé.
 */
export const QUICK_QUESTIONS:RecruitQuestion[]=[
  {level:'facile',text:'Quelle entreprise a créé ChatGPT ?',criteria:'OpenAI.'},
  {level:'facile',text:'Quelle entreprise développe les modèles d’IA Claude ?',criteria:'Anthropic.'},
  {level:'facile',text:'Que signifie le sigle « IA » ?',criteria:'Intelligence artificielle.'},
];

export type Quiz='main'|'quick';
export const QUIZZES:Record<Quiz,RecruitQuestion[]>={main:QUESTIONS,quick:QUICK_QUESTIONS};
