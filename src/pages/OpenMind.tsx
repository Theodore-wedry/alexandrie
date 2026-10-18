import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowUp, Code2, Eye, FileCode2, MessageSquare, Plus, RotateCcw, Square} from 'lucide-react';
import {ChatError, streamChat} from '../lib/api';
import {settingsStore} from '../lib/settings';
import {uid} from '../storage';
import {MessageMarkdown} from '../components/MessageMarkdown';
import {InfinityLoader} from '../components/InfinityLoader';
import {buildPreview, extractFiles, isPage, loadProject, newProject, placeholderPage, saveProject, splitQuestions, type OpenMindMessage, type OpenMindMode, type OpenMindProject, type Question} from '../lib/openmind';
import './openmind.css';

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
      <button type="submit" disabled={!other.trim()} aria-label="Envoyer"><ArrowUp size={15}/></button>
    </form>}
  </div>;
}

export function OpenMindPage({isAdmin}:{isAdmin:boolean}){
  const [project,setProject]=useState<OpenMindProject>(()=>{const p=loadProject();return p.mode==='alma'&&!isAdmin?{...p,mode:'normal'}:p});
  const [input,setInput]=useState('');
  const [streaming,setStreaming]=useState<string|null>(null);
  const [tab,setTab]=useState<'preview'|'code'>('preview');
  const [pane,setPane]=useState<'chat'|'result'>('chat');
  const [page,setPage]=useState<string|null>(null);
  const [codeFile,setCodeFile]=useState<string|null>(null);
  const abortRef=useRef<AbortController|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const alma=project.mode==='alma';

  useEffect(()=>{saveProject(project)},[project]);
  useEffect(()=>{const el=listRef.current;if(el)el.scrollTop=el.scrollHeight},[project.messages]);
  useEffect(()=>()=>abortRef.current?.abort(),[]);

  const {files,latest}=useMemo(()=>extractFiles(project.messages),[project.messages]);
  const pages=files.filter(f=>isPage(f.name));
  // Par défaut : la dernière page écrite, c’est-à-dire ce que l’élève doit obtenir après l’étape en cours.
  const latestPage=latest&&isPage(latest)?latest:pages.at(-1)?.name??null;
  const shownPage=page&&pages.some(p=>p.name===page)?page:latestPage;
  const shownCode=codeFile&&files.some(f=>f.name===codeFile)?codeFile:latest??files[0]?.name??null;
  useEffect(()=>{setPage(null);setCodeFile(null)},[latest]);
  const srcDoc=useMemo(()=>shownPage?buildPreview(shownPage,files):placeholderPage(alma?'L’aperçu de la page apparaîtra ici, à comparer avec ton résultat.':'L’aperçu de ton projet apparaîtra ici.'),[shownPage,files,alma]);

  useEffect(()=>{
    const onMessage=(e:MessageEvent)=>{
      if(e.data?.openmind!=='open'||typeof e.data.file!=='string')return;
      const target=pages.find(p=>p.name.toLowerCase()===e.data.file.toLowerCase());
      if(target)setPage(target.name);
    };
    window.addEventListener('message',onMessage);
    return ()=>window.removeEventListener('message',onMessage);
  },[pages]);

  const update=(id:string,patch:Partial<OpenMindMessage>)=>setProject(p=>({...p,messages:p.messages.map(m=>m.id===id?{...m,...patch}:m)}));

  async function send(text:string){
    text=text.trim();
    if(!text||streaming)return;
    const user:OpenMindMessage={id:uid(),role:'user',text};
    const reply:OpenMindMessage={id:uid(),role:'assistant',text:''};
    const history=[...project.messages.filter(m=>!m.error||m.text),user];
    setProject(p=>({...p,messages:[...history,reply]}));
    setInput('');
    setStreaming(reply.id);
    const controller=new AbortController();
    abortRef.current=controller;
    let answer='';
    try{
      const s=settingsStore.get();
      for await(const chunk of streamChat({
        conversationId:project.id,
        messages:history.map(m=>({role:m.role,content:m.text})),
        effort:'moyen',model:s.model,
        personalization:{tone:s.tone},
        mode:alma?'alma':'openmind',
      },controller.signal)){answer+=chunk;update(reply.id,{text:answer})}
    }catch(e){
      if(!controller.signal.aborted)update(reply.id,{error:e instanceof ChatError?e.message:'La réponse a été interrompue. Réessaie dans un instant.'});
    }finally{
      setStreaming(null);
      abortRef.current=null;
    }
  }

  const reset=(mode:OpenMindMode=project.mode)=>{abortRef.current?.abort();setProject(newProject(mode));setInput('');setPane('chat')};
  const switchMode=(mode:OpenMindMode)=>{if(mode===project.mode)return;if(project.messages.length)reset(mode);else setProject(p=>({...p,mode}))};
  const lastAssistant=project.messages.map(m=>m.role).lastIndexOf('assistant');

  return <section className={`omw-work show-${pane}`}>
    <div className="omw-switch" role="tablist" aria-label="Affichage">
      <button role="tab" aria-selected={pane==='chat'} onClick={()=>setPane('chat')}><MessageSquare size={14}/>Chat</button>
      <button role="tab" aria-selected={pane==='result'} onClick={()=>setPane('result')}><Eye size={14}/>Résultat{files.length>0&&<span className="omw-count">{files.length}</span>}</button>
    </div>

    <div className="omw-chat-pane">
      <div className="omw-chat-head">
        {isAdmin?<div className="omw-modes" role="radiogroup" aria-label="Mode">
          {(['normal','alma'] as const).map(m=><button key={m} role="radio" aria-checked={project.mode===m} className={project.mode===m?'active':''} onClick={()=>switchMode(m)}>{m==='normal'?'Normal':'ALMA'}</button>)}
        </div>:<span className="omw-title">OpenMind</span>}
        <button className="omw-new" onClick={()=>reset()} disabled={!project.messages.length}><Plus size={15}/>Nouveau projet</button>
      </div>

      <div className="omw-messages" ref={listRef}>
        {!project.messages.length&&<div className="omw-empty">
          <Code2 size={26} strokeWidth={1.5}/>
          <h2>{alma?'Mode ALMA':'Que veux-tu construire ?'}</h2>
          <p>{alma?'Dis quel site tu veux faire. OpenMind te guide étape par étape dans MON SERVEUR, et l’aperçu à droite montre ce que tu dois obtenir.':'Un site, un outil ou un petit jeu. Le code s’affiche à droite, avec un aperçu en direct.'}</p>
        </div>}
        {project.messages.map((m,i)=>{
          if(m.role==='user')return <article key={m.id} className="message user"><div className="message-text"><p>{m.text}</p></div></article>;
          const {text,questions}=splitQuestions(m.text);
          const live=streaming===m.id;
          return <article key={m.id} className="message assistant">
            {live&&!m.text&&<div className="thinking"><InfinityLoader size={32} label="OpenMind prépare sa réponse"/>OpenMind réfléchit…</div>}
            {text&&<div className="message-text"><MessageMarkdown text={text} streaming={live} plainCode={alma}/></div>}
            {questions.map((q,j)=><QuestionCard key={j} q={q} active={i===lastAssistant&&!streaming&&j===questions.length-1} onPick={send}/>)}
            {m.error&&<div role="alert" className="error">{m.error}<button onClick={()=>{const last=project.messages[i-1];setProject(p=>({...p,messages:p.messages.slice(0,i-1)}));if(last)setTimeout(()=>send(last.text))}}><RotateCcw size={13}/>Réessayer</button></div>}
          </article>;
        })}
      </div>

      <form className="omw-input" onSubmit={e=>{e.preventDefault();send(input)}}>
        <textarea value={input} rows={1} aria-label="Message à OpenMind" placeholder={alma?'Quel site veux-tu faire ?':'Décris ce que tu veux construire'}
          onChange={e=>setInput(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(input)}}}/>
        {streaming
          ?<button type="button" className="send" aria-label="Arrêter" onClick={()=>abortRef.current?.abort()}><Square size={13} fill="currentColor"/></button>
          :<button type="submit" className="send" aria-label="Envoyer" disabled={!input.trim()}><ArrowUp size={17}/></button>}
      </form>
    </div>

    <div className="omw-result-pane">
      <div className="omw-result-head">
        <strong>Résultat</strong>
        <div className="omw-tabs" role="tablist" aria-label="Résultat">
          <button role="tab" aria-selected={tab==='preview'} onClick={()=>setTab('preview')}><Eye size={14}/>Aperçu</button>
          <button role="tab" aria-selected={tab==='code'} onClick={()=>setTab('code')}><FileCode2 size={14}/>Code</button>
        </div>
      </div>
      {tab==='preview'?<>
        {pages.length>1&&<div className="omw-files" role="tablist" aria-label="Pages">{pages.map(p=><button key={p.name} role="tab" aria-selected={p.name===shownPage} onClick={()=>setPage(p.name)}>{p.name}</button>)}</div>}
        <iframe className="omw-frame" title="Aperçu" sandbox="allow-scripts" srcDoc={srcDoc}/>
      </>:<>
        {files.length>0&&<div className="omw-files" role="tablist" aria-label="Fichiers">{files.map(f=><button key={f.name} role="tab" aria-selected={f.name===shownCode} onClick={()=>setCodeFile(f.name)}>{f.name}</button>)}</div>}
        <div className="omw-code">
          {shownCode?<MessageMarkdown key={shownCode} text={'```'+(files.find(f=>f.name===shownCode)!.lang)+' '+shownCode+'\n'+files.find(f=>f.name===shownCode)!.code+'\n```'} plainCode={alma}/>
            :<p className="omw-code-empty">Le code des fichiers apparaîtra ici.</p>}
        </div>
      </>}
    </div>
  </section>;
}
