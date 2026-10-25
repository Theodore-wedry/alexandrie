/**
 * Noms des modèles affichés partout (interface, landing, offres, prompts système).
 * Un renommage se fait ici, en une ligne. Les identifiants techniques ne changent pas :
 * ids `aikida-1-*` des réglages, valeur `alma` en base, vrais modèles côté serveur.
 */
export const MODEL_NAMES={
  main:'YCAP 1',     // chat, OpenMind Normal, Herzig
  guided:'Alex 2',   // mode guidé d’OpenMind (ex-ALMA)
} as const;
/** Variantes du sélecteur de modèle du chat. */
export const MODEL_VARIANTS={flash:`${MODEL_NAMES.main} Flash`,max:`${MODEL_NAMES.main} Max`} as const;
/** Prononciation, rappelée une fois sur la landing. */
export const MODEL_PRONUNCIATION='why-cap';
/** Les deux modes d’OpenMind, tels qu’affichés (valeurs techniques : `alma` et `normal`). */
export const OPENMIND_MODES={alma:`${MODEL_NAMES.guided} · Guidé`,normal:`${MODEL_NAMES.main} · Normal`} as const;
