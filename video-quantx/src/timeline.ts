// Le film est calé sur la musique (128 BPM). Tout est exprimé en temps (beats) depuis le premier drop (10 s).
// Les plans d'origine gardent leurs repères (SHOT, ACTS…) ; les nouveaux plans (visite, stratégies, 24 h/24)
// s'intercalent entre eux, et toNew / toOrig font la correspondance. Le film dure 170,5 beats (≈ 90 s).
export const FPS = 60;
export const BPM = 128;
export const DROP = 10; // s — premier drop
export const BEAT = 60 / BPM;
export const START = -DROP / BEAT; // beat à t = 0 (−21,33)
export const END = 170.5;
export const sec = (b: number) => DROP + b * BEAT;
export const frameOf = (b: number) => Math.round(sec(b) * FPS);
export const beatOf = (frame: number) => (frame / FPS - DROP) / BEAT;
export const DURATION = frameOf(END);
/** Beat d'origine → beat du film (on décale tout ce qui suit chaque nouveau plan). */
export const toNew = (o: number) => o + (o >= 44 ? 90 : o >= 24 ? 54 : o >= 16 ? 34 : 0);
/** Beat du film → beat d'origine, ou null pendant un nouveau plan. */
export const toOrig = (b: number) => (b < 16 ? b : b < 50 ? null : b < 58 ? b - 34 : b < 78 ? null : b < 98 ? b - 54 : b < 134 ? null : b - 90);
/** Les nouveaux plans, en beats du film. */
export const NEW = {
  home: [16, 30], // Accueil : indices, hausses / baisses, news
  folio: [30, 37], // Portefeuille
  chart: [37, 50], // Graphique : tous les outils
  build: [58, 68], // l'indicateur se construit : code, couches, test, scanner
  strat: [68, 78], // Stratégies : une phrase devient des règles, on l'enregistre, on l'active
  explain: [98, 106], // Herzig t'explique pourquoi ça bouge
  choose: [106, 116], // tu choisis avec lui comment gérer ton argent
  night: [116, 122], // exemple : 3 h 12, Herzig veille
  phone: [122, 134], // le matin, on lui parle depuis son téléphone
} as const;

export const SHOT = {
  signal: [START, -13], // 0:00 le pixel, la courbe
  letter: [-13, -6], // 0:04 le X
  riser: [-6, 0], // 0:07 le vortex
  terminal: [0, 8], // 0:10 drop, l'interface
  city: [8, 16], // 0:14 la ville du marché
  indicator: [16, 24], // 0:17 l'indicateur
  arrival: [24, 32], // 0:21 Herzig
  herzig: [32, 44], // 0:25 second drop
  home: [44, 52], // 0:31 un trader à domicile
  logo: [52, 62], // 0:34 le logo
  date: [62, 67.5], // la date, en grand
  final: [67.5, 80.5], // 6 s : le symbole tourne, QuantX et la date restent
} as const;

/** Battements de cœur (doubles) du début. */
export const HEART = [-20, -18, -16, -14];
export const SPIKE = -13.5; // la courbe s'envole
export const CROSS = -12.75; // la seconde ligne la croise : le X
export const SHATTER = -10.5; // le X éclate
export const FLASHES = [-4, -3, -2, -1.5, -1, -0.75, -0.5, -0.25];
export const LOCKS = [0.75, 1.25, 1.75, 2.25, 2.75, 3.25]; // les panneaux s'emboîtent
export const ORBIT = [3.5, 6.5];
export const TYPE = [16.5, 19.5];
export const WEAVE = [19.75, 21.5];
export const SLAM = [22, 23];
export const SILENCE = [24, 25];
export const HERZIG_NAME = 28;
export const DROP2 = 32;
export const ACTS = [32, 35, 38, 41];
export const TABS = [45, 46, 47, 48];
export const HOME_TEXT = 49;
export const IMPLODE = 52;
export const BLACK = 53;
export const IMPACT = 54;
export const LOCK = 57;
export const PULSE = 62; // coupe sur la date
export const DATE_LINE = 62.25; // « Disponible le »
export const DATE_DAY = 63; // « 15 »
export const DATE_MONTH = 63.5; // « novembre », lettre à lettre
export const DATE_DOT = 64.5;
export const FINAL = 67.5;
