import {lazy, Suspense, memo, useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ArrowDown, BarChart3, CandlestickChart, Check, Code2, Copy, FileText, Menu, MessageSquare, Monitor, PanelLeftOpen, Pencil, Shield, RotateCcw, ThumbsDown, ThumbsUp, Upload, WifiOff, X} from 'lucide-react';
import {uid, remove, type Attachment, type Effort, type Message} from './storage';
import {useStore} from './lib/store';
import {convStore, storageErrorStore, updateConversation, updateMessage, useConversations} from './lib/conversations';
import {effortLabel, resolveTheme, type ModelId, settingsStore, updateSettings, useSettings} from './lib/settings';
import {PLANS, PLAN_ORDER, currentPlanId, requiredPlan, usePlan, type PlanId} from './lib/plans';
import {formatCountdown, formatReset, getUsage, nextDailyReset, recordMessage, useUsage} from './lib/usage';
import {attachmentPayload, ChatError, generateTitle, sendFeedback, storePayload, streamChat} from './lib/api';
import {accountStore, initAccount, logout as accountLogout, useAccount} from './lib/account';
import {createTypewriter} from './lib/typewriter';
import {buildMemoryContext, rememberFrom} from './lib/memory';
import {projectStore, updateProject, useProjects} from './lib/projects';
import {ProjectsPage} from './pages/Projects';
import {BetaPage} from './pages/Beta';
import {ProjectsIcon} from './components/BrandIcons';
import {ADMIN_BUILD, adminStore, isAdmin, useAdmin} from './lib/admin';
import {useQuantXAccess} from './lib/quantx/access';
import {Logo} from './components/Logo';
import {InfinityLoader} from './components/InfinityLoader';
const MessageMarkdown=lazy(()=>import('./components/MessageMarkdown').then(m=>({default:m.MessageMarkdown})));
import {Composer} from './components/Composer';
import {PromptCategories} from './components/PromptCategories';
import {Sidebar} from './components/Sidebar';
import {SearchPalette} from './components/SearchPalette';
import {ConfirmModal, Modal} from './components/Modal';
import {Pricing} from './pages/Pricing';
import {SettingsPage} from './pages/Settings';
import {isSection} from './pages/settings-sections';
import {LegalPage, LEGAL_ROUTES} from './pages/Legal';
const ModulePage=lazy(()=>import('./pages/ModulePage').then(m=>({default:m.ModulePage})));
// OpenMind : interface à part (/openmind), chargée seulement quand on l’ouvre.
const OpenMindApp=lazy(()=>import('./pages/openmind/OpenMindApp').then(m=>({default:m.OpenMindApp})));
const QuantXPage=lazy(()=>import('./pages/quantx/QuantX').then(m=>({default:m.QuantXPage})));
// Espace Analyse : chargé seulement quand l’administrateur l’ouvre.
const AnalysePage=lazy(()=>import('./admin/Analyse').then(m=>({default:m.AnalysePage})));
// Recrutement (/rejoindre) : page publique, chargée à part.
const RecruitPage=lazy(()=>import('./pages/Recruit').then(m=>({default:m.RecruitPage})));
// Pupitre trading (/rejoindre/trading) : test de recrutement trader/analyste quant, 20 QCM, moteur séparé.
const TradingTestPage=lazy(()=>import('./pages/TradingTest').then(m=>({default:m.TradingTestPage})));
// Actions Alexandrie (/actionnaires) : page privée sur invitation, sans aucun lien depuis le site.
const SharesPage=lazy(()=>import('./pages/Shares').then(m=>({default:m.SharesPage})));
import {ExtensionsPage} from './pages/Extensions';
import {MemoryPage} from './pages/Memory';
import {Landing} from './pages/Landing';
import {Signup} from './pages/Signup';
import {WorkHome} from './workspace-panels';

type Stream={convId:string,msgId:string,text:string,phase:'thinking'|'writing'};

const isMac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);
const SHORTCUT=isMac?'⌘':'Ctrl';
const MAX_FILES=4,MAX_FILE_SIZE=5*1024*1024;
const TEXT_FILE=/\.(txt|md|csv|json|tex|py|js|ts|java|c|cpp|html|css)$/i;
const APP_ROUTES=['/work','/lux','/abonnement','/memoire','/skills','/plugins'];

/** Modèle réellement utilisé : la variante Max retombe sur le modèle principal si l’offre ne l’inclut pas. */
const effectiveModel=(model:ModelId|undefined,ultra:boolean):ModelId=>!model||(model==='aikida-1-ultra'&&!ultra)?'aikida-1':model;

/** Instructions du projet de la conversation, jointes aux requêtes. */
const projectContext=(convId:string)=>{
  const pid=convStore.get().find(c=>c.id===convId)?.projectId;
  const p=pid?projectStore.get().find(x=>x.id===pid):undefined;
  return p?{name:p.name,instructions:p.instructions}:undefined;
};

/** Effort réellement utilisé : retombe sur Moyen si l’offre n’inclut pas le niveau mémorisé. */
const effectiveEffort=(effort:Effort,allowed:Effort[]):Effort=>allowed.includes(effort)?effort:'moyen';

const AssistantMessage=memo(function AssistantMessage({m,text,phase,isLast,busy,onCopy,onRegenerate,onFeedback}:{
  m:Message,text:string,phase:Stream['phase']|null,isLast:boolean,busy:boolean,
  onCopy:(text:string)=>void,onRegenerate:(id:string)=>void,onFeedback:(id:string,value:'up'|'down')=>void,
}){
  const thinking=phase==='thinking';
  // Le loader s’efface en fondu dès le premier mot, pendant que l’avatar réapparaît.
  const [leaving,setLeaving]=useState(false);
  const wasThinking=useRef(thinking);
  useEffect(()=>{
    const ended=wasThinking.current&&!thinking;
    wasThinking.current=thinking;
    if(!ended)return;
    setLeaving(true);
    const t=setTimeout(()=>setLeaving(false),340);
    return()=>clearTimeout(t);
  },[thinking]);
  return <article className={`message assistant ${phase?'is-streaming':''} ${thinking?'is-thinking':''} ${isLast?'is-last':''}`}>
    <div className="message-author">
      <span className="author-avatar">
        {!thinking&&<Logo symbol/>}
        {(thinking||leaving)&&<InfinityLoader className={leaving?'is-leaving':''}/>}
      </span>
      {thinking
        ?m.effort==='fort'&&<span className="thinking-label">Réflexion en cours…</span>
        :<><strong>Alexandrie</strong>{phase&&<span className="green-dot pulse" aria-hidden="true"/>}</>}
    </div>
    {!thinking&&<div className="message-text"><Suspense fallback={<p>{text}</p>}><MessageMarkdown text={text} streaming={!!phase}/></Suspense></div>}
    {m.stopped&&!phase&&<p className="message-status">Génération arrêtée.</p>}
    {m.error&&!phase&&<p className="message-status is-error">{m.error}</p>}
    {!phase&&<div className="message-actions">
      <button aria-label="Copier la réponse" title="Copier" onClick={()=>onCopy(text)}><Copy size={15}/></button>
      <button aria-label="Régénérer la réponse" title="Régénérer" disabled={busy} onClick={()=>onRegenerate(m.id)}><RotateCcw size={15}/></button>
      <button aria-label="Bonne réponse" title="Bonne réponse" aria-pressed={m.feedback==='up'} className={m.feedback==='up'?'is-on':''} onClick={()=>onFeedback(m.id,'up')}><ThumbsUp size={15}/></button>
      <button aria-label="Mauvaise réponse" title="Mauvaise réponse" aria-pressed={m.feedback==='down'} className={m.feedback==='down'?'is-on':''} onClick={()=>onFeedback(m.id,'down')}><ThumbsDown size={15}/></button>
    </div>}
  </article>;
});

function readFile(file:File){return new Promise<string>(resolve=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.readAsDataURL(file)})}

export function App(){
  const [route,setRoute]=useState(location.pathname);
  const [hash,setHash]=useState(location.hash.slice(1));
  const settings=useSettings();
  const plan=usePlan();
  const usage=useUsage();
  const convs=useConversations();
  const storageError=useStore(storageErrorStore);
  const [systemDark,setSystemDark]=useState(resolveTheme('system')==='dark');
  // L’app suit le thème de l’appareil ; seul l’espace admin (Analyse) garde un bouton clair / sombre.
  const adminRoute=route==='/analyse'||route.startsWith('/analyse/');
  const theme=adminRoute&&settings.theme!=='system'?settings.theme:systemDark?'dark':'light';

  const [sidebar,setSidebar]=useState(true);
  const [mobile,setMobile]=useState(false);
  const [input,setInput]=useState('');
  const [attachments,setAttachments]=useState<Attachment[]>([]);
  const [stream,setStream]=useState<Stream|null>(null);
  const [offline,setOffline]=useState(!navigator.onLine);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [deleting,setDeleting]=useState<string|null>(null);
  const [palette,setPalette]=useState(false);
  const [limitModal,setLimitModal]=useState(false);
  const [dragging,setDragging]=useState(false);
  const [showJump,setShowJump]=useState(false);
  /** Projet de la prochaine conversation, choisi depuis la page Projets. */
  const [pendingProject,setPendingProject]=useState<string|null>(null);
  const projects=useProjects();
  const pendingProjectInfo=projects.find(p=>p.id===pendingProject);

  const abortRef=useRef<AbortController|null>(null);
  const stopRef=useRef<(()=>void)|null>(null);
  const textareaRef=useRef<HTMLTextAreaElement>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const stickRef=useRef(true);
  const dragDepth=useRef(0);

  const active=route.startsWith('/chat/')?route.split('/')[2]:null;
  const current=convs.find(c=>c.id===active);
  const messages=current?.messages??[];
  const chat=route.startsWith('/chat');
  const settingsRoute=route.startsWith('/parametres');
  const projectsRoute=route.startsWith('/projets');
  const quantxRoute=route==='/quantx'||route.startsWith('/quantx/');
  const openmindRoute=route==='/openmind'||route.startsWith('/openmind/');
  const appPage=chat||settingsRoute||projectsRoute||quantxRoute||APP_ROUTES.includes(route);
  const admin=useAdmin();
  const account=useAccount();
  /** QuantX : accès décidé par le serveur (admin, ou compte listé dans QUANTX_ACCOUNTS) ; null tant qu’il n’a pas répondu. */
  const quantxAccess=useQuantXAccess(account.user?.id,account.user?.role==='admin');
  const quantxAllowed=quantxAccess===true;
  // Serveur configuré : comptes et quota de requêtes gérés côté serveur (seule source de vérité).
  const server=account.enabled;
  const limit=server?account.quota?.limit??Infinity:plan.entitlements.messagesPerDay;
  // Mode admin : messages illimités.
  const remaining=server?(account.quota?.remaining??(account.user?Infinity:0)):admin?Infinity:Math.max(0,limit-usage.messages);
  const name=settings.nickname||settings.firstName;
  const effort=effectiveEffort(settings.effort,plan.entitlements.efforts);

  const nav=useCallback((path:string)=>{
    const [p,h='']=path.split('#');
    history.pushState({},'',path);
    setRoute(p.split('?')[0]);setHash(h);setMobile(false);
    if(!h)window.scrollTo(0,0);
  },[]);

  useEffect(()=>{initAccount()},[]);
  // L’espace de travail est réservé aux étudiants connectés.
  useEffect(()=>{if(account.ready&&!account.user&&(appPage||openmindRoute))nav('/connexion')},[account.ready,account.user,appPage,openmindRoute,nav]);
  // Un compte sans accès qui ouvre /quantx est renvoyé vers le chat, sans message d’erreur ni entrée d’historique.
  useEffect(()=>{if(account.ready&&account.user&&quantxRoute&&quantxAccess===false){history.replaceState({},'','/chat');setRoute('/chat');setHash('')}},[account.ready,account.user,quantxRoute,quantxAccess]);

  useEffect(()=>{
    const pop=()=>{setRoute(location.pathname);setHash(location.hash.slice(1))};
    const net=()=>setOffline(!navigator.onLine);
    const mq=window.matchMedia('(prefers-color-scheme: dark)');
    const sys=()=>setSystemDark(mq.matches);
    window.addEventListener('popstate',pop);window.addEventListener('online',net);window.addEventListener('offline',net);mq.addEventListener('change',sys);
    return()=>{window.removeEventListener('popstate',pop);window.removeEventListener('online',net);window.removeEventListener('offline',net);mq.removeEventListener('change',sys)};
  },[]);
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.theme=theme;
    root.dataset.textSize=settings.textSize;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='dark'?'#212121':'#ffffff');
  },[theme,settings.textSize]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),2600);return()=>clearTimeout(t)}},[notice]);

  const stop=useCallback(()=>{abortRef.current?.abort();stopRef.current?.()},[]);
  // Changer de conversation ou de page n’arrête pas une réponse en cours : elle continue et s’enregistre dans sa conversation.
  const newChat=useCallback(()=>{setInput('');setAttachments([]);setError('');setPendingProject(null);nav('/chat');setTimeout(()=>textareaRef.current?.focus())},[nav]);
  const newProjectChat=(projectId:string)=>{newChat();setPendingProject(projectId)};

  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      const mod=e.metaKey||e.ctrlKey;
      if(mod&&!e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(p=>!p)}
      if(mod&&e.shiftKey&&e.key.toLowerCase()==='o'){e.preventDefault();setPalette(false);newChat()}
      if(e.key==='Escape')setMobile(false);
    };
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[newChat]);

  // Défilement automatique pendant la réponse, suspendu dès que l’utilisateur remonte.
  const onScroll=()=>{
    const el=listRef.current;if(!el)return;
    const atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<40;
    stickRef.current=atBottom;setShowJump(!atBottom);
  };
  const jumpToBottom=(smooth=true)=>{const el=listRef.current;if(el){stickRef.current=true;el.scrollTo({top:el.scrollHeight,behavior:smooth?'smooth':'auto'})}};
  useLayoutEffect(()=>{if(stickRef.current&&listRef.current)listRef.current.scrollTop=listRef.current.scrollHeight},[stream?.text,stream?.phase,messages.length]);
  useLayoutEffect(()=>{stickRef.current=true;setShowJump(false);if(listRef.current)listRef.current.scrollTop=listRef.current.scrollHeight},[active]);

  const copy=useCallback(async(text:string)=>{
    try{await navigator.clipboard.writeText(text);setNotice('Copié dans le presse-papiers')}catch{setNotice('La copie est indisponible dans ce navigateur')}
  },[]);

  const openLimit=()=>setLimitModal(true);

  async function run(convId:string,msgId:string,history:Message[]){
    const s=settingsStore.get();
    const effort=effectiveEffort(s.effort,PLANS[currentPlanId()].entitlements.efforts);
    const controller=new AbortController();
    abortRef.current=controller;
    setStream({convId,msgId,text:'',phase:'thinking'});
    const tw=createTypewriter(text=>setStream(st=>st&&st.msgId===msgId?{...st,text,phase:'writing'}:st));
    stopRef.current=()=>tw.stop();
    let failure:string|undefined;
    try{
      const req={
        conversationId:convId,
        // Seul le dernier message transmet le contenu de ses fichiers ; les précédents, leur nom.
        messages:history.filter(m=>m.text||m.attachments?.length).map((m,i,all)=>({role:m.role,content:m.text,attachments:m.attachments?.map(a=>i===all.length-1?attachmentPayload(a):{name:a.name,type:a.type})})),
        effort,
        model:effectiveModel(s.model,PLANS[currentPlanId()].entitlements.ultra),
        personalization:{name:s.nickname||s.firstName||undefined,aboutMe:s.aboutMe||undefined,responseStyle:s.responseStyle||undefined,tone:s.tone},
        memory:buildMemoryContext(s,PLANS[currentPlanId()].entitlements.memory),
        project:projectContext(convId),
        mode:s.alma&&accountStore.get().user?.role==='admin'?'alma' as const:undefined,
      };
      for await(const chunk of streamChat(req,controller.signal))tw.push(chunk);
      await tw.finish();
    }catch(e){
      tw.stop();
      if(!controller.signal.aborted)failure=e instanceof ChatError?e.message:'La réponse a été interrompue. Réessaie dans un instant.';
      if(e instanceof ChatError&&e.code==='quota')setTimeout(openLimit,300);
      if(e instanceof ChatError&&e.code==='auth')nav('/connexion');
    }
    const stopped=controller.signal.aborted;
    updateMessage(convId,msgId,{text:tw.shown,stopped:stopped||undefined,error:failure});
    updateConversation(convId,c=>({...c,updated:Date.now()}));
    abortRef.current=null;stopRef.current=null;
    setStream(null);
    // Dernier message du jour utilisé : on le signale une fois la réponse affichée.
    if(accountStore.get().enabled?accountStore.get().quota?.remaining===0:!isAdmin()&&getUsage().messages>=PLANS[currentPlanId()].entitlements.messagesPerDay)setTimeout(openLimit,600);
  }

  function send(){
    if((!input.trim()&&!attachments.length)||stream)return;
    if(server&&!account.user){nav('/connexion');return}
    if(remaining<=0){openLimit();return}
    if(offline){setError('Tu es hors ligne. Reconnecte-toi pour réessayer.');return}
    setError('');
    const text=input.trim()||'Peux-tu analyser ces pièces jointes ?';
    const userMsg:Message={id:uid(),role:'user',text,attachments};
    const reply:Message={id:uid(),role:'assistant',text:'',effort};
    const now=Date.now();
    let id=current?.id;
    if(id){
      updateConversation(id,c=>({...c,updated:now,messages:[...c.messages,userMsg,reply]}));
    }else{
      const newId=id=uid();
      const projectId=pendingProject??undefined;
      convStore.set(cs=>[{id:newId,title:'',titlePending:true,created:now,updated:now,projectId,messages:[userMsg,reply]},...cs]);
      if(projectId)updateProject(projectId,{});
      setPendingProject(null);
      nav('/chat/'+newId);
      generateTitle(text).then(title=>updateConversation(newId,c=>c.titlePending?{...c,title,titlePending:false}:c));
    }
    setInput('');setAttachments([]);
    recordMessage();
    if(plan.entitlements.memory&&settings.memoryEnabled&&rememberFrom(text).length)setNotice('Mémoire mise à jour');
    stickRef.current=true;
    run(id,reply.id,[...messages,userMsg]);
  }

  const regenerate=useCallback((msgId:string)=>{
    const conv=convStore.get().find(c=>c.id===active);
    if(!conv||abortRef.current)return;
    const q=accountStore.get();
    if(q.enabled?q.quota?.remaining===0:!isAdmin()&&getUsage().messages>=PLANS[currentPlanId()].entitlements.messagesPerDay){openLimit();return}
    if(!navigator.onLine){setError('Tu es hors ligne. Reconnecte-toi pour régénérer.');return}
    const index=conv.messages.findIndex(m=>m.id===msgId);
    recordMessage();
    updateMessage(conv.id,msgId,{text:'',error:undefined,stopped:undefined,feedback:undefined,effort:effectiveEffort(settingsStore.get().effort,PLANS[currentPlanId()].entitlements.efforts)});
    run(conv.id,msgId,conv.messages.slice(0,index));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active]);

  const feedback=useCallback((msgId:string,value:'up'|'down')=>{
    const m=convStore.get().find(c=>c.id===active)?.messages.find(x=>x.id===msgId);
    if(!m||!active)return;
    const next=m.feedback===value?undefined:value;
    updateMessage(active,msgId,{feedback:next});
    sendFeedback(msgId,next??null);
    if(next)setNotice('Merci pour ton retour');
  },[active]);

  const editLast=()=>{
    const index=messages.map(m=>m.role).lastIndexOf('user');
    if(index<0||!current)return;
    stop();
    setInput(messages[index].text);setAttachments(messages[index].attachments||[]);
    updateConversation(current.id,c=>({...c,messages:c.messages.slice(0,index)}));
    textareaRef.current?.focus();
  };

  async function addFiles(files:FileList|null){
    if(!files)return;
    const accepted:Attachment[]=[];
    for(const file of Array.from(files)){
      const text=file.type.startsWith('text/')||TEXT_FILE.test(file.name);
      if(!file.type.startsWith('image/')&&file.type!=='application/pdf'&&!text){setNotice('Choisis une image, un PDF ou un fichier texte.');continue}
      if(file.size>MAX_FILE_SIZE){setNotice('Maximum 5 Mo par fichier.');continue}
      if(file.type.startsWith('image/')){accepted.push({name:file.name,type:file.type,url:await readFile(file)});continue}
      // PDF et texte : contenu gardé en mémoire pour l’envoi, pas dans le stockage du navigateur.
      const ref=uid();
      storePayload(ref,text?{text:(await file.text()).slice(0,200_000)}:{data:await readFile(file)});
      accepted.push({name:file.name,type:text?'text/plain':file.type,ref});
    }
    setAttachments(a=>{const next=[...a,...accepted];if(next.length>MAX_FILES)setNotice(`Maximum ${MAX_FILES} fichiers par message.`);return next.slice(0,MAX_FILES)});
    textareaRef.current?.focus();
  }

  const dragProps=chat?{
    onDragEnter:(e:React.DragEvent)=>{if(e.dataTransfer.types.includes('Files')){dragDepth.current++;setDragging(true)}},
    onDragOver:(e:React.DragEvent)=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()},
    onDragLeave:()=>{dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDragging(false)},
    onDrop:(e:React.DragEvent)=>{e.preventDefault();dragDepth.current=0;setDragging(false);addFiles(e.dataTransfer.files)},
  }:{};

  const toggleTheme=()=>updateSettings({theme:theme==='dark'?'light':'dark'});
  const openConversation=(id:string)=>{setInput('');setAttachments([]);setError('');nav('/chat/'+id)};
  // Avec un serveur, le profil reste attaché au compte : il disparaît de l'écran en quittant son espace, sans être effacé.
  const logout=()=>{stop();remove('alex-user');if(server)accountLogout().then(()=>nav('/connexion'));else{updateSettings({firstName:'',nickname:''});nav('/')}};
  const clearAll=()=>{
    stop();convStore.set([]);
    Object.keys(localStorage).filter(k=>k.startsWith('alex-')).forEach(remove);
    location.assign('/');
  };
  const exportConversations=()=>{
    const data=JSON.stringify({application:'Alexandrie',exportedAt:new Date().toISOString(),conversations:convs.map(({id,title,created,updated,pinned,messages})=>({id,title,created:new Date(created).toISOString(),updated:new Date(updated??created).toISOString(),pinned:!!pinned,messages:messages.map(({role,text,attachments,effort})=>({role,text,effort,attachments:attachments?.map(a=>a.name)}))}))},null,2);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    a.download=`alexandrie-conversations-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    setNotice('Export prêt');
  };

  const nextPlan=PLANS[PLAN_ORDER[Math.min(PLAN_ORDER.indexOf(plan.id)+1,PLAN_ORDER.length-1)]];
  const lockedTab=(id:'openmind'|'lux')=>id==='openmind'?!plan.entitlements.openmindProjectsPerMonth:!plan.entitlements.lux;
  const openModule=(id:'openmind'|'lux')=>{nav(`/${id}`)};

  const composer=(variant:'welcome'|'bottom')=><Composer variant={variant} value={input} onChange={setInput} textareaRef={textareaRef}
    attachments={attachments} onRemoveAttachment={i=>setAttachments(a=>a.filter((_,j)=>j!==i))} onAddFiles={addFiles}
    onSend={send} onStop={stop} busy={!!stream}
    effort={effort} allowedEfforts={plan.entitlements.efforts} onEffortChange={effort=>updateSettings({effort})} onLockedEffort={()=>nav('/abonnement#rat')} model={effectiveModel(settings.model,plan.entitlements.ultra)} ultraAllowed={plan.entitlements.ultra} onModelChange={model=>updateSettings({model})} alma={account.user?.role==='admin'?settings.alma:undefined} onAlmaChange={alma=>updateSettings({alma})} onLockedModel={()=>nav('/abonnement#max')} lockedPlanName={requiredPlan(e=>e.efforts.includes('fort')).name}
    remaining={remaining} school={server} onLimit={openLimit} error={error} onRetry={()=>{setError('');send()}}/>;

  const lastUser=messages.map(m=>m.role).lastIndexOf('user');

  const chatView=<div className={`chat-content ${messages.length?'has-messages':''}`} {...dragProps}>
    {!messages.length?<div className="welcome">
      {pendingProjectInfo&&<div className="project-context"><ProjectsIcon size={15}/>Dans le projet <strong>{pendingProjectInfo.name}</strong><button aria-label="Quitter le projet" onClick={()=>setPendingProject(null)}><X size={14}/></button></div>}
      <h1>Qu’as-tu en tête{name?`, ${name}`:''} ?</h1>
      {composer('welcome')}
      <PromptCategories onPick={text=>{setInput(text);requestAnimationFrame(()=>{const el=textareaRef.current;if(el){el.focus();el.setSelectionRange(text.length,text.length)}})}}/>
    </div>:<>
      <div className="messages" ref={listRef} onScroll={onScroll} onWheel={e=>{if(e.deltaY<0&&stream)stickRef.current=false}}>
        {messages.map((m,i)=>m.role==='assistant'
          ?<AssistantMessage key={m.id} m={m} text={stream?.msgId===m.id?stream.text:m.text} phase={stream?.msgId===m.id?stream.phase:null}
            isLast={i===messages.length-1} busy={!!stream} onCopy={copy} onRegenerate={regenerate} onFeedback={feedback}/>
          :<article key={m.id} className="message user">
            {m.attachments?.map((a,j)=><div className="message-file" key={j}>{a.url?<img src={a.url} alt={a.name}/>:<FileText size={18}/>}<span>{a.name}</span></div>)}
            <div className="message-text"><p>{m.text}</p></div>
            {!stream&&<div className="message-actions">
              <button aria-label="Copier le message" onClick={()=>copy(m.text)}><Copy size={15}/></button>
              {i===lastUser&&<button aria-label="Modifier le dernier message" onClick={editLast}><Pencil size={15}/></button>}
            </div>}
          </article>)}
      </div>
      <div className="bottom-composer">
        {showJump&&<button className="jump-bottom" aria-label="Revenir en bas" onClick={()=>jumpToBottom()}><ArrowDown size={17}/></button>}
        {composer('bottom')}
      </div>
    </>}
    {dragging&&<div className="drop-overlay" aria-hidden="true"><div><Upload size={26}/><strong>Dépose tes fichiers ici</strong><span>Images et PDF · 5 Mo maximum</span></div></div>}
  </div>;

  const settingsSection=route.split('/')[2]??'general';
  const reset=nextDailyReset();
  const serverReset=account.quota?new Date(account.quota.resetAt):reset;

  let page;
  if(chat)page=chatView;
  else if(settingsRoute)page=<SettingsPage section={isSection(settingsSection)?settingsSection:'general'} nav={nav} onBack={()=>nav(active?'/chat/'+active:'/chat')}
    conversationCount={convs.length} onExport={exportConversations} onDeleteHistory={()=>{convStore.set([]);setNotice('Historique supprimé')}}
    onLogout={logout} onDeleteAccount={clearAll} notify={setNotice} shortcut={SHORTCUT}/>;
  else if(route==='/abonnement')page=<Pricing currentPlan={plan.id} target={(hash in PLANS?hash:null) as PlanId|null} onBack={()=>history.length>1?history.back():nav('/chat')} nav={nav}/>;
  else if(route==='/work')page=<WorkHome open={nav}/>;
  else if(projectsRoute)page=<ProjectsPage key={route} projectId={route.split('/')[2]??null} convs={convs} nav={nav} onNewChat={newProjectChat} onOpen={openConversation} notify={setNotice}/>;
  else if(route==='/memoire')page=<MemoryPage nav={nav} notify={setNotice}/>;
  else if(route==='/skills'||route==='/plugins')page=<ExtensionsPage key={route} kind={route==='/skills'?'skills':'plugins'} nav={nav} notify={setNotice}/>;
  // QuantX a sa propre barre du haut (marque, onglets, recherche, solde) : elle remplace celle de l’espace de travail.
  else if(quantxRoute)page=quantxAllowed&&account.user?<Suspense fallback={<div className="module-loading" role="status">Chargement…</div>}>
    <QuantXPage route={route} nav={nav} userId={account.user.id} chrome={{sidebarOpen:sidebar,openSidebar:()=>setSidebar(true),openMobile:()=>setMobile(true)}}/></Suspense>:null;
  else{
    const kind=route==='/openmind'?'openmind':'lux';
    page=<Suspense fallback={<div className="module-loading" role="status">Chargement…</div>}><ModulePage key={kind} kind={kind} hasAccess={!lockedTab(kind)} nav={nav}/></Suspense>;
  }

  return <>
    {appPage?<div className="app-shell">
      <div className={`mobile-shade ${mobile?'visible':''}`} onClick={()=>setMobile(false)}/>
      <Sidebar convs={convs} activeId={chat?active:null} collapsed={!sidebar} mobileOpen={mobile} name={settings.firstName} avatar={settings.avatar} plan={plan} theme={theme} shortcut={SHORTCUT}
        onCollapse={()=>{setSidebar(false);setMobile(false)}} onNewChat={newChat} onSearch={()=>{setMobile(false);setPalette(true)}} onOpen={openConversation}
        onDelete={setDeleting} onNavigate={nav} streamingId={stream?.convId??null} onLogout={logout} route={route} isAdmin={account.user?.role==='admin'}/>
      <main className="workspace">
        {!(quantxRoute&&quantxAllowed)&&<header className="workspace-header">
          <div>
            {!sidebar&&<button className="icon-button desktop-expand" aria-label="Ouvrir la navigation" onClick={()=>setSidebar(true)}><PanelLeftOpen size={19}/></button>}
            <button className="icon-button mobile-menu" aria-label="Ouvrir le menu" onClick={()=>setMobile(true)}><Menu size={21}/></button>
            <button className="header-brand" onClick={newChat}>Alexandrie<span>.</span></button>
          </div>
          <div className={`workspace-tabs ${quantxAllowed?'has-quantx':''}`} aria-label="Modules Alexandrie">
            <button aria-pressed={chat} className={chat?'active':''} onClick={()=>nav(active?'/chat/'+active:'/chat')}><MessageSquare size={13}/>Alexandrie</button>
            <button aria-pressed={route==='/openmind'} className={route==='/openmind'?'active':''} title="OpenMind" onClick={()=>openModule('openmind')}><Code2 size={13}/>OpenMind</button>
            <button aria-pressed={route==='/lux'} className={route==='/lux'?'active':''} title="LUX" onClick={()=>openModule('lux')}><Monitor size={13}/>LUX</button>
            {quantxAllowed&&<button aria-pressed={quantxRoute} className={quantxRoute?'active':''} title="QuantX" onClick={()=>nav('/quantx')}><CandlestickChart size={13}/>QuantX</button>}
          </div>
          <div className="header-right">{account.user?.role==='admin'&&<button className="admin-toggle" title="Espace administrateur : inscrits, connexions, activité" onClick={()=>nav('/analyse')}><BarChart3 size={14}/>Analyse</button>}{!server&&ADMIN_BUILD&&<button className={`admin-toggle ${admin?'on':''}`} aria-pressed={admin} title="Mode admin : messages illimités" onClick={()=>{adminStore.set(!admin);setNotice(admin?'Mode admin désactivé':'Mode admin : messages illimités')}}><Shield size={14}/>Admin{admin&&<span>Illimité</span>}</button>}</div>
        </header>}
        {offline&&<div className="offline"><WifiOff size={15}/>Tu es hors ligne. Tes conversations restent accessibles.</div>}
        {storageError&&<div className="offline">{storageError}</div>}
        {page}
      </main>
    </div>
    :openmindRoute?<Suspense fallback={<div className="module-loading" role="status">Chargement…</div>}><OpenMindApp route={route} nav={nav}/></Suspense>
    :route==='/analyse'||route.startsWith('/analyse/')?<Suspense fallback={null}><AnalysePage route={route} nav={nav} theme={theme} toggleTheme={toggleTheme}/></Suspense>
    :route==='/beta'?<BetaPage nav={nav}/>
    :route==='/rejoindre'?<Suspense fallback={null}><RecruitPage key="ia" nav={nav}/></Suspense>
    :route==='/recrutement/trader'?<Suspense fallback={null}><RecruitPage key="trader" nav={nav} test="trader"/></Suspense>
    :route==='/rejoindre/trading'?<Suspense fallback={null}><TradingTestPage nav={nav}/></Suspense>
    :route==='/actionnaires'?<Suspense fallback={null}><SharesPage nav={nav}/></Suspense>
    :(route==='/inscription'||route==='/connexion')?<Signup key={route} nav={nav} login={route==='/connexion'}/>
    :LEGAL_ROUTES.includes(route)?<LegalPage route={route} nav={nav} onClear={clearAll}/>
    :<Landing nav={nav}/>}

    {notice&&<div className="toast" role="status"><Check size={16}/>{notice}</div>}
    {palette&&<SearchPalette convs={convs} onOpen={openConversation} onNewChat={newChat} onClose={()=>setPalette(false)}/>}
    {deleting&&<ConfirmModal danger title="Supprimer cette conversation ?" body={`« ${convs.find(c=>c.id===deleting)?.title||'Nouvelle conversation'} » sera définitivement supprimée.`} confirm="Supprimer"
      onConfirm={()=>{if(stream?.convId===deleting)stop();convStore.set(cs=>cs.filter(c=>c.id!==deleting));if(active===deleting)newChat()}} onClose={()=>setDeleting(null)}/>}
    {limitModal&&<Modal label="Limite quotidienne atteinte" onClose={()=>setLimitModal(false)} className="limit-modal">
      <div className="limit-brand"><Logo symbol/><Logo/></div>
      <h2>Tu as utilisé tes {server?account.quota?.limit??'':limit} {server?'requêtes':'messages'} du jour</h2>
      <p>{server?'Elles':'Tes messages'} reviennent <strong>{formatReset(server?serverReset:reset)}</strong> ({formatCountdown(server?serverReset:reset)}).{plan.id!=='max'&&<> Passe au niveau supérieur pour continuer sans attendre : avec <strong>{nextPlan.name}</strong>{server?', tu profites de bien plus de requêtes chaque jour.':<>, jusqu’à {nextPlan.entitlements.messagesPerDay} messages par jour.</>}</>}</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>setLimitModal(false)}>Plus tard</button>
        {plan.id!=='max'&&<button className="primary" onClick={()=>{setLimitModal(false);nav(`/abonnement#${nextPlan.id}`)}}>Passer au niveau supérieur</button>}
      </div>
    </Modal>}
  </>;
}

