import type {Attachment, Effort, Feedback} from '../storage';
import type {ModelId, Tone} from './settings';
import {PROMPT_CATEGORIES} from './prompts';
import {accountStore, initAccount, refreshAccount, setRemaining, signedOut} from './account';

/**
 * Contrat d’échange avec le serveur. Le serveur choisit lui-même le modèle adapté à chaque question :
 * `effort` n’est qu’une préférence (réponse plus rapide ou plus approfondie).
 */
export type ChatAttachment={name:string,type:string,/** Contenu en base64 (images, PDF), seulement pour le dernier message. */data?:string,/** Contenu des fichiers texte. */text?:string};
export type ChatRequest={
  conversationId:string,
  messages:{role:'user'|'assistant',content:string,attachments?:ChatAttachment[]}[],
  effort:Effort,
  /** Modèle choisi dans le sélecteur. */
  model:ModelId,
  personalization:{name?:string,aboutMe?:string,responseStyle?:string,tone:Tone},
  /** Mémoire de l’utilisateur (profil, préférences, souvenirs), jointe à chaque message. */
  memory?:string,
  /** Projet de la conversation : ses instructions s’ajoutent au contexte du modèle. */
  project?:{name:string,instructions:string},
  /** OpenMind : mode guidé `alma`, affiché Alex 2 (ouvert à tous), Normal (« openmind ») ou revue de code. QuantX : réservé aux comptes autorisés (refusé sinon). */
  mode?:'alma'|'openmind'|'review'|'quantx-ask'|'quantx-rules'|'quantx-herzig',
  /** Herzig (QuantX) : écran et graphique ouvert ; le reste du contexte est lu par le serveur. */
  quantx?:{screen:'herzig'|'graphiques'|'strategies',chart?:{ticker:string,tf:string,shown:string[]}},
};

/** Erreur expliquée par le serveur (limite atteinte, budget épuisé…), affichable telle quelle. */
export class ChatError extends Error{
  code:string;
  constructor(message:string,code=''){super(message);this.code=code}
}

/**
 * Contenu des fichiers joints, gardé en mémoire le temps de la session (pas dans le navigateur :
 * un PDF saturerait le stockage local). Les images gardent leur aperçu dans `url`.
 */
const payloads=new Map<string,{data?:string,text?:string}>();
export function storePayload(ref:string,payload:{data?:string,text?:string}){payloads.set(ref,payload)}
export function attachmentPayload(a:Attachment):ChatAttachment{
  const stored=a.ref?payloads.get(a.ref):undefined;
  const data=stored?.data??(a.url?.startsWith('data:')?a.url:undefined);
  return {name:a.name,type:a.type,data:data?.slice(data.indexOf(',')+1),text:stored?.text};
}

/** Vrai quand le serveur est joignable et sa clé API configurée. */
export function apiEnabled(){return initAccount().then(()=>accountStore.get().enabled)}

const sleep=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  if(signal?.aborted)return reject(new DOMException('Arrêté','AbortError'));
  const t=setTimeout(resolve,ms);
  signal?.addEventListener('abort',()=>{clearTimeout(t);reject(new DOMException('Arrêté','AbortError'))},{once:true});
});

/** Flux de morceaux de texte, de taille quelconque : l’interface se charge de les lisser mot par mot. */
export async function* streamChat(req:ChatRequest,signal:AbortSignal):AsyncGenerator<string>{
  if(!await apiEnabled())throw new ChatError('Le service est momentanément indisponible. Réessaie dans un instant.','unavailable');
  const res=await fetch('/api/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});
  if(!res.ok||!res.body){
    const data=await res.json().catch(()=>null);
    if(res.status===401)signedOut();
    if(data?.code==='quota')refreshAccount();
    throw new ChatError(data?.error??'Le service ne répond pas. Réessaie dans un instant.',data?.code??'');
  }
  const left=res.headers.get('X-Quota-Remaining');
  if(left!==null)setRemaining(Number(left));
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  for(;;){const {value,done}=await reader.read();if(done)return;if(value)yield value}
}

const STOP=/^(peux-tu|pourrais-tu|est-ce que tu peux|aide-moi à|aide-moi|explique-moi|dis-moi|donne-moi|propose-moi|fais-moi|crée-moi|écris-moi|rédige|écris|fais|crée|propose|donne|trouve|prépare|construis|organise|invente|imagine|je voudrais|j’aimerais|j'aimerais|comment|quelle est|quelles sont|quel est|quels sont|qu’est-ce que|c’est quoi)\s+/i;
const ARTICLE=/^(un|une|des|le|la|les|l’|l'|du|de|d’|d'|mon|ma|mes|ton|ta|tes|ce|cette|ces)\s*/i;

/** Titre court généré localement, sans appel au modèle (aucun coût supplémentaire). */
export async function generateTitle(firstMessage:string):Promise<string>{
  await sleep(700);
  const known=PROMPT_CATEGORIES.flatMap(c=>c.prompts).find(p=>firstMessage.trim().startsWith(p.text.trim()));
  if(known)return known.title;
  let s=firstMessage.replace(/\s+/g,' ').replace(/[?!.:…]+$/,'').trim();
  for(let i=0;i<3;i++)s=s.replace(STOP,'').replace(ARTICLE,'');
  const words=s.split(' ').filter(Boolean).slice(0,5);
  while(words.length>1&&/^(de|du|des|à|au|aux|en|et|ou|pour|sur|avec|le|la|les|un|une|mon|ma|mes)$/i.test(words[words.length-1]))words.pop();
  const title=words.join(' ').replace(/[,;]$/,'');
  if(!title)return 'Nouvelle conversation';
  return title.charAt(0).toLocaleUpperCase('fr')+title.slice(1);
}

/** Retour 👍 / 👎 sur une réponse. À brancher sur `/api/feedback`. */
export async function sendFeedback(_messageId:string,_value:Feedback|null){}
