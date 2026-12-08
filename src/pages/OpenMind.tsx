import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ArrowDown, ArrowUp, Check, ChevronDown, Copy, Folder, Laptop, Lock, Plus, RotateCcw, ScanSearch, Square, X} from 'lucide-react';
import {ChatError, streamChat} from '../lib/api';
import {settingsStore} from '../lib/settings';
import {uid} from '../storage';
import {Logo} from '../components/Logo';
import {MessageMarkdown} from '../components/MessageMarkdown';
import {InfinityLoader} from '../components/InfinityLoader';
import {IMAGE_TYPES, MAX_IMAGE_BYTES, imageName, shrinkImage, splitQuestions,
  type OpenMindAccess, type OpenMindMessage, type OpenMindMode, type ProjectImage, type Question} from '../lib/openmind';
import {createThread, titleFrom, updateThread, wsStore, type OmProject, type OmThread} from '../lib/openmind-workspace';
import {QuotaNote, almaBlocked} from './openmind/QuotaNote';
import './openmind.css';
import {MODEL_NAMES, OPENMIND_MODES} from '../lib/brand/models';

/** Carte de question à choix (outil poser_question) : un clic envoie le choix comme message. */
function QuestionCard({q,active,onPick}:{q:Question,active:boolean,onPick:(text:string)=>void}){
  const [other,setOther]=useState('');
  return <div className={`omw-question ${active?'':'is-done'}`} role="group" aria-label={q.question}>
    <strong>{q.question}</strong>
    <div className="omw-choices">
      {q.choix.map(c=><button key={c} disabled={!active} onClick={()=>onPick(c)}>{c}</button>)}
    </div>
    {active&&<form className="omw-other" onSubmit={e=>{e.preventDefault();if(other.trim())onPick(other.trim())}}>
      <input value={other} onChange={e=>setOther(e.target.value)} placeholder="Autre…" aria-label="Autre réponse"/>
      <button type="submit" disabled={!other.trim()} aria-label="Envoyer"><ArrowUp size={14}/></button>
    </form>}
  </div>;
}

/** Message envoyé au modèle : le texte, plus le nom des images jointes dans le projet. */
const modelText=(m:OpenMindMessage)=>m.images?.length?`${m.text}\n\n[Image ajoutée au projet : ${m.images.join(', ')}]`:m.text;

type Props={
  project:OmProject,
  projects:OmProject[],
  /** null : nouvelle conversation, créée au premier message. */
  thread:OmThread|null,
  mode:OpenMindMode,
  access:OpenMindAccess,
  onRefreshAccess:()=>void,
  onCreated:(threadId:string)=>void,
  onSwitchMode:(mode:OpenMindMode)=>void,
  onNewProject:()=>void,
  nav:(path:string)=>void,
};

/** Conversation OpenMind, façon Cursor / ChatGPT : boîte de saisie sombre au centre, sélecteur de modèle intégré, colonne unique. */
export function ThreadView({project,projects,thread,mode,access,onRefreshAccess,onCreated,onSwitchMode,onNewProject,nav}:Props){
  const [input,setInput]=useState('');
  const [pending,setPending]=useState<(ProjectImage&{type:string})[]>([]);
  const [notice,setNotice]=useState('');
  const [streaming,setStreaming]=useState<string|null>(null);
  const [copiedId,setCopiedId]=useState<string|null>(null);
  const [showJump,setShowJump]=useState(false);
  const [modeMenu,setModeMenu]=useState(false);
  const [projMenu,setProjMenu]=useState(false);
  const abortRef=useRef<AbortController|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const stickRef=useRef(true);
  const fileRef=useRef<HTMLInputElement>(null);
  const textareaRef=useRef<HTMLTextAreaElement>(null);
  const alma=mode==='alma';
  const messages=thread?.messages??[];
  const images=thread?.images??[];
  const normalLocked=!alma&&!access.unlocked;
  const quotaBlocked=alma&&almaBlocked(access);
  const locked=normalLocked||quotaBlocked;
  const ready=(input.trim().length>0||pending.length>0)&&!streaming&&!locked;

  const onScroll=()=>{
    const el=listRef.current;if(!el)return;
    const atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<48;
    stickRef.current=atBottom;setShowJump(!atBottom);
  };
  const jumpToBottom=()=>{const el=listRef.current;if(el){stickRef.current=true;el.scrollTo({top:el.scrollHeight,behavior:'smooth'})}};
  useLayoutEffect(()=>{if(stickRef.current&&listRef.current)listRef.current.scrollTop=listRef.current.scrollHeight},[messages,streaming]);
  useLayoutEffect(()=>{stickRef.current=true;setShowJump(false);if(listRef.current)listRef.current.scrollTop=listRef.current.scrollHeight},[thread?.id]);
  useEffect(()=>()=>abortRef.current?.abort(),[]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),6000);return ()=>clearTimeout(t)},[notice]);
  useEffect(()=>{setPending([]);setModeMenu(false);setProjMenu(false)},[thread?.id,project.id]);
  useEffect(()=>{
    if(!modeMenu&&!projMenu)return;
    const close=()=>{setModeMenu(false);setProjMenu(false)};
    addEventListener('click',close);
    return ()=>removeEventListener('click',close);
  },[modeMenu,projMenu]);

  const copyMsg=useCallback((id:string,text:string)=>{
    navigator.clipboard.writeText(text).then(()=>{setCopiedId(id);setTimeout(()=>setCopiedId(c=>c===id?null:c),1500)},()=>{});
  },[]);

  async function addImages(list:FileList|null){
    for(const file of Array.from(list??[])){
      if(!IMAGE_TYPES.includes(file.type)){setNotice(`« ${file.name} » : seules les images JPG, PNG et WebP sont acceptées.`);continue}
      if(file.size>MAX_IMAGE_BYTES){setNotice(`« ${file.name} » dépasse 8 Mo.`);continue}
      try{
        const {url,type}=await shrinkImage(file);
        setPending(p=>[...p,{name:imageName(file.name.replace(/\.(jpe?g|png|webp)$/i,'')+'.'+type.split('/')[1].replace('jpeg','jpg'),[...images,...p].map(i=>i.name)),url,type}]);
      }catch{setNotice(`« ${file.name} » n’a pas pu être lue.`)}
    }
  }

  async function send(raw:string){
    const attached=pending;
    const text=raw.trim()||(attached.length?(attached.length>1?'Voici mes images.':'Voici mon image.'):'');
    if(!text||streaming||locked)return;
    let id=thread?.id;
    if(!id){id=createThread(project.id,mode).id;onCreated(id)}
    const current=wsStore.get().threads.find(t=>t.id===id)!;
    const user:OpenMindMessage={id:uid(),role:'user',text,...(attached.length?{images:attached.map(a=>a.name)}:{})};
    const reply:OpenMindMessage={id:uid(),role:'assistant',text:''};
    const history=[...current.messages.filter(m=>!m.error||m.text),user];
    const threadId=id;
    stickRef.current=true;
    updateThread(threadId,t=>({...t,title:t.title||titleFrom(text),updated:Date.now(),images:[...(t.images??[]),...attached.map(({name,url})=>({name,url}))],messages:[...history,reply]}));
    const patch=(p:Partial<OpenMindMessage>)=>updateThread(threadId,t=>({...t,messages:t.messages.map(m=>m.id===reply.id?{...m,...p}:m)}));
    setInput('');setPending([]);
    setStreaming(reply.id);
    const controller=new AbortController();
    abortRef.current=controller;
    let answer='';
    try{
      const s=settingsStore.get();
      for await(const chunk of streamChat({
        conversationId:threadId,
        messages:history.map((m,i)=>({role:m.role,content:modelText(m),...(i===history.length-1&&attached.length?{attachments:attached.map(a=>({name:a.name,type:a.type,data:a.url.slice(a.url.indexOf(',')+1)}))}:{})})),
        effort:'moyen',model:s.model,
        personalization:{tone:s.tone},
        mode:alma?'alma':'openmind',
      },controller.signal)){answer+=chunk;patch({text:answer})}
    }catch(e){
      if(!controller.signal.aborted)patch({error:e instanceof ChatError?e.message:'La réponse a été interrompue. Réessaie dans un instant.'});
    }finally{
      setStreaming(null);
      abortRef.current=null;
      updateThread(threadId,t=>({...t,updated:Date.now()}));
      onRefreshAccess();
    }
  }

  const lastAssistant=messages.map(m=>m.role).lastIndexOf('assistant');
  const retry=(i:number)=>{
    const last=messages[i-1];
    if(!thread||!last)return;
    updateThread(thread.id,t=>({...t,messages:t.messages.slice(0,i-1)}));
    setTimeout(()=>send(last.text));
  };

  const composerBox=<div className="omw-composer-wrap">
    {notice&&<div className="omw-notice" role="status">{notice}<button aria-label="Fermer" onClick={()=>setNotice('')}><X size={14}/></button></div>}
    {alma&&quotaBlocked&&<QuotaNote access={access} nav={nav}/>}
    <form className={`omw-input ${locked?'is-locked':''} ${ready?'is-ready':''}`} onSubmit={e=>{e.preventDefault();send(input)}}>
      {pending.length>0&&<div className="omw-pending">{pending.map(p=><div key={p.name}><img src={p.url} alt=""/><span>{p.name}</span>
        <button type="button" aria-label={`Retirer ${p.name}`} onClick={()=>setPending(list=>list.filter(x=>x.name!==p.name))}><X size={13}/></button></div>)}</div>}
      <textarea ref={textareaRef} value={input} rows={2} aria-label="Message à OpenMind" disabled={locked}
        placeholder={quotaBlocked?'Limite du jour atteinte':normalLocked?`Mode ${MODEL_NAMES.main} · Normal verrouillé`:alma?(messages.length?`Réponds à ${MODEL_NAMES.guided} ou pose ta question…`:'Décris ton projet, ce que tu as déjà fait, ou colle ton code…'):'Décris ce que tu veux construire…'}
        onChange={e=>setInput(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(input)}}}/>
      <div className="omw-input-bar">
        <button type="button" className="omw-attach" aria-label="Joindre une photo (JPG, PNG ou WebP)" title="Joindre une photo" disabled={locked} onClick={()=>fileRef.current?.click()}><Plus size={15}/></button>
        <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={e=>{addImages(e.target.files);e.target.value=''}}/>
        <div className="omw-bar-right">
          <div className="omw-mode-picker" onClick={e=>e.stopPropagation()}>
            <button type="button" className="omw-mode-trigger" aria-haspopup="menu" aria-expanded={modeMenu} onClick={()=>{setProjMenu(false);setModeMenu(v=>!v)}}>
              <span>{OPENMIND_MODES[mode]}</span>
              <ChevronDown size={13}/>
            </button>
            {modeMenu&&<div className="omw-popover" role="menu" aria-label="Mode OpenMind">
              {(['alma','normal'] as const).map(m=>{
                const isLocked=m==='normal'&&!access.unlocked;
                return <button key={m} type="button" role="menuitemradio" aria-checked={mode===m} className={mode===m?'is-selected':''}
                  onClick={()=>{setModeMenu(false);onSwitchMode(m)}}>
                  <div>
                    <strong>{OPENMIND_MODES[m]}{m==='alma'?<em className="free">Gratuit</em>:isLocked?<em>BASIC</em>:null}</strong>
                    <small>{m==='alma'?'Te guide pas à pas, une étape à la fois':'Écrit le code complet du projet'}</small>
                  </div>
                  {mode===m&&<Check size={14}/>}
                </button>;
              })}
            </div>}
          </div>
          {streaming
            ?<button type="button" className="send is-stop" aria-label="Arrêter" onClick={()=>abortRef.current?.abort()}><Square size={11} fill="currentColor"/></button>
            :<button type="submit" className={`send ${ready?'ready':''}`} aria-label="Envoyer" disabled={!ready}><ArrowUp size={15}/></button>}
        </div>
      </div>
    </form>
  </div>;

  return <section className={`omw-work ${messages.length?'has-messages':'is-empty'}`}>
    {!messages.length
      ?<div className="omw-welcome">
        <div className="omw-stage">
          <div className="omw-context" onClick={e=>e.stopPropagation()}>
            <div className="omw-proj-picker">
              <button type="button" className="omw-context-btn" aria-haspopup="menu" aria-expanded={projMenu} onClick={()=>{setModeMenu(false);setProjMenu(v=>!v)}}>
                <span>{project.name}</span>
                <ChevronDown size={13}/>
              </button>
              {projMenu&&<div className="omw-popover is-left" role="menu" aria-label="Choisir un projet">
                {projects.map(p=><button key={p.id} type="button" role="menuitemradio" aria-checked={p.id===project.id} className={p.id===project.id?'is-selected':''}
                  onClick={()=>{setProjMenu(false);nav(`/openmind/${p.id}`)}}>
                  <Folder size={13}/>
                  <span>{p.name}</span>
                  {p.id===project.id&&<Check size={14}/>}
                </button>)}
                <hr/>
                <button type="button" role="menuitem" onClick={()=>{setProjMenu(false);onNewProject()}}>
                  <Plus size={13}/><span>Nouveau projet</span>
                </button>
              </div>}
            </div>
            <span className="omw-context-env"><Laptop size={13}/>OpenMind</span>
          </div>

          {normalLocked
            ?<div className="omw-locked-box">
              <div>
                <strong><Lock size={13}/>{OPENMIND_MODES.normal}</strong>
                <p>En mode {OPENMIND_MODES.normal}, OpenMind construit directement ton site, ton outil ou ton jeu. Inclus dès l’offre BASIC ({access.priceLabel}/mois).</p>
              </div>
              <div className="omw-locked-actions">
                <button className="primary" onClick={()=>nav('/abonnement#rat')}>Voir l’offre BASIC</button>
                <button className="secondary" onClick={()=>onSwitchMode('alma')}>Passer en {MODEL_NAMES.guided}</button>
              </div>
            </div>
            :<>
              {composerBox}
              <div className="omw-pills">
                <button type="button" onClick={()=>{setInput('Je commence un nouveau site de zéro');textareaRef.current?.focus()}}>Créer un site pas à pas</button>
                <button type="button" onClick={()=>{setInput('J’ai un problème dans mon code, voici ce que j’ai fait : ');textareaRef.current?.focus()}}>Corriger mon code</button>
                <button type="button" onClick={()=>nav(`/openmind/${project.id}/revue`)}><ScanSearch size={13}/>Revue de code</button>
              </div>
            </>}
        </div>

        <p className="omw-foot-hint">
          {access.alma&&access.alma.remaining>0
            ?<>Il te reste <code>{access.alma.remaining}/{access.alma.limit}</code> requête{access.alma.remaining>1?'s':''} aujourd’hui — utilise <code>Revue de code</code> pour faire relire un fichier entier</>
            :<>OpenMind t’accompagne sur tes projets web — utilise <code>Revue de code</code> pour vérifier un fichier ligne par ligne</>}
        </p>
      </div>
      :<>
        <div className="omw-messages" ref={listRef} onScroll={onScroll} onWheel={e=>{if(e.deltaY<0&&streaming)stickRef.current=false}}>
          <div className="omw-thread">
            {messages.map((m,i)=>{
              if(m.role==='user')return <article key={m.id} className="message user">
                {m.images?.map(n=>{const img=images.find(x=>x.name===n);return <div className="omw-attached" key={n}>{img&&<img src={img.url} alt=""/>}<span>{n}</span></div>})}
                <div className="message-text"><p>{m.text}</p></div>
                {!streaming&&<div className="message-actions">
                  <button aria-label="Copier le message" title="Copier" onClick={()=>copyMsg(m.id,m.text)}>{copiedId===m.id?<Check size={14}/>:<Copy size={14}/>}</button>
                </div>}
              </article>;
              const {text,questions}=splitQuestions(m.text);
              const live=streaming===m.id;
              const waiting=live&&!m.text;
              return <article key={m.id} className={`message assistant ${live?'is-streaming':''} ${waiting?'is-thinking':''} ${i===lastAssistant?'is-last':''}`}>
                <div className="message-author">
                  <span className="author-avatar">
                    {!waiting&&<Logo symbol/>}
                    {waiting&&<InfinityLoader label="OpenMind prépare sa réponse"/>}
                  </span>
                  {waiting
                    ?<span className="thinking-label">OpenMind réfléchit…</span>
                    :<><strong>{alma?MODEL_NAMES.guided:'OpenMind'}</strong>{live&&<span className="green-dot pulse" aria-hidden="true"/>}</>}
                </div>
                {text&&<div className="message-text"><MessageMarkdown text={text} streaming={live} plainCode={alma}/></div>}
                {questions.map((q,j)=><QuestionCard key={j} q={q} active={i===lastAssistant&&!streaming&&!locked&&j===questions.length-1} onPick={send}/>)}
                {m.error&&<div role="alert" className="error">{m.error}{!locked&&<button onClick={()=>retry(i)}><RotateCcw size={13}/>Réessayer</button>}</div>}
                {!live&&text&&<div className="message-actions">
                  <button aria-label="Copier la réponse" title="Copier" onClick={()=>copyMsg(m.id,text)}>{copiedId===m.id?<Check size={15}/>:<Copy size={15}/>}</button>
                  {i===lastAssistant&&!locked&&<button aria-label="Régénérer la réponse" title="Régénérer" onClick={()=>retry(i)}><RotateCcw size={15}/></button>}
                </div>}
              </article>;
            })}
          </div>
        </div>
        <div className="omw-bottom">
          {showJump&&<button className="jump-bottom" aria-label="Revenir en bas" onClick={jumpToBottom}><ArrowDown size={17}/></button>}
          {composerBox}
        </div>
      </>}
  </section>;
}
