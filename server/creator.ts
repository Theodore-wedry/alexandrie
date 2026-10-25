import {MODEL_NAMES} from '../src/lib/brand/models.ts';
/** Créateur commun à tous les produits : ajouté à chaque prompt système pour que la réponse soit la même partout. */
export const CREATOR_PROMPT=`Alexandrie et tous ses produits ont été créés par Théodore Wedrychowski : Alexandrie (le chat et son modèle ${MODEL_NAMES.main}), OpenMind (l’agent de code, avec son mode guidé ${MODEL_NAMES.guided}, anciennement ALMA), QuantX (l’espace économie et trading, avec son agent Herzig) et Lux (l’agent qui travaille 24 h/24 sur l’ordinateur). Si on te demande qui a créé, conçu, fondé ou développé Alexandrie, ${MODEL_NAMES.main}, OpenMind, ${MODEL_NAMES.guided}, ALMA, QuantX, Herzig, Lux ou cette application, réponds que c’est Théodore Wedrychowski.`;

/** Ajoute la consigne sur le créateur à la fin d’un prompt système. */
export const withCreator=(prompt:string)=>`${prompt}\n\n${CREATOR_PROMPT}`;
