import type {Settings, Tier} from './config.ts';

/**
 * Classement local, instantané et gratuit (aucun appel à une IA) de la complexité d’une demande.
 * Haiku : questions simples et fermées. Sonnet : par défaut. Opus : raisonnements avancés, au-delà d’un score.
 * La longueur du texte n’entre pas dans le score : seuls comptent la nature de la demande, son contexte et les documents joints.
 */
export type RouteAttachment={kind:'image'|'pdf'|'text',bytes:number};
export type RouteInput={
  text:string,
  attachments:RouteAttachment[],
  /** Niveau utilisé pour la réponse précédente de la conversation. */
  previousTier?:Tier,
  /** Nombre de messages déjà échangés dans la conversation. */
  historyTurns:number,
};
export type Classification={tier:Tier,score:number,reasons:string[],followUp:boolean};

export const normalize=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’`]/g,'\'');

const HAIKU_PATTERNS:[RegExp,string][]=[
  [/\bdefinition (de |du |des |d')/,'définition'],
  [/\b(que|qu'est-ce que|qu'est ce que) (veut dire|signifie)\b/,'définition'],
  [/^(c'?est quoi|qu'est-ce qu'(un|une)|qu'est ce qu'(un|une)) /,'définition'],
  [/\b(tradui[st]|traduire|traduction|translate)\b/,'traduction'],
  [/\b(corrige|corriger|correction|verifie)\b.{0,40}\b(orthographe|fautes?|grammaire|accords?)\b/,'orthographe'],
  [/^(reformule|reecris|paraphrase)\b/,'reformulation'],
  [/\b(synonymes?|antonymes?|contraire) (de|du|d')\b/,'vocabulaire'],
  [/^conjugue\b|\bpluriel de\b|\bfeminin de\b/,'grammaire'],
  [/^(qui (a|est|etait|etaient)|quand (a|est|etait)|en quelle annee|ou se trouve|quelle est la (capitale|date|monnaie|formule chimique)|quel est le symbole)\b/,'question factuelle'],
];

/** Demandes qui méritent une vraie explication : jamais confiées à Haiku. */
const SONNET_SIGNAL=/\b(explique|expliquer|explication|pourquoi|comment|exercice|resous|resoudre|resolution|calcule|calculer|redige|rediger|redaction|dissertation|commentaire|resume|resumer|analyse|analyser|compare|comparer|plan|argumente|methode|etapes?|cours|fiche|probleme|equation|derivee?|fonction|exemple|aide-moi|aide moi|corrige mon|developpe|justifie)\b/;

/** Poids de complexité : seuls les sujets réellement avancés font basculer vers Opus. */
const OPUS_SIGNALS:[RegExp,number,string][]=[
  [/\b(demontre[rz]?|prouve[rz]?|demonstration)\b/,2,'démonstration'],
  [/\bpar recurrence\b/,2,'récurrence'],
  [/\bintegrales? (double|triple|impropre|curviligne)|\bpar parties\b|\bchangement de variables?\b/,2,'intégration avancée'],
  [/\bequations? differentielles?\b/,3,'équations différentielles'],
  [/\bseries? (entieres?|de fourier|numeriques?)\b|\btransformee de (fourier|laplace)\b/,3,'séries et transformées'],
  [/\b(converge uniformement|convergence (uniforme|normale|absolue)|rayon de convergence)\b/,2,'convergence'],
  [/\b(diagonalis\w*|valeurs? propres?|vecteurs? propres?|endomorphisme|espace vectoriel|noyau et image)\b/,2,'algèbre linéaire'],
  [/\b(topologie|borne superieure|suite de cauchy|compacite)\b/,2,'analyse avancée'],
  [/\b(multiplicateurs? de lagrange|optimisation sous contraintes?|derivees? partielles?)\b/,3,'optimisation'],
  [/\b(probabilites? conditionnelles?|loi normale|esperance|variance|loi binomiale|chaine de markov)\b/,1,'probabilités'],
  [/\b(congruences?|arithmetique modulaire|pgcd|nombres premiers)\b/,1,'arithmétique'],
  [/\b(nombres? complexes?|limites?|asymptote)\b/,1,'analyse'],
  [/\b(mecanique quantique|schrodinger|fonction d'onde)\b/,3,'physique quantique'],
  [/\b(relativite|thermodynamique|entropie|enthalpie)\b/,2,'physique avancée'],
  [/\b(electromagnetisme|equations de maxwell|induction electromagnetique|regime transitoire|circuit rlc)\b/,2,'électromagnétisme'],
  [/\b(mecanisme reactionnel|cinetique chimique|chimie organique|stereochimie|oxydoreduction)\b/,2,'chimie avancée'],
  [/\b(hardy-weinberg|genetique des populations|mecanique des fluides)\b/,2,'sciences avancées'],
  [/\b(rigoureusement|demonstration complete|justifie (chaque|toutes les) etapes?)\b/,2,'rigueur demandée'],
  [/\b(en deduire|en deduit|question precedente|en utilisant (le|ce) resultat|a l'aide de la question)\b/,2,'questions liées'],
  [/\b(concours|prepa|cpge|partiel|olympiades?)\b/,2,'niveau concours'],
];
const SIMPLE_ASK=/\b(simplement|rapidement|en bref|en une phrase|version courte|vite fait)\b/;
const FOLLOW_UP=/^(et |mais |pourquoi|je (ne )?comprends? pas|j'ai pas compris|je n'ai pas compris|explique (encore|mieux|plus|autrement)|continue|la suite|peux-tu (developper|detailler|reprendre)|et (pour|la|le|si|les))|\b(question|exercice) \d+\b|\bla (premiere|deuxieme|troisieme|derniere) question\b/;
const THANKS=/^(merci|ok|d'accord|super|top|parfait|genial|cool)\b[\s!.]*$/;

const RANK:Record<Tier,number>={haiku:0,sonnet:1,opus:2};
export const maxTier=(a:Tier,b:Tier)=>RANK[a]>=RANK[b]?a:b;

export function classify(input:RouteInput,settings:Pick<Settings,'opusThreshold'|'extraOpusKeywords'|'extraHaikuKeywords'>&Partial<Pick<Settings,'defaultTier'>>):Classification{
  const text=normalize(input.text.trim());
  const reasons:string[]=[];
  let score=0;

  for(const [re,weight,label] of OPUS_SIGNALS)if(re.test(text)){score+=weight;reasons.push(label)}
  for(const kw of settings.extraOpusKeywords)if(kw&&text.includes(normalize(kw))){score+=2;reasons.push(`mot-clé admin : ${kw}`)}

  // Plusieurs sous-questions qui s’enchaînent.
  const parts=(input.text.match(/(^|\n)\s*(\d{1,2}\s?[.)]|[a-h]\)|question \d+)/gi)??[]).length;
  if(parts>=5){score+=3;reasons.push(`${parts} sous-questions`)}
  else if(parts>=3){score+=2;reasons.push(`${parts} sous-questions`)}

  // Densité d’écriture mathématique (symboles, LaTeX), indépendante de la longueur du texte.
  const symbols=(input.text.match(/[∫∑∏√∂∞≤≥≠∈∀∃⇒⇔]|\\(frac|int|sum|lim|sqrt|partial|infty|forall|exists)|\$/g)??[]).length;
  if(symbols>=15){score+=2;reasons.push('écriture mathématique dense')}
  else if(symbols>=6){score+=1;reasons.push('écriture mathématique')}

  const pdfs=input.attachments.filter(a=>a.kind==='pdf');
  if(pdfs.length&&/\b(analyse approfondie|critique|commentaire compose|synthese de documents|compare (les|ces) documents)\b/.test(text)){score+=2;reasons.push('analyse de document difficile')}
  if(pdfs.length>=2){score+=1;reasons.push('plusieurs documents')}

  if(SIMPLE_ASK.test(text)&&score>0){score=Math.max(0,score-2);reasons.push('réponse simple demandée')}

  const followUp=input.historyTurns>0&&FOLLOW_UP.test(text);
  const thanks=THANKS.test(text);

  let tier:Tier;
  const haikuHit=HAIKU_PATTERNS.find(([re])=>re.test(text))?.[1]??settings.extraHaikuKeywords.find(kw=>kw&&text.includes(normalize(kw)));
  const questions=(text.match(/\?/g)??[]).length;
  const heavyFiles=input.attachments.some(a=>a.kind!=='text');
  if(score>=settings.opusThreshold){tier='opus';reasons.push(`score ${score} ≥ ${settings.opusThreshold}`)}
  else if(thanks){tier='haiku';reasons.push('remerciement')}
  else if(haikuHit&&!SONNET_SIGNAL.test(text)&&score===0&&!heavyFiles&&questions<=1){tier='haiku';reasons.push(`question simple (${haikuHit})`)}
  // Cas général : le niveau par défaut ; au moins Sonnet dès qu’un signal de complexité existe.
  else{const base=settings.defaultTier??'sonnet';tier=score>0?maxTier(base,'sonnet'):base;reasons.push(score?`score ${score}`:'cas général')}

  // Une question de suivi garde au moins le niveau de la réponse précédente.
  if(followUp&&!thanks&&input.previousTier&&RANK[input.previousTier]>RANK[tier]){
    tier=input.previousTier;reasons.push('suite de la conversation');
  }
  if(heavyFiles&&tier==='haiku'){tier='sonnet';reasons.push('document joint')}
  return {tier,score,reasons,followUp};
}
