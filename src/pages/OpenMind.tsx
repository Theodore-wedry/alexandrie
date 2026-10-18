import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowUp, Eye, FileCode2, ImageIcon, Lock, MessageSquare, Plus, RotateCcw, Square, X} from 'lucide-react';
import {ChatError, streamChat} from '../lib/api';
import {settingsStore} from '../lib/settings';
import {uid} from '../storage';
import {MessageMarkdown} from '../components/MessageMarkdown';
import {InfinityLoader} from '../components/InfinityLoader';
import {FREE_ACCESS, IMAGE_TYPES, MAX_IMAGE_BYTES, buildPreview, extractFiles, fetchOpenMindAccess, imageName, isPage, loadProject, newProject, placeholderPage, saveProject, shrinkImage, splitQuestions, startNormalCheckout,
  type OpenMindAccess, type OpenMindMessage, type OpenMindMode, type OpenMindProject, type ProjectImage, type Question} from '../lib/openmind';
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

const ALMA_STEPS=[
  ['Dis quel site tu veux faire','Un site de foot, de recettes, ton portfolio… ALMA garde ton sujet.'],
  ['Réponds à quelques questions','Ce que tu as déjà fait, le nom du site, tes photos. Un clic suffit.'],
  ['Suis les étapes dans MON SERVEUR','Pour chaque étape : les fichiers, le code, puis comment vérifier. L’aperçu à droite montre ce que tu dois obtenir.'],
];

/** Message envoyé au modèle : le texte, plus le nom des images jointes dans le projet. */
const modelText=(m:OpenMindMessage)=>m.images?.length?`${m.text}\n\n[Image ajoutée au projet : ${m.images.join(', ')}]`:m.text;

export function OpenMindPage({isAdmin}:{isAdmin:boolean}){
  const [project,setProject]=useState<OpenMindProject>(()=>{const p=loadProject();return p.mode==='alma'&&!isAdmin?{...p,mode:'normal'}:p});
  const [access,setAccess]=useState<OpenMindAccess>(FREE_ACCESS);
  const [input,setInput]=useState('');
  const [pending,setPending]=useState<(ProjectImage&{type:string})[]>([]);
  const [notice,setNotice]=useState('');
  const [paying,setPaying]=useState(false);
  const [streaming,setStreaming]=useState<string|null>(null);
  const [tab,setTab]=useState<'preview'|'code'>('preview');
  const [pane,setPane]=useState<'chat'|'result'>('chat');
  const [page,setPage]=useState<string|null>(null);
  const [codeFile,setCodeFile]=useState<string|null>(null);
  const abortRef=useRef<AbortController|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const fileRef=useRef<HTMLInputElement>(null);
  const alma=project.mode==='alma';
  const images=project.images??[];
  const normalLocked=!alma&&access.pricing&&!access.unlocked;

  useEffect(()=>{fetchOpenMindAccess().then(setAccess)},[]);
  useEffect(()=>{if(!saveProject(project))setNotice('Ce projet est trop lourd pour être gardé dans ce navigateur : retire des photos ou démarre un nouveau projet.')},[project]);
  useEffect(()=>{const el=listRef.current;if(el)el.scrollTop=el.scrollHeight},[project.messages]);
  useEffect(()=>()=>abortRef.current?.abort(),[]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),6000);return ()=>clearTimeout(t)},[notice]);

  const {files,latest}=useMemo(()=>extractFiles(project.messages),[project.messages]);
  const pages=files.filter(f=>isPage(f.name));
  // Par défaut : la dernière page écrite, c’est-à-dire ce que l’élève doit obtenir après l’étape en cours.
  const latestPage=latest&&isPage(latest)?latest:pages.at(-1)?.name??null;
  const shownPage=page&&pages.some(p=>p.name===page)?page:latestPage;
  const codeNames=[...files.map(f=>f.name),...images.map(i=>i.name)];
  const shownCode=codeFile&&codeNames.includes(codeFile)?codeFile:latest??codeNames[0]??null;
  useEffect(()=>{setPage(null);setCodeFile(null)},[latest]);
  const srcDoc=useMemo(()=>shownPage?buildPreview(shownPage,files,images):placeholderPage(alma?'L’aperçu de la page apparaîtra ici, à comparer avec ton résultat.':'L’aperçu de ton projet apparaîtra ici.'),[shownPage,files,images,alma]);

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
    if(!text||streaming||normalLocked)return;
    const user:OpenMindMessage={id:uid(),role:'user',text,...(attached.length?{images:attached.map(a=>a.name)}:{})};
    const reply:OpenMindMessage={id:uid(),role:'assistant',text:''};
    const history=[...project.messages.filter(m=>!m.error||m.text),user];
    setProject(p=>({...p,images:[...(p.images??[]),...attached.map(({name,url})=>({name,url}))],messages:[...history,reply]}));
    setInput('');setPending([]);
    setStreaming(reply.id);
    const controller=new AbortController();
    abortRef.current=controller;
    let answer='';
    try{
      const s=settingsStore.get();
      for await(const chunk of streamChat({
        conversationId:project.id,
        // Seul le dernier message transmet ses images au modèle ; les précédents, leur nom.
        messages:history.map((m,i)=>({role:m.role,content:modelText(m),...(i===history.length-1&&attached.length?{attachments:attached.map(a=>({name:a.name,type:a.type,data:a.url.slice(a.url.indexOf(',')+1)}))}:{})})),
        effort:'moyen',model:s.model,
        personalization:{tone:s.tone},
        mode:alma?'alma':'openmind',
      },controller.signal)){answer+=chunk;update(reply.id,{text:answer})}
    }catch(e){
      if(e instanceof ChatError&&e.code==='payment_required')fetchOpenMindAccess().then(setAccess);
      if(!controller.signal.aborted)update(reply.id,{error:e instanceof ChatError?e.message:'La réponse a été interrompue. Réessaie dans un instant.'});
    }finally{
      setStreaming(null);
      abortRef.current=null;
    }
  }

  async function pay(){
    setPaying(true);
    const r=await startNormalCheckout();
    setPaying(false);
    if('url' in r)location.assign(r.url);
    else setNotice(r.error);
  }

  const reset=(mode:OpenMindMode=project.mode)=>{abortRef.current?.abort();setProject(newProject(mode));setInput('');setPending([]);setPane('chat')};
  const switchMode=(mode:OpenMindMode)=>{if(mode===project.mode)return;if(project.messages.length)reset(mode);else setProject(p=>({...p,mode}))};
  const lastAssistant=project.messages.map(m=>m.role).lastIndexOf('assistant');
  const priceTag=(m:OpenMindMode)=>!access.pricing?null:m==='alma'?'Gratuit':access.unlocked?null:access.priceLabel;
  const codeShownFile=files.find(f=>f.name===shownCode);
  const codeShownImage=images.find(i=>i.name===shownCode);

  return <section className={`omw-work show-${pane}`}>
    <div className="omw-switch" role="tablist" aria-label="Affichage">
      <button role="tab" aria-selected={pane==='chat'} onClick={()=>setPane('chat')}><MessageSquare size={14}/>Chat</button>
      <button role="tab" aria-selected={pane==='result'} onClick={()=>setPane('result')}><Eye size={14}/>Résultat{files.length>0&&<span className="omw-count">{files.length}</span>}</button>
    </div>

    <div className="omw-chat-pane">
      <div className="omw-chat-head">
        {isAdmin?<div className="omw-modes" role="radiogroup" aria-label="Mode">
          {(['alma','normal'] as const).map(m=><button key={m} role="radio" aria-checked={project.mode===m} className={project.mode===m?'active':''} onClick={()=>switchMode(m)}>
            {m==='alma'?'ALMA':'Normal'}{priceTag(m)&&<em className={m==='alma'?'free':''}>{priceTag(m)}</em>}
          </button>)}
        </div>:<span className="omw-title">OpenMind</span>}
        <button className="omw-new" onClick={()=>reset()} disabled={!project.messages.length}><Plus size={15}/>Nouveau projet</button>
      </div>

      <div className="omw-messages" ref={listRef}>
        {!project.messages.length&&(normalLocked
          ?<div className="omw-intro">
            <span className="omw-kicker"><Lock size={13}/>Mode Normal · {access.priceLabel}</span>
            <h2>OpenMind écrit tout le projet pour toi.</h2>
            <p>En mode Normal, OpenMind construit directement ton site, ton outil ou ton jeu, sans t’expliquer chaque étape. Il se débloque une fois pour {access.priceLabel}.</p>
            <div className="omw-intro-actions">
              <button className="primary" onClick={pay} disabled={paying}>{paying?'Ouverture du paiement…':`Débloquer pour ${access.priceLabel}`}</button>
              <button className="secondary" onClick={()=>switchMode('alma')}>Rester en mode ALMA (gratuit)</button>
            </div>
            {!access.billing&&<small>Le paiement n’est pas encore ouvert. Le mode ALMA reste gratuit en attendant.</small>}
          </div>
          :alma?<div className="omw-intro">
            <span className="omw-kicker">Mode guidé{access.pricing&&' · Gratuit'}</span>
            <h2>ALMA te guide pas à pas.</h2>
            <p>Tu n’as jamais codé ? C’est fait pour toi. Tu écris ton site toi-même, et ALMA te dit exactement quoi faire.</p>
            <ol className="omw-steps">{ALMA_STEPS.map(([t,d],i)=><li key={t}><span>{i+1}</span><div><strong>{t}</strong><p>{d}</p></div></li>)}</ol>
            {isAdmin&&<button className="omw-link" onClick={()=>switchMode('normal')}>Tu sais déjà coder ? Passe en mode Normal{access.pricing&&!access.unlocked?` (${access.priceLabel})`:''}</button>}
          </div>
          :<div className="omw-intro">
            <span className="omw-kicker">Mode Normal</span>
            <h2>Que veux-tu construire ?</h2>
            <p>Un site, un outil ou un petit jeu. Le code s’affiche à droite, avec un aperçu en direct.</p>
            {isAdmin&&<button className="omw-link" onClick={()=>switchMode('alma')}>Débutant ? Le mode ALMA te guide pas à pas</button>}
          </div>)}
        {project.messages.map((m,i)=>{
          if(m.role==='user')return <article key={m.id} className="message user">
            {m.images?.map(n=>{const img=images.find(x=>x.name===n);return <div className="omw-attached" key={n}>{img&&<img src={img.url} alt=""/>}<span>{n}</span></div>})}
            <div className="message-text"><p>{m.text}</p></div>
          </article>;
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

      {notice&&<div className="omw-notice" role="status">{notice}<button aria-label="Fermer" onClick={()=>setNotice('')}><X size={14}/></button></div>}
      <form className={`omw-input ${normalLocked?'is-locked':''}`} onSubmit={e=>{e.preventDefault();send(input)}}>
        {pending.length>0&&<div className="omw-pending">{pending.map(p=><div key={p.name}><img src={p.url} alt=""/><span>{p.name}</span>
          <button type="button" aria-label={`Retirer ${p.name}`} onClick={()=>setPending(list=>list.filter(x=>x.name!==p.name))}><X size={13}/></button></div>)}</div>}
        <div className="omw-input-row">
          <button type="button" className="omw-attach" aria-label="Joindre une photo (JPG, PNG ou WebP)" title="Joindre une photo" disabled={normalLocked} onClick={()=>fileRef.current?.click()}><ImageIcon size={18}/></button>
          <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={e=>{addImages(e.target.files);e.target.value=''}}/>
          <textarea value={input} rows={1} aria-label="Message à OpenMind" disabled={normalLocked}
            placeholder={normalLocked?`Mode Normal : ${access.priceLabel}`:alma?'Quel site veux-tu faire ?':'Décris ce que tu veux construire'}
            onChange={e=>setInput(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(input)}}}/>
          {streaming
            ?<button type="button" className="send" aria-label="Arrêter" onClick={()=>abortRef.current?.abort()}><Square size={13} fill="currentColor"/></button>
            :<button type="submit" className="send" aria-label="Envoyer" disabled={normalLocked||(!input.trim()&&!pending.length)}><ArrowUp size={17}/></button>}
        </div>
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
        {codeNames.length>0&&<div className="omw-files" role="tablist" aria-label="Fichiers">{codeNames.map(n=><button key={n} role="tab" aria-selected={n===shownCode} onClick={()=>setCodeFile(n)}>{n}</button>)}</div>}
        <div className="omw-code">
          {codeShownFile?<MessageMarkdown key={codeShownFile.name} text={'```'+codeShownFile.lang+' '+codeShownFile.name+'\n'+codeShownFile.code+'\n```'} plainCode={alma}/>
            :codeShownImage?<figure className="omw-image"><img src={codeShownImage.url} alt={codeShownImage.name}/><figcaption>{codeShownImage.name}</figcaption></figure>
            :<p className="omw-code-empty">Le code des fichiers apparaîtra ici.</p>}
        </div>
      </>}
    </div>
  </section>;
}
