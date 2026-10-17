/**
 * Modèles, tarifs officiels et réglages par défaut du routage.
 * Tarifs vérifiés le 12/10/2026 sur https://platform.claude.com/docs/en/about-claude/pricing (USD par million de jetons).
 * Ces identifiants ne quittent jamais le serveur : le navigateur ne voit que la marque Alexandrie.
 */
export type Tier='haiku'|'sonnet'|'opus';
export const TIERS:Tier[]=['haiku','sonnet','opus'];
export type Effort='low'|'medium'|'high'|'xhigh'|'max';
export const EFFORTS:Effort[]=['low','medium','high','xhigh','max'];

export const MODEL_IDS:Record<Tier,string>={
  haiku:'claude-haiku-5-5',
  sonnet:'claude-sonnet-5-5',
  opus:'claude-opus-5-5',
};

/** input, écriture de cache (5 min), lecture de cache, output — en USD par million de jetons. */
export type Price={input:number,cacheWrite:number,cacheRead:number,output:number};
const PRICES:Record<string,Price>={
  'claude-haiku-5-5':{input:.10,cacheWrite:.125,cacheRead:.01,output:.50},
  'claude-sonnet-5-5':{input:2,cacheWrite:2.50,cacheRead:.10,output:10},
  'claude-opus-5-5':{input:4,cacheWrite:5,cacheRead:.20,output:20},
  // Modèles qui peuvent répondre via le repli de sécurité.
  'claude-opus-5':{input:5,cacheWrite:6.25,cacheRead:.50,output:25},
  'claude-opus-4-8':{input:5,cacheWrite:6.25,cacheRead:.50,output:25},
  'claude-sonnet-5':{input:2,cacheWrite:2.50,cacheRead:.20,output:10},
  'claude-fable-5-1':{input:10,cacheWrite:12.50,cacheRead:.25,output:50},
};
/** Haiku 5.5 au-delà de 100 000 jetons de prompt. */
const HAIKU_LONG:Price={input:.50,cacheWrite:.625,cacheRead:.05,output:2.50};
/** Modèle inconnu : on compte au tarif le plus élevé, pour ne jamais sous-estimer la dépense. */
const UNKNOWN:Price={input:10,cacheWrite:12.50,cacheRead:1,output:50};

export function priceFor(model:string,promptTokens=0):Price{
  if(model==='claude-haiku-5-5'&&promptTokens>100_000)return HAIKU_LONG;
  return PRICES[model]??UNKNOWN;
}

export type Settings={
  /** Requêtes par étudiant et par jour (fuseau Europe/Paris). */
  dailyLimit:number,
  /** Les administrateurs ne sont pas limités. */
  adminUnlimited:boolean,
  /** Plafond global : plus aucune requête quand il est atteint. */
  budgetEur:number,
  /** Conversion des coûts facturés en dollars. Réglé un peu haut par prudence : ajuste-le au taux réel. */
  eurPerUsd:number,
  haikuEnabled:boolean,
  sonnetEnabled:boolean,
  opusEnabled:boolean,
  /** Niveau des questions sans signal net, et cible de repli quand le niveau choisi n’est pas possible. */
  defaultTier:Tier,
  /** Part maximale de requêtes Opus (0,10 = 10 %). */
  opusMaxShare:number,
  /** Budget réservé à Opus, inclus dans le budget global. */
  opusBudgetEur:number,
  /** Plafonds propres à Haiku et Sonnet, inclus dans le budget global. null : pas de plafond propre. */
  haikuBudgetEur:number|null,
  sonnetBudgetEur:number|null,
  /** Score de complexité à partir duquel Opus est envisagé. */
  opusThreshold:number,
  /** Mots-clés ajoutés par l’admin (une expression par ligne). */
  extraOpusKeywords:string[],
  extraHaikuKeywords:string[],
  maxTokens:Record<Tier,number>,
  effort:Record<Tier,Effort>,
  /** Nombre de messages précédents renvoyés au modèle, et taille maximale de chacun. */
  historyMessages:number,
  historyChars:number,
  /** Cache de prompt, seulement quand le contexte est assez long pour être rentable. */
  promptCaching:boolean,
  /** Relance sur un autre modèle si un filtre de sécurité refuse (Sonnet et Opus). */
  fallbacks:boolean,
  /** Taille maximale d’un fichier joint, en Mo. */
  maxAttachmentMb:number,
};

export const DEFAULT_SETTINGS:Settings={
  dailyLimit:5,
  adminUnlimited:true,
  budgetEur:5,
  eurPerUsd:.95,
  haikuEnabled:true,
  sonnetEnabled:true,
  opusEnabled:true,
  defaultTier:'sonnet',
  opusMaxShare:.10,
  opusBudgetEur:1.5,
  haikuBudgetEur:null,
  sonnetBudgetEur:null,
  opusThreshold:4,
  extraOpusKeywords:[],
  extraHaikuKeywords:[],
  maxTokens:{haiku:3000,sonnet:8000,opus:16000},
  effort:{haiku:'low',sonnet:'medium',opus:'high'},
  historyMessages:6,
  historyChars:2500,
  promptCaching:true,
  fallbacks:true,
  maxAttachmentMb:5,
};

/** Garde des réglages cohérents, quoi que l’admin envoie. */
export function sanitizeSettings(input:Partial<Settings>,base:Settings=DEFAULT_SETTINGS):Settings{
  const num=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
  const bool=(v:unknown,fallback:boolean)=>typeof v==='boolean'?v:fallback;
  const words=(v:unknown,fallback:string[])=>Array.isArray(v)?v.filter((w):w is string=>typeof w==='string').map(w=>w.trim().toLowerCase()).filter(Boolean).slice(0,200):fallback;
  const effort=(v:unknown,fallback:Effort)=>EFFORTS.includes(v as Effort)?v as Effort:fallback;
  const nullable=(v:unknown,fallback:number|null)=>v===null?null:typeof v==='number'&&Number.isFinite(v)?Math.min(100_000,Math.max(0,v)):fallback;
  const s={...base,...input};
  const enabled={haiku:bool(s.haikuEnabled,base.haikuEnabled),sonnet:bool(s.sonnetEnabled,base.sonnetEnabled),opus:bool(s.opusEnabled,base.opusEnabled)};
  // Au moins un modèle reste actif : à défaut, Sonnet est réactivé.
  if(!enabled.haiku&&!enabled.sonnet&&!enabled.opus)enabled.sonnet=true;
  return {
    dailyLimit:Math.round(num(s.dailyLimit,0,1000,base.dailyLimit)),
    adminUnlimited:bool(s.adminUnlimited,base.adminUnlimited),
    budgetEur:num(s.budgetEur,0,100_000,base.budgetEur),
    eurPerUsd:num(s.eurPerUsd,.1,10,base.eurPerUsd),
    haikuEnabled:enabled.haiku,
    sonnetEnabled:enabled.sonnet,
    opusEnabled:enabled.opus,
    defaultTier:TIERS.includes(s.defaultTier)?s.defaultTier:base.defaultTier,
    opusMaxShare:num(s.opusMaxShare,0,1,base.opusMaxShare),
    opusBudgetEur:num(s.opusBudgetEur,0,100_000,base.opusBudgetEur),
    haikuBudgetEur:nullable(s.haikuBudgetEur,base.haikuBudgetEur),
    sonnetBudgetEur:nullable(s.sonnetBudgetEur,base.sonnetBudgetEur),
    opusThreshold:num(s.opusThreshold,1,20,base.opusThreshold),
    extraOpusKeywords:words(s.extraOpusKeywords,base.extraOpusKeywords),
    extraHaikuKeywords:words(s.extraHaikuKeywords,base.extraHaikuKeywords),
    maxTokens:{
      haiku:Math.round(num(s.maxTokens?.haiku,500,64_000,base.maxTokens.haiku)),
      sonnet:Math.round(num(s.maxTokens?.sonnet,1000,64_000,base.maxTokens.sonnet)),
      opus:Math.round(num(s.maxTokens?.opus,1000,64_000,base.maxTokens.opus)),
    },
    effort:{
      haiku:effort(s.effort?.haiku,base.effort.haiku),
      sonnet:effort(s.effort?.sonnet,base.effort.sonnet),
      opus:effort(s.effort?.opus,base.effort.opus),
    },
    historyMessages:Math.round(num(s.historyMessages,0,40,base.historyMessages)),
    historyChars:Math.round(num(s.historyChars,200,50_000,base.historyChars)),
    promptCaching:bool(s.promptCaching,base.promptCaching),
    fallbacks:bool(s.fallbacks,base.fallbacks),
    maxAttachmentMb:num(s.maxAttachmentMb,.1,30,base.maxAttachmentMb),
  };
}
