import {read, save, uid} from '../storage';

export type OpenMindMode='normal'|'alma';
export type OpenMindMessage={id:string,role:'user'|'assistant',text:string,error?:string};
export type OpenMindProject={id:string,mode:OpenMindMode,messages:OpenMindMessage[]};
export type CodeFile={name:string,lang:string,code:string};
export type Question={question:string,choix:string[]};

const KEY='alexandrie-openmind';
export const newProject=(mode:OpenMindMode):OpenMindProject=>({id:uid(),mode,messages:[]});
export const loadProject=():OpenMindProject=>{
  const p=read<OpenMindProject|null>(KEY,null);
  return p&&Array.isArray(p.messages)?{...p,messages:p.messages.filter(m=>m.text||m.error)}:newProject('normal');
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

export const isPage=(name:string)=>/\.(html?|php)$/i.test(name);

const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);

/**
 * Page à afficher dans l’aperçu (iframe sandbox, srcdoc) : PHP retiré, CSS et JS du projet intégrés,
 * images du projet remplacées par un cadre gris à leur nom, liens entre pages interceptés.
 */
export function buildPreview(page:string,files:CodeFile[]):string{
  const byName=new Map(files.map(f=>[f.name.toLowerCase(),f]));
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
