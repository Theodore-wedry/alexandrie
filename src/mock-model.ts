import type {Attachment, Effort} from './storage';

/**
 * Réponses de démonstration, en attendant le branchement d’Alexandrie 1.
 * Chaque réponse a un cœur (effort Faible), un complément (Moyen) et un approfondissement (Fort).
 */
type Answer={core:string,more?:string,deep?:string};
const F='```';
const B='`';
const r=String.raw;

const answers:{test:RegExp,answer:Answer}[]=[
  {test:/taux directeurs?|inflation|banque centrale/i,answer:{
    core:r`### Une hausse des taux directeurs, en clair

Quand la banque centrale relève son taux directeur, **l’argent coûte plus cher** : les banques se refinancent plus cher et répercutent cette hausse sur leurs crédits.

| Acteur | Effet principal |
| --- | --- |
| Ménages | Crédits immobiliers plus chers, épargne mieux rémunérée |
| Entreprises | Investissements plus coûteux, projets reportés |
| État | Charge de la dette en hausse |
| Prix | Demande freinée, inflation qui ralentit |`,
    more:r`L’objectif est de **ralentir l’inflation** sans casser la croissance. L’effet se diffuse lentement : il faut souvent 12 à 18 mois pour qu’il soit pleinement visible dans l’économie réelle.`,
    deep:r`#### Le canal du crédit, en chiffres

Pour un prêt de $C$ euros sur $n$ mois au taux mensuel $t$, la mensualité vaut :

$$
M = C \times \frac{t}{1 - (1 + t)^{-n}}
$$

Sur 200 000 € empruntés sur 20 ans, passer de 2 % à 4 % par an fait monter la mensualité d’environ 1 012 € à 1 212 €.`,
  }},
  {test:/bilan|compte de résultat|ratios?/i,answer:{
    core:r`### Les ratios essentiels d’une analyse financière

| Ratio | Formule | Ce qu’il mesure |
| --- | --- | --- |
| Marge nette | Résultat net / Chiffre d’affaires | La rentabilité de l’activité |
| Endettement | Dettes financières / Capitaux propres | La dépendance aux prêteurs |
| Liquidité générale | Actif circulant / Dettes à court terme | La capacité à payer à court terme |
| Rentabilité des capitaux | Résultat net / Capitaux propres | Le rendement pour les actionnaires |`,
    more:r`Colle ici les principaux postes de ton bilan et de ton compte de résultat : je calcule chaque ratio et je te signale ceux qui méritent ton attention.`,
  }},
  {test:/synthèse|étude de marché|tendances|compare ces|données|compte rendu/i,answer:{
    core:r`### Une méthode d’analyse en quatre temps

1. **Cadrer** : quelle décision cette analyse doit-elle éclairer ?
2. **Collecter** : sources, chiffres clés, hypothèses retenues.
3. **Structurer** : regrouper les constats par thème, du plus au moins important.
4. **Conclure** : trois messages clés et une recommandation.`,
    more:r`| Critère | Ce que je vérifie |
| --- | --- |
| Fiabilité | Origine et date des sources |
| Cohérence | Les chiffres se recoupent-ils ? |
| Impact | Qu’est-ce qui change la décision ? |

Partage-moi ton document ou tes données : je te rends une synthèse structurée selon ce plan.`,
  }},
  {test:/\betf\b|tracker/i,answer:{
    core:r`### Les ETF, en clair

Un **ETF** (*Exchange Traded Fund*, ou tracker) est un panier de titres qui **réplique un indice**, par exemple le CAC 40 ou le MSCI World. En achetant une seule part, tu investis dans des dizaines, voire des centaines d’entreprises à la fois.

- **Diversification immédiate** : une part couvre tout un marché.
- **Frais réduits** : souvent entre 0,1 % et 0,5 % par an.
- **Simplicité** : un ETF s’achète et se revend en Bourse, comme une action.`,
    more:r`#### Ce que les frais changent sur la durée

Avec un capital $C_0$ placé à un rendement annuel $r$ pendant $n$ années, et des frais annuels $f$ :

$$
C_n = C_0 \times (1 + r - f)^n
$$

| 10 000 € sur 20 ans, à 6 % par an | Frais annuels | Valeur finale |
| --- | --- | --- |
| ETF | 0,2 % | ≈ 30 900 € |
| Fonds géré activement | 1,8 % | ≈ 22 800 € |

> Exemple illustratif : les performances passées ne préjugent pas des performances futures, et ceci n’est pas un conseil en investissement.`,
    deep:r`#### Points de vigilance

1. **Risque de marché** : un ETF suit son indice à la hausse comme à la baisse.
2. **Devise** : un indice mondial t’expose aussi aux variations du dollar.
3. **Réplication** : physique (il détient les titres) ou synthétique (il passe par un contrat d’échange).
4. **Enveloppe** : vérifie l’éligibilité au PEA ou à l’assurance-vie selon ton objectif.`,
  }},
  {test:/livret a|assurance[- ]vie/i,answer:{
    core:r`### Livret A ou assurance-vie ?

Les deux ne jouent pas le même rôle : le **Livret A** sert à garder de l’argent disponible sans risque, l’**assurance-vie** à faire fructifier une épargne sur le long terme.

| Critère | Livret A | Assurance-vie |
| --- | --- | --- |
| Plafond | 22 950 € | Aucun |
| Disponibilité | Immédiate | Possible, mais pensée pour le long terme |
| Risque | Aucun | Nul sur le fonds en euros, variable sur les unités de compte |
| Fiscalité | Exonérée | Avantageuse après 8 ans |
| Rendement | Taux fixé par l’État | Dépend des supports choisis |`,
    more:r`**En pratique**, beaucoup commencent par une épargne de précaution sur le Livret A (souvent trois à six mois de dépenses), puis placent le surplus sur une assurance-vie.

Dis-moi ton horizon de placement et ton besoin de disponibilité : je t’aide à affiner la répartition.`,
    deep:r`#### Pour aller plus loin

- **Transmission** : l’assurance-vie bénéficie d’un cadre spécifique pour la succession.
- **Frais** : compare les frais sur versements et les frais de gestion annuels avant d’ouvrir un contrat.
- **Ancienneté** : ouvrir un contrat tôt, même avec un petit montant, fait courir le délai de 8 ans.

> Ces éléments sont généraux : pour une décision personnelle, un conseiller agréé reste la meilleure référence.`,
  }},
  {test:/intérêts? composés/i,answer:{
    core:r`### Les intérêts composés

Le principe : les intérêts gagnés une année **rapportent à leur tour des intérêts** les années suivantes. C’est ce qu’on appelle l’effet boule de neige.

$$
C_n = C_0 \times (1 + r)^n
$$

avec $C_0$ le capital de départ, $r$ le taux annuel et $n$ le nombre d’années.`,
    more:r`#### Un exemple chiffré

Tu places **1 000 €** à **5 %** par an :

| Année | Capital | Intérêts de l’année |
| --- | --- | --- |
| 1 | 1 050,00 € | 50,00 € |
| 2 | 1 102,50 € | 52,50 € |
| 10 | 1 628,89 € | 77,57 € |
| 20 | 2 653,30 € | 126,35 € |

Les intérêts de la vingtième année sont plus de deux fois supérieurs à ceux de la première : le temps fait l’essentiel du travail.`,
    deep:r`#### La règle de 72

Pour estimer en combien d’années un capital double, divise 72 par le taux en pourcentage :

$$
n \approx \frac{72}{r_{\%}} \quad\Rightarrow\quad \frac{72}{5} \approx 14{,}4 \text{ ans}
$$

Le calcul exact donne $n = \frac{\ln 2}{\ln(1{,}05)} \approx 14{,}2$ ans : l’approximation est très proche.`,
  }},
  {test:/budget|épargne|economi|économi/i,answer:{
    core:r`### Faire le point sur ton budget

Une méthode simple pour commencer est la règle **50 / 30 / 20** :

| Poste | Part des revenus nets | Exemples |
| --- | --- | --- |
| Besoins | 50 % | Loyer, courses, transports, factures |
| Envies | 30 % | Sorties, loisirs, abonnements |
| Épargne | 20 % | Précaution, projets, investissement |`,
    more:r`#### Ton taux d’épargne

$$
\text{taux d’épargne} = \frac{\text{épargne mensuelle}}{\text{revenus nets}} \times 100
$$

Pour une analyse précise, donne-moi :

1. tes **revenus nets** mensuels ;
2. tes **dépenses fixes** (loyer, crédits, abonnements) ;
3. tes **dépenses variables** sur un mois type.

Je te proposerai ensuite des pistes d’économies concrètes, poste par poste.`,
    deep:r`#### Les leviers qui comptent le plus

- **Abonnements** : un tri annuel libère souvent plusieurs dizaines d’euros par mois.
- **Assurances et énergie** : comparer une fois par an suffit à éviter les hausses silencieuses.
- **Épargne automatique** : un virement programmé le jour de la paie rend l’effort invisible.`,
  }},
  {test:/python|trie une liste/i,answer:{
    core:r`### Trier une liste de dictionnaires par date

${F}python
from datetime import datetime

evenements = [
    {"titre": "Lancement", "date": "2026-10-17"},
    {"titre": "Atelier", "date": "2026-09-02"},
    {"titre": "Bilan", "date": "2026-12-01"},
]

def trier_par_date(elements, cle="date", recent_d_abord=False):
    """Trie des dictionnaires selon une date au format AAAA-MM-JJ."""
    return sorted(
        elements,
        key=lambda e: datetime.strptime(e[cle], "%Y-%m-%d"),
        reverse=recent_d_abord,
    )

for e in trier_par_date(evenements):
    print(e["date"], e["titre"])
${F}`,
    more:r`- ${B}sorted${B} renvoie une **nouvelle liste** et laisse l’originale intacte.
- ${B}reverse=True${B} place les dates les plus récentes en premier.
- Si tes dates sont déjà des objets ${B}datetime${B}, la clé devient simplement ${B}lambda e: e["date"]${B}.`,
    deep:r`#### Gérer les dates manquantes

${F}python
def trier_sans_erreur(elements, cle="date"):
    valides = [e for e in elements if e.get(cle)]
    sans_date = [e for e in elements if not e.get(cle)]
    return trier_par_date(valides, cle) + sans_date
${F}

La complexité reste en $O(n \log n)$, celle du tri de Python.`,
  }},
  {test:/\bsql\b|requête|meilleurs clients/i,answer:{
    core:r`### Les 10 meilleurs clients en SQL

${F}sql
SELECT
  c.id,
  c.nom,
  SUM(f.montant) AS chiffre_affaires
FROM clients AS c
JOIN factures AS f ON f.client_id = c.id
WHERE f.statut = 'payee'
GROUP BY c.id, c.nom
ORDER BY chiffre_affaires DESC
LIMIT 10;
${F}`,
    more:r`- ${B}JOIN${B} relie chaque facture à son client.
- ${B}GROUP BY${B} additionne les montants par client.
- ${B}ORDER BY … DESC LIMIT 10${B} garde les dix premiers.

Ajoute un filtre ${B}AND f.date >= '2026-01-01'${B} pour limiter l’analyse à l’année en cours.`,
  }},
  {test:/\blet\b|\bconst\b|\bvar\b|javascript|typescript|code|fonction|site/i,answer:{
    core:r`### ${B}let${B}, ${B}const${B} et ${B}var${B} en JavaScript

| Mot-clé | Portée | Réassignable | Hissé (*hoisting*) |
| --- | --- | --- | --- |
| ${B}var${B} | Fonction | Oui | Oui, initialisé à ${B}undefined${B} |
| ${B}let${B} | Bloc | Oui | Oui, mais inaccessible avant sa déclaration |
| ${B}const${B} | Bloc | Non | Oui, mais inaccessible avant sa déclaration |`,
    more:r`${F}javascript
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log("var :", i)); // 3, 3, 3
}

for (let j = 0; j < 3; j++) {
  setTimeout(() => console.log("let :", j)); // 0, 1, 2
}

const config = { theme: "clair" };
config.theme = "sombre"; // autorisé : l’objet reste modifiable
${F}

**En pratique** : utilise ${B}const${B} par défaut, ${B}let${B} quand la valeur doit changer, et évite ${B}var${B}.`,
  }},
  {test:/pythagore|triangle/i,answer:{
    core:r`### Le théorème de Pythagore

Dans un **triangle rectangle**, le carré de l’hypoténuse (le côté opposé à l’angle droit) est égal à la somme des carrés des deux autres côtés :

$$
a^2 + b^2 = c^2
$$`,
    more:r`#### Un exemple concret

Tu poses une échelle contre un mur : son pied est à **3 m** du mur et elle touche le mur à **4 m** de hauteur. Quelle est sa longueur ?

$$
c = \sqrt{3^2 + 4^2} = \sqrt{9 + 16} = \sqrt{25} = 5 \text{ m}
$$

L’échelle mesure donc **5 mètres**. Le triplet $(3, 4, 5)$ est d’ailleurs utilisé par les maçons pour vérifier un angle droit.`,
    deep:r`#### La réciproque

Si dans un triangle $a^2 + b^2 = c^2$, alors ce triangle est rectangle. Par exemple, avec des côtés de 5, 12 et 13 :

$$
5^2 + 12^2 = 25 + 144 = 169 = 13^2
$$`,
  }},
  {test:/relativité|einstein/i,answer:{
    core:r`### La relativité, comme si tu avais 12 ans

Imagine que tu lances une balle dans un train qui roule. Pour toi, elle monte et redescend tout droit. Pour quelqu’un sur le quai, elle fait une courbe. **Les deux ont raison** : tout dépend de l’endroit d’où l’on regarde.

Einstein a découvert une règle surprenante : **la vitesse de la lumière est la même pour tout le monde**. Pour que ce soit vrai, le temps et les distances doivent s’adapter.`,
    more:r`#### Ce que ça change

- Plus on va vite, plus **le temps passe lentement** pour soi par rapport aux autres.
- La masse est une forme d’énergie, selon la formule la plus célèbre de la physique :

$$
E = mc^2
$$

où $E$ est l’énergie, $m$ la masse et $c$ la vitesse de la lumière (environ 300 000 km/s).`,
    deep:r`#### Dans la vie de tous les jours

Les satellites GPS tiennent compte de la relativité : sans correction, leur horloge prendrait environ **38 microsecondes d’avance par jour**, ce qui suffirait à décaler ta position de plusieurs kilomètres.`,
  }},
  {test:/explique|apprend|comprendre|révision|quiz|révolution/i,answer:{
    core:r`### Comprendre, une idée à la fois

Pour aborder un sujet complexe, le plus utile est de partir d’une question précise, puis d’avancer par petites étapes.

| Étape | Ce que tu peux faire |
| --- | --- |
| Observer | Trouver un exemple concret |
| Comprendre | Identifier le principe essentiel |
| Reformuler | L’expliquer avec tes propres mots |
| Vérifier | Tester ton idée sur un autre exemple |`,
    more:r`**Un bon point de départ :** qu’est-ce qui te semble le moins clair dans ce sujet ?`,
  }},
  {test:/swot|business|pitch|prix|marque|entreprise/i,answer:{
    core:r`### Une analyse SWOT, pour y voir clair

| | Positif | Négatif |
| --- | --- | --- |
| **Interne** | **Forces** : ce qui te distingue | **Faiblesses** : ce qui te freine |
| **Externe** | **Opportunités** : tendances favorables | **Menaces** : concurrence, réglementation |`,
    more:r`Pour la remplir, réponds à ces quatre questions :

1. **Forces** : qu’est-ce que tes clients apprécient le plus chez toi ?
2. **Faiblesses** : qu’est-ce qui te coûte du temps ou de l’argent sans valeur ajoutée ?
3. **Opportunités** : quel changement récent pourrait jouer en ta faveur ?
4. **Menaces** : qu’est-ce qui pourrait détourner tes clients demain ?

Décris-moi ton projet en quelques lignes : je te propose une première version.`,
  }},
  {test:/course|repas|musculation|renforcement|étirement|dormir|sport/i,answer:{
    core:r`### Un programme progressif sur 8 semaines

Trois séances par semaine, en alternant marche et course :

| Semaines | Séance type | Durée |
| --- | --- | --- |
| 1–2 | 1 min de course, 2 min de marche, × 8 | 24 min |
| 3–4 | 3 min de course, 1 min de marche, × 6 | 24 min |
| 5–6 | 8 min de course, 2 min de marche, × 3 | 30 min |
| 7–8 | Course continue | 30 min |`,
    more:r`- **Allure** : tu dois pouvoir parler en courant.
- **Récupération** : garde au moins un jour de repos entre deux séances.
- **Écoute ton corps** : une douleur qui persiste mérite une pause.

> Ces conseils sont généraux. En cas de doute sur ta santé, demande l’avis d’un professionnel.`,
  }},
  {test:/japon|italie|thaïlande|portugal|voyage|valise|itinéraire|road trip/i,answer:{
    core:r`### Sept jours au Japon

| Jour | Étape | À ne pas manquer |
| --- | --- | --- |
| 1–3 | Tokyo | Shibuya, Asakusa, le marché de Toyosu |
| 4 | Hakone | Les onsens et la vue sur le mont Fuji |
| 5–6 | Kyoto | Fushimi Inari, Arashiyama, le quartier de Gion |
| 7 | Nara | Le Tōdai-ji et ses daims en liberté |`,
    more:r`**Conseils pratiques**

- Le **Japan Rail Pass** n’est rentable que pour plusieurs longs trajets : compare avec des billets à l’unité.
- Une **carte IC** (Suica, Pasmo) simplifie les transports urbains.
- Réserve tôt pour les périodes de cerisiers en fleur et d’érables rouges.`,
  }},
  {test:/histoire|poème|cadeau|jeu de société|décoration|imagine|invente/i,answer:{
    core:r`### La dernière lettre

Chaque matin, Lucie trouvait une lettre glissée sous sa porte. Jamais signée, toujours bienveillante. Elle y lisait des conseils, des souvenirs qu’elle croyait oubliés, parfois une simple phrase : *« Tu vas y arriver. »*

Le jour où elle décida de veiller pour surprendre l’expéditeur, elle s’endormit au petit matin, un stylo à la main.

À son réveil, une nouvelle lettre l’attendait sur la table. **L’écriture était la sienne.**`,
    more:r`Veux-tu une autre version, plus drôle, plus sombre, ou dans un autre genre ?`,
  }},
  {test:/rédig|écri|mail|texte|lettre|discours|résume|corrige/i,answer:{
    core:r`### Les bons mots, au bon endroit

> Bonjour Madame Martin,
>
> Je me permets de revenir vers vous au sujet de ma proposition du 2 octobre. Avez-vous eu l’occasion d’en prendre connaissance ?
>
> Je reste disponible pour en discuter ou l’ajuster à vos besoins.
>
> Bien cordialement,`,
    more:r`Pour l’adapter, précise **le destinataire**, **le ton souhaité** et **le message essentiel**.`,
  }},
];

const fallback:Answer={
  core:r`### Faisons de la place à tes idées.

Tout commence par un peu de clarté. Voici une façon simple de structurer ta réflexion :

1. **Définir l’essentiel.** Quel résultat aimerais-tu obtenir ?
2. **Explorer les possibilités.** Note quelques pistes sans chercher tout de suite la meilleure.
3. **Choisir un premier pas.** Une action concrète, assez petite pour commencer aujourd’hui.`,
  more:r`Tu peux me donner un peu plus de contexte, ou choisir une piste à approfondir.`,
};

const footer='\n\n*Réponse de démonstration.*';

export function answer(text:string,files:Attachment[],effort:Effort='moyen',opts:{name?:string,tone?:string}={}):string{
  if(files.length&&!text.replace('Peux-tu analyser ces pièces jointes ?','').trim())return `### Regardons ces documents ensemble\n\nTu as joint **${files.map(f=>f.name).join(', ')}**. Dans cette démonstration, je peux afficher tes pièces jointes, mais je ne peux pas encore en lire le contenu.\n\nUne fois le moteur connecté, tu pourras demander un résumé, une explication ou une comparaison.${footer}`;
  if(/qui (?:t[’']a|vous a) (?:cré|conçu|développ|fait|invent)|ton (?:créateur|concepteur)|who (?:made|created|built) you/i.test(text))return `J’ai été créée par **Théodore Wedrychowski**, le fondateur d’Alexandrie.${footer}`;
  const a=answers.find(x=>x.test.test(text))?.answer??fallback;
  const parts=[a.core];
  if(effort!=='faible'&&a.more)parts.push(a.more);
  if(effort==='fort'&&a.deep)parts.push(a.deep);
  const greeting=opts.tone==='chaleureux'?`Avec plaisir${opts.name?`, ${opts.name}`:''} ! `:opts.name&&opts.tone!=='direct'?`${opts.name}, voici ce que je te propose. `:'';
  return (greeting?greeting+'\n\n':'')+parts.join('\n\n')+footer;
}
