import type {Attachment, Effort, Feedback} from '../storage';
import type {Tone} from './settings';
import {answer} from '../mock-model';
import {PROMPT_CATEGORIES} from './prompts';

/**
 * Contrat d’échange avec le serveur. `effort` est transmis tel quel : le serveur choisira
 * le budget de réflexion du modèle en fonction de ce niveau.
 */
export type ChatRequest={
  conversationId:string,
  messages:{role:'user'|'assistant',content:string,attachments?:Pick<Attachment,'name'|'type'>[]}[],
  effort:Effort,
  personalization:{name?:string,aboutMe?:string,responseStyle?:string,tone:Tone},
  /** Mémoire de l’utilisateur (profil, préférences, souvenirs), jointe à chaque message. */
  memory?:string,
};

/** Passe à true quand `/api/chat` renvoie la réponse en flux texte (chunked ou SSE converti). */
export const API_ENABLED=false;

const sleep=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  if(signal?.aborted)return reject(new DOMException('Arrêté','AbortError'));
  const t=setTimeout(resolve,ms);
  signal?.addEventListener('abort',()=>{clearTimeout(t);reject(new DOMException('Arrêté','AbortError'))},{once:true});
});

/** Flux de morceaux de texte, de taille quelconque : l’interface se charge de les lisser mot par mot. */
export async function* streamChat(req:ChatRequest,signal:AbortSignal):AsyncGenerator<string>{
  if(!API_ENABLED){yield* mockStream(req,signal);return}
  const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});
  if(!res.ok||!res.body)throw new Error(`HTTP ${res.status}`);
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  for(;;){const {value,done}=await reader.read();if(done)return;if(value)yield value}
}

const THINKING_DELAY:Record<Effort,number>={faible:500,moyen:1200,fort:2800};

async function* mockStream(req:ChatRequest,signal:AbortSignal){
  const last=[...req.messages].reverse().find(m=>m.role==='user');
  const text=answer(last?.content??'',(last?.attachments??[]) as Attachment[],req.effort,{name:req.personalization.name,tone:req.personalization.tone});
  await sleep(THINKING_DELAY[req.effort]+Math.random()*300,signal);
  // Découpe irrégulière, comme un vrai flux réseau.
  for(let i=0;i<text.length;){
    const size=4+Math.floor(Math.random()*14);
    yield text.slice(i,i+size);
    i+=size;
    await sleep(22+Math.random()*30,signal);
  }
}

const STOP=/^(peux-tu|pourrais-tu|est-ce que tu peux|aide-moi à|aide-moi|explique-moi|dis-moi|donne-moi|propose-moi|fais-moi|crée-moi|écris-moi|rédige|écris|fais|crée|propose|donne|trouve|prépare|construis|organise|invente|imagine|je voudrais|j’aimerais|j'aimerais|comment|quelle est|quelles sont|quel est|quels sont|qu’est-ce que|c’est quoi)\s+/i;
const ARTICLE=/^(un|une|des|le|la|les|l’|l'|du|de|d’|d'|mon|ma|mes|ton|ta|tes|ce|cette|ces)\s*/i;

/** Titre court généré automatiquement. Simulé : sera produit par le modèle côté serveur. */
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
