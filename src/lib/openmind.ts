import {read, save, uid} from '../storage';

export type OpenMindMode='normal'|'alma';
/** `images` : noms des images jointes à ce message (dans le dossier images/ du projet). */
export type OpenMindMessage={id:string,role:'user'|'assistant',text:string,error?:string,images?:string[]};
/** Image du projet : son chemin (images/stade.jpg) et son contenu, réduit pour tenir dans le navigateur. */
export type ProjectImage={name:string,url:string};
export type OpenMindProject={id:string,mode:OpenMindMode,messages:OpenMindMessage[],images?:ProjectImage[]};
export type CodeFile={name:string,lang:string,code:string};
export type Question={question:string,choix:string[]};

const KEY='alexandrie-openmind';
export const newProject=(mode:OpenMindMode):OpenMindProject=>({id:uid(),mode,messages:[]});
export const loadProject=():OpenMindProject=>{
  const p=read<OpenMindProject|null>(KEY,null);
  // Un projet vide repart en mode ALMA, le mode guidé proposé par défaut.
  if(!p||!Array.isArray(p.messages)||!p.messages.length)return newProject('alma');
  return {...p,messages:p.messages.filter(m=>m.text||m.error)};
};
export const saveProject=(p:OpenMindProject)=>save(KEY,p);

const FENCE=/```([^\n`]*)\n([\s\S]*?)(?:\n```|$)/g;
const QUESTION=/```question\n([\s\S]*?)\n```/g;

/** Texte d’une réponse sans ses questions, et sans un bloc question encore incomplet pendant le streaming. */
export function splitQuestions(text:string):{text:string,questions:Question[]}{
  const questions:Question[]=[];
  let out=text.replace(QUESTION,(_,json:string)=>{
    try{const q=JSON.parse(json);if(typeof q.question==='string'&&Array.isArray(q.choix))questions.push({question:q.question,choix:q.choix.map(String)})}catch{}
    return '';
  });
  const open=out.lastIndexOf('```question');
  if(open>=0)out=out.slice(0,open);
  return {text:out.trim(),questions};
}

const EXT:Record<string,string>={html:'html',php:'php',css:'css',js:'js',javascript:'js',json:'json'};

/**
 * Fichiers du projet, extraits des blocs de code des réponses (```html index.php).
 * Un fichier redonné remplace l’ancien : on obtient l’état après la dernière étape.
 */
export function extractFiles(messages:OpenMindMessage[]):{files:CodeFile[],latest:string|null}{
  const files=new Map<string,CodeFile>();
  let latest:string|null=null;
  for(const m of messages){
    if(m.role!=='assistant')continue;
    for(const [,info,code] of m.text.matchAll(FENCE)){
      const [lang='',name]=info.trim().split(/\s+/);
      if(lang==='question'||!code.trim())continue;
      const l=lang.toLowerCase();
      const file=name&&/^[\w.-]+\.\w+$/.test(name)?name:EXT[l]?(l==='html'||l==='php'?'index':l==='css'?'style':'script')+'.'+EXT[l]:null;
      if(!file)continue;
      files.set(file,{name:file,lang:l||file.split('.').pop()!,code});
      latest=file;
    }
  }
  return {files:[...files.values()],latest};
}

/* ───────── Images jointes ───────── */
export const IMAGE_TYPES=['image/jpeg','image/png','image/webp'];
export const MAX_IMAGE_BYTES=8*1024*1024;
const MAX_SIDE=1600;

/** Nom simple pour le dossier images/ : minuscules, sans accent ni espace (« Photo Stade.JPG » → images/photo-stade.jpg). */
export function imageName(fileName:string,taken:string[]){
  const dot=fileName.lastIndexOf('.');
  const ext=(dot>0?fileName.slice(dot+1):'jpg').toLowerCase().replace('jpeg','jpg');
  const base=(dot>0?fileName.slice(0,dot):fileName).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'image';
  let name=`images/${base}.${ext}`;
  for(let i=2;taken.includes(name);i++)name=`images/${base}-${i}.${ext}`;
  return name;
}

/** Image réduite à 1600 px de côté au plus (PNG gardé en PNG pour la transparence, sinon JPEG ou WebP). */
export async function shrinkImage(file:File):Promise<{url:string,type:string}>{
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,MAX_SIDE/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const type=file.type==='image/png'||file.type==='image/webp'?file.type:'image/jpeg';
  return {url:canvas.toDataURL(type,.85),type};
}

export const isPage=(name:string)=>/\.(html?|php)$/i.test(name);

const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);

/**
 * Page à afficher dans l’aperçu (iframe sandbox, srcdoc) : PHP retiré, CSS et JS du projet intégrés,
 * images jointes affichées, images absentes remplacées par un cadre gris à leur nom, liens entre pages interceptés.
 */
export function buildPreview(page:string,files:CodeFile[],images:ProjectImage[]=[]):string{
  const byName=new Map(files.map(f=>[f.name.toLowerCase(),f]));
  const imageUrl=(src:string)=>images.find(i=>i.name.toLowerCase()===src.trim().replace(/^\.?\//,'').toLowerCase())?.url;
  const source=byName.get(page.toLowerCase())?.code??'';
  const html=source.replace(/<\?(?:php|=)?[\s\S]*?(?:\?>|$)/gi,'');
  const doc=new DOMParser().parseFromString(html,'text/html');
  const local=(url:string|null)=>!!url&&!/^(https?:|data:|blob:|\/\/|#|mailto:|tel:)/i.test(url.trim());
  doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach(link=>{
    const f=byName.get(link.getAttribute('href')!.trim().toLowerCase());
    if(!f)return;
    const style=doc.createElement('style');style.textContent=f.code;link.replaceWith(style);
  });
  doc.querySelectorAll('script[src]').forEach(script=>{
    const f=byName.get(script.getAttribute('src')!.trim().toLowerCase());
    if(!f)return;
    const inline=doc.createElement('script');inline.textContent=f.code;script.replaceWith(inline);
  });
  doc.querySelectorAll('img').forEach(img=>{
    const src=img.getAttribute('src');
    if(src&&!local(src))return;
    const found=src?imageUrl(src):undefined;
    if(found){img.setAttribute('src',found);return}
    const box=doc.createElement('span');
    box.setAttribute('data-om-missing','');
    box.setAttribute('style',(img.getAttribute('style')??'')+';'+['width','height'].map(d=>img.getAttribute(d)?`${d}:${/^\d+$/.test(img.getAttribute(d)!)?img.getAttribute(d)+'px':img.getAttribute(d)};`:'').join(''));
    box.textContent=src||'image';
    img.replaceWith(box);
  });
  const style=doc.createElement('style');
  style.textContent='[data-om-missing]{display:inline-flex;align-items:center;justify-content:center;min-width:90px;min-height:55px;padding:6px 10px;box-sizing:border-box;vertical-align:middle;background:#d9d9d6;color:#55575a;border:1px dashed #9a9c9f;border-radius:6px;font:12px/1.3 system-ui,sans-serif;overflow:hidden;word-break:break-all}';
  doc.head.prepend(style);
  // Navigation entre les pages du projet : l’iframe demande au parent d’afficher l’autre fichier.
  const nav=doc.createElement('script');
  nav.textContent=`document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href');if(/^(https?:|mailto:|tel:|\\/\\/)/i.test(h))return;e.preventDefault();if(h.charAt(0)!=='#')parent.postMessage({openmind:'open',file:h.split(/[?#]/)[0]},'*')});document.addEventListener('submit',function(e){e.preventDefault()});`;
  doc.body.append(nav);
  return '<!doctype html>\n'+doc.documentElement.outerHTML;
}

export const placeholderPage=(text:string)=>`<!doctype html><body style="margin:0;height:100vh;display:grid;place-items:center;text-align:center;padding:0 24px;box-sizing:border-box;font:14px system-ui,sans-serif;color:#8f9590;background:#fafaf8">${escapeHtml(text)}</body>`;

/* ───────── Tarifs : ALMA gratuit, Normal payant (comptes listés côté serveur) ───────── */
export type OpenMindAccess={pricing:boolean,priceCents:number,priceLabel:string,unlocked:boolean,billing:boolean};
export const FREE_ACCESS:OpenMindAccess={pricing:false,priceCents:0,priceLabel:'',unlocked:true,billing:false};

export async function fetchOpenMindAccess():Promise<OpenMindAccess>{
  try{
    const res=await fetch('/api/openmind/access',{credentials:'same-origin'});
    return res.ok?await res.json() as OpenMindAccess:FREE_ACCESS;
  }catch{return FREE_ACCESS}
}

/** Paiement Stripe du mode Normal : renvoie l’adresse de paiement, ou le message à afficher. */
export async function startNormalCheckout():Promise<{url:string}|{error:string}>{
  try{
    const res=await fetch('/api/billing/openmind-checkout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
    const data=await res.json().catch(()=>null) as {url?:string,error?:string}|null;
    return res.ok&&data?.url?{url:data.url}:{error:data?.error??'Le paiement n’a pas pu démarrer. Réessaie dans un instant.'};
  }catch{return {error:'Connexion impossible au service de paiement.'}}
}
