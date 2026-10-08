import {lazy, Suspense, memo, useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ArrowDown, Check, Code2, Copy, FileText, Menu, MessageSquare, Monitor, Moon, PanelLeftOpen, Pencil, RotateCcw, Sun, ThumbsDown, ThumbsUp, Upload, WifiOff} from 'lucide-react';
import {uid, remove, type Attachment, type Effort, type Message} from './storage';
import {useStore} from './lib/store';
import {convStore, storageErrorStore, updateConversation, updateMessage, useConversations} from './lib/conversations';
import {effortLabel, resolveTheme, settingsStore, updateSettings, useSettings} from './lib/settings';
import {PLANS, PLAN_ORDER, planStore, requiredPlan, usePlan, type PlanId} from './lib/plans';
import {formatCountdown, formatReset, getUsage, nextDailyReset, recordMessage, useUsage} from './lib/usage';
import {generateTitle, sendFeedback, streamChat} from './lib/api';
import {createTypewriter} from './lib/typewriter';
import {buildMemoryContext, rememberFrom} from './lib/memory';
import {Logo} from './components/Logo';
import {InfinityLoader, InfinityMark} from './components/InfinityLoader';
const MessageMarkdown=lazy(()=>import('./components/MessageMarkdown').then(m=>({default:m.MessageMarkdown})));
import {Composer} from './components/Composer';
import {PromptCategories} from './components/PromptCategories';
import {Sidebar} from './components/Sidebar';
import {SearchPalette} from './components/SearchPalette';
import {ConfirmModal, Modal} from './components/Modal';
import {Pricing} from './pages/Pricing';
import {SettingsPage} from './pages/Settings';
import {isSection} from './pages/settings-sections';
import {LegalPage} from './pages/Marketing';
import {ModulePage} from './pages/ModulePage';
import {ExtensionsPage} from './pages/Extensions';
import {MemoryPage} from './pages/Memory';
import {Landing} from './pages/Landing';
import {Signup} from './pages/Signup';
import {WorkHome} from './workspace-panels';

type Stream={convId:string,msgId:string,text:string,phase:'thinking'|'writing'};

const isMac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);
const SHORTCUT=isMac?'⌘':'Ctrl';
const MAX_FILES=4,MAX_FILE_SIZE=5*1024*1024;
const APP_ROUTES=['/work','/openmind','/lux','/abonnement','/memoire','/skills','/plugins'];

/** Effort réellement utilisé : retombe sur Moyen si l’offre n’inclut pas le niveau mémorisé. */
const effectiveEffort=(effort:Effort,allowed:Effort[]):Effort=>allowed.includes(effort)?effort:'moyen';

const AssistantMessage=memo(function AssistantMessage({m,text,phase,isLast,busy,onCopy,onRegenerate,onFeedback}:{
  m:Message,text:string,phase:Stream['phase']|null,isLast:boolean,busy:boolean,
  onCopy:(text:string)=>void,onRegenerate:(id:string)=>void,onFeedback:(id:string,value:'up'|'down')=>void,
}){
  const meta=m.effort?effortLabel(m.effort):m.mode;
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
        :<><strong>Alexandrie</strong><span>AIKIDA 1{meta?` · ${meta}`:''}</span>{phase&&<span className="green-dot pulse" aria-hidden="true"/>}</>}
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
  const theme=settings.theme==='system'?(systemDark?'dark':'light'):settings.theme;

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
  const appPage=chat||settingsRoute||APP_ROUTES.includes(route);
  const limit=plan.entitlements.messagesPerDay;
  const remaining=Math.max(0,limit-usage.messages);
  const name=settings.nickname||settings.firstName;
  const effort=effectiveEffort(settings.effort,plan.entitlements.efforts);

  const nav=useCallback((path:string)=>{
    const [p,h='']=path.split('#');
    history.pushState({},'',path);
    setRoute(p);setHash(h);setMobile(false);
    if(!h)window.scrollTo(0,0);
  },[]);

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
  const newChat=useCallback(()=>{stop();setInput('');setAttachments([]);setError('');nav('/chat');setTimeout(()=>textareaRef.current?.focus())},[stop,nav]);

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
    const effort=effectiveEffort(s.effort,PLANS[planStore.get()].entitlements.efforts);
    const controller=new AbortController();
    abortRef.current=controller;
    setStream({convId,msgId,text:'',phase:'thinking'});
    const tw=createTypewriter(text=>setStream(st=>st&&st.msgId===msgId?{...st,text,phase:'writing'}:st));
    stopRef.current=()=>tw.stop();
    let failure:string|undefined;
    try{
      const req={
        conversationId:convId,
        messages:history.filter(m=>m.text||m.attachments?.length).map(m=>({role:m.role,content:m.text,attachments:m.attachments?.map(({name,type})=>({name,type}))})),
        effort,
        personalization:{name:s.nickname||s.firstName||undefined,aboutMe:s.aboutMe||undefined,responseStyle:s.responseStyle||undefined,tone:s.tone},
        memory:PLANS[planStore.get()].entitlements.memory?buildMemoryContext(s):undefined,
      };
      for await(const chunk of streamChat(req,controller.signal))tw.push(chunk);
      await tw.finish();
    }catch{
      tw.stop();
      if(!controller.signal.aborted)failure='La réponse a été interrompue. Réessaie dans un instant.';
    }
    const stopped=controller.signal.aborted;
    updateMessage(convId,msgId,{text:tw.shown,stopped:stopped||undefined,error:failure});
    updateConversation(convId,c=>({...c,updated:Date.now()}));
    abortRef.current=null;stopRef.current=null;
    setStream(null);
    // Dernier message du jour utilisé : on le signale une fois la réponse affichée.
    if(getUsage().messages>=PLANS[planStore.get()].entitlements.messagesPerDay)setTimeout(openLimit,600);
  }

  function send(){
    if((!input.trim()&&!attachments.length)||stream)return;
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
      convStore.set(cs=>[{id:newId,title:'',titlePending:true,created:now,updated:now,messages:[userMsg,reply]},...cs]);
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
    if(getUsage().messages>=PLANS[planStore.get()].entitlements.messagesPerDay){openLimit();return}
    if(!navigator.onLine){setError('Tu es hors ligne. Reconnecte-toi pour régénérer.');return}
    const index=conv.messages.findIndex(m=>m.id===msgId);
    recordMessage();
    updateMessage(conv.id,msgId,{text:'',error:undefined,stopped:undefined,feedback:undefined,effort:effectiveEffort(settingsStore.get().effort,PLANS[planStore.get()].entitlements.efforts)});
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
      if(!file.type.startsWith('image/')&&file.type!=='application/pdf'){setNotice('Choisis une image ou un PDF.');continue}
      if(file.size>MAX_FILE_SIZE){setNotice('Maximum 5 Mo par fichier.');continue}
      accepted.push({name:file.name,type:file.type,url:file.type.startsWith('image/')?await readFile(file):undefined});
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
  const openConversation=(id:string)=>{stop();setInput('');setAttachments([]);setError('');nav('/chat/'+id)};
  const logout=()=>{stop();remove('alex-user');updateSettings({firstName:'',nickname:''});nav('/decouvrir')};
  const clearAll=()=>{
    stop();convStore.set([]);
    Object.keys(localStorage).filter(k=>k.startsWith('alex-')).forEach(remove);
    location.assign('/decouvrir');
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
  const openModule=(id:'openmind'|'lux')=>{stop();nav(`/${id}`)};

  const composer=(variant:'welcome'|'bottom')=><Composer variant={variant} value={input} onChange={setInput} textareaRef={textareaRef}
    attachments={attachments} onRemoveAttachment={i=>setAttachments(a=>a.filter((_,j)=>j!==i))} onAddFiles={addFiles}
    onSend={send} onStop={stop} busy={!!stream}
    effort={effort} allowedEfforts={plan.entitlements.efforts} onEffortChange={effort=>updateSettings({effort})} onLockedEffort={()=>nav('/abonnement#rat')} lockedPlanName={requiredPlan(e=>e.efforts.includes('fort')).name}
    remaining={remaining} onLimit={openLimit} error={error} onRetry={()=>{setError('');send()}}/>;

  const lastUser=messages.map(m=>m.role).lastIndexOf('user');

  const chatView=<div className={`chat-content ${messages.length?'has-messages':''}`} {...dragProps}>
    {!messages.length?<div className="welcome">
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

  let page;
  if(chat)page=chatView;
  else if(settingsRoute)page=<SettingsPage section={isSection(settingsSection)?settingsSection:'general'} nav={nav} onBack={()=>nav(active?'/chat/'+active:'/chat')}
    conversationCount={convs.length} onExport={exportConversations} onDeleteHistory={()=>{convStore.set([]);setNotice('Historique supprimé')}}
    onLogout={logout} onDeleteAccount={clearAll} notify={setNotice} shortcut={SHORTCUT}/>;
  else if(route==='/abonnement')page=<Pricing currentPlan={plan.id} target={(hash in PLANS?hash:null) as PlanId|null} onBack={()=>history.length>1?history.back():nav('/chat')} nav={nav}/>;
  else if(route==='/work')page=<WorkHome open={nav}/>;
  else if(route==='/memoire')page=<MemoryPage nav={nav} notify={setNotice}/>;
  else if(route==='/skills'||route==='/plugins')page=<ExtensionsPage key={route} kind={route==='/skills'?'skills':'plugins'} nav={nav}/>;
  else{
    const kind=route==='/openmind'?'openmind':'lux';
    page=<ModulePage key={kind} kind={kind} hasAccess={!lockedTab(kind)} nav={nav}/>;
  }

  return <>
    {appPage?<div className="app-shell">
      <div className={`mobile-shade ${mobile?'visible':''}`} onClick={()=>setMobile(false)}/>
      <Sidebar convs={convs} activeId={chat?active:null} collapsed={!sidebar} mobileOpen={mobile} name={settings.firstName} avatar={settings.avatar} plan={plan} theme={theme} shortcut={SHORTCUT}
        onCollapse={()=>{setSidebar(false);setMobile(false)}} onNewChat={newChat} onSearch={()=>{setMobile(false);setPalette(true)}} onOpen={openConversation}
        onDelete={setDeleting} onNavigate={p=>{stop();nav(p)}} onToggleTheme={toggleTheme} onLogout={logout} route={route}/>
      <main className="workspace">
        <header className="workspace-header">
          <div>
            {!sidebar&&<button className="icon-button desktop-expand" aria-label="Ouvrir la navigation" onClick={()=>setSidebar(true)}><PanelLeftOpen size={19}/></button>}
            <button className="icon-button mobile-menu" aria-label="Ouvrir le menu" onClick={()=>setMobile(true)}><Menu size={21}/></button>
            <button className="header-brand" onClick={newChat}>Alexandrie<span>.</span></button>
          </div>
          <div className="workspace-tabs" aria-label="Modules Alexandrie">
            <button aria-pressed={chat} className={chat?'active':''} onClick={()=>{stop();nav(active?'/chat/'+active:'/chat')}}><MessageSquare size={13}/>Alexandrie</button>
            <button aria-pressed={route==='/openmind'} className={route==='/openmind'?'active':''} title="OpenMind" onClick={()=>openModule('openmind')}><Code2 size={13}/>OpenMind</button>
            <button aria-pressed={route==='/lux'} className={route==='/lux'?'active':''} title="LUX" onClick={()=>openModule('lux')}><Monitor size={13}/>LUX</button>
          </div>
          <div className="header-right"><button className="icon-button" onClick={toggleTheme} aria-label="Changer le thème">{theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button></div>
        </header>
        {offline&&<div className="offline"><WifiOff size={15}/>Tu es hors ligne. Tes conversations restent accessibles.</div>}
        {storageError&&<div className="offline">{storageError}</div>}
        {page}
      </main>
    </div>
    :(route==='/inscription'||route==='/connexion')?<Signup key={route} nav={nav} login={route==='/connexion'}/>
    :['/mentions-legales','/confidentialite','/contact'].includes(route)?<LegalPage route={route} nav={nav} onClear={clearAll}/>
    :<Landing nav={nav} toggleTheme={toggleTheme} theme={theme}/>}

    {notice&&<div className="toast" role="status"><Check size={16}/>{notice}</div>}
    {palette&&<SearchPalette convs={convs} onOpen={openConversation} onNewChat={newChat} onClose={()=>setPalette(false)}/>}
    {deleting&&<ConfirmModal danger title="Supprimer cette conversation ?" body={`« ${convs.find(c=>c.id===deleting)?.title||'Nouvelle conversation'} » sera définitivement supprimée.`} confirm="Supprimer"
      onConfirm={()=>{convStore.set(cs=>cs.filter(c=>c.id!==deleting));if(active===deleting)newChat()}} onClose={()=>setDeleting(null)}/>}
    {limitModal&&<Modal label="Limite quotidienne atteinte" onClose={()=>setLimitModal(false)} className="limit-modal">
      <div className="limit-visual"><InfinityMark width={76}/></div>
      <h2>Tu as utilisé tes {limit} messages du jour</h2>
      <p>Tes messages reviennent <strong>{formatReset(reset)}</strong> ({formatCountdown(reset)}).{plan.id!=='ramses'&&<> Avec <strong>{nextPlan.name}</strong>, passe à {nextPlan.entitlements.messagesPerDay} messages par jour.</>}</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>setLimitModal(false)}>Plus tard</button>
        <button className="primary" onClick={()=>{setLimitModal(false);nav(`/abonnement#${nextPlan.id}`)}}>Voir les offres</button>
      </div>
    </Modal>}
  </>;
}

