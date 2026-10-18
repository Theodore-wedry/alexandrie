/**
 * Outil « poser_question » d’OpenMind : au lieu d’une question en texte libre, le modèle propose 2 à 4 choix.
 * L’appel est transmis au navigateur dans le flux de texte, sous forme d’un bloc ```question {json}```,
 * que l’interface affiche en carte cliquable (le choix revient comme message de l’utilisateur).
 */
export const QUESTION_TOOL={
  name:'poser_question',
  description:'Pose UNE question à l’utilisateur sous forme de carte cliquable, avec 2 à 4 choix courts. Un champ « Autre » est ajouté automatiquement. Utilise-le plutôt qu’une question en texte libre. Après l’appel, arrête-toi : la réponse de l’utilisateur arrivera dans son prochain message.',
  input_schema:{
    type:'object' as const,
    properties:{
      question:{type:'string',description:'La question, courte.'},
      choix:{type:'array',items:{type:'string'},minItems:2,maxItems:4,description:'2 à 4 réponses possibles, courtes.'},
    },
    required:['question','choix'],
  },
};

/** Bloc transmis au navigateur, ou null si l’appel est inutilisable. */
export function questionBlock(rawInput:string):string|null{
  let input:unknown;
  try{input=JSON.parse(rawInput||'{}')}catch{return null}
  const q=input as {question?:unknown,choix?:unknown};
  const question=typeof q.question==='string'?q.question.trim().slice(0,300):'';
  const choix=Array.isArray(q.choix)?q.choix.filter((c):c is string=>typeof c==='string'&&c.trim()!=='').map(c=>c.trim().slice(0,120)).slice(0,4):[];
  if(!question||choix.length<2)return null;
  return `\n\n\`\`\`question\n${JSON.stringify({question,choix})}\n\`\`\`\n`;
}
