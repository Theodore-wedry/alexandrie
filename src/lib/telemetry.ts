import {accountStore} from './account';

/**
 * Mesure d’audience interne, agrégée et sans consentement requis (exemption CNIL) :
 * - envoyé : la page (chemin sans paramètres ni identifiant), le type d’appareil, la famille de navigateur,
 *   les erreurs techniques et le temps de chargement initial ;
 * - jamais envoyé : cookie ou identifiant, adresse e-mail, contenu des messages, frappes, mouvements de souris.
 * Les comptes administrateurs ne sont pas mesurés. Aucun effet visible pour les étudiants.
 */
type Metric=
  |{t:'view',path:string,first?:boolean,device?:string,browser?:string}
  |{t:'step',step:'arrive'|'signup_view'}
  |{t:'error',path:string,kind:'js'|'resource',message:string}
  |{t:'perf',path:string,ms:number};

const queue:Metric[]=[];
let timer:ReturnType<typeof setTimeout>|undefined;

/** Indicateur propre à l’onglet (sessionStorage), jamais transmis : sert à ne compter qu’une visite par onglet. */
function once(key:string){
  try{if(sessionStorage.getItem(key))return false;sessionStorage.setItem(key,'1');return true}catch{return false}
}

/** Chemin sans paramètres : les identifiants de conversation et de projet sont remplacés côté serveur aussi. */
const currentPath=()=>location.pathname.replace(/^\/chat\/[^/]+$/,'/chat/:id').replace(/^\/projets\/[^/]+$/,'/projets/:id');

function device(){
  const ua=navigator.userAgent;
  const touch=navigator.maxTouchPoints>1;
  if(/iPad|Tablet/.test(ua)||(/Macintosh/.test(ua)&&touch)||(/Android/.test(ua)&&!/Mobile/.test(ua)))return 'tablet';
  if(/Mobi|iPhone|Android/.test(ua))return 'mobile';
  return 'desktop';
}
function browser(){
  const ua=navigator.userAgent;
  if(/Edg\//.test(ua))return 'edge';
  if(/Firefox|FxiOS/.test(ua))return 'firefox';
  if(/OPR\/|SamsungBrowser/.test(ua))return 'other';
  if(/Chrome|CriOS|Chromium/.test(ua))return 'chrome';
  if(/Safari/.test(ua))return 'safari';
  return 'other';
}

function flush(){
  clearTimeout(timer);timer=undefined;
  if(!queue.length)return;
  const events=queue.splice(0,40);
  // L’administrateur n’est pas mesuré (le serveur le vérifie aussi).
  if(accountStore.get().user?.role==='admin')return;
  const body=JSON.stringify({events});
  try{
    if(!navigator.sendBeacon?.('/api/metrics',new Blob([body],{type:'application/json'})))
      fetch('/api/metrics',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true}).catch(()=>{});
  }catch{/* la mesure ne doit jamais gêner l’application */}
  if(queue.length)schedule();
}
function schedule(){timer??=setTimeout(flush,5000)}
function push(m:Metric){
  if(location.pathname.startsWith('/analyse'))return;
  queue.push(m);
  if(queue.length>=20)flush();else schedule();
}

function view(){
  const path=currentPath();
  const first=once('alx-m-visit');
  push(first?{t:'view',path,first,device:device(),browser:browser()}:{t:'view',path});
  if(first)push({t:'step',step:'arrive'});
  if(path==='/inscription'&&once('alx-m-signup'))push({t:'step',step:'signup_view'});
}

let started=false;
export function startTelemetry(){
  if(started||typeof window==='undefined')return;
  started=true;
  view();
  // Navigation de l’application (pushState) et boutons précédent / suivant.
  const pushState=history.pushState.bind(history);
  history.pushState=(...args:Parameters<History['pushState']>)=>{const before=location.pathname;pushState(...args);if(location.pathname!==before)view()};
  window.addEventListener('popstate',view);
  // Erreurs : seul le message technique part, nettoyé à nouveau côté serveur.
  window.addEventListener('error',e=>{
    const target=e.target as HTMLElement|null;
    if(target&&target!==(window as unknown as HTMLElement)&&'tagName' in target)push({t:'error',path:currentPath(),kind:'resource',message:`Échec de chargement (${target.tagName.toLowerCase()})`});
    else push({t:'error',path:currentPath(),kind:'js',message:String(e.message||'Erreur JavaScript')});
  },true);
  window.addEventListener('unhandledrejection',e=>{
    const r=e.reason;
    push({t:'error',path:currentPath(),kind:'js',message:String(r instanceof Error?r.message:'Promesse rejetée')});
  });
  // Temps de chargement initial de la page.
  window.addEventListener('load',()=>setTimeout(()=>{
    const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
    const ms=nav?.loadEventEnd||nav?.duration||0;
    if(ms>0)push({t:'perf',path:currentPath(),ms:Math.round(ms)});
  },0),{once:true});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});
  window.addEventListener('pagehide',flush);
}
