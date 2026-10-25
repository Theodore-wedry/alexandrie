import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {ArrowUp} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {InfinityLoader} from '../../components/InfinityLoader';
import type {HerzigAction, HerzigScreen, QxMessage} from '../../lib/quantx/model';
import {parseHerzig, qx, streamHerzig, useQx} from '../../lib/quantx/qx-client';

/** Un retour à la ligne simple reste un retour à la ligne (comme dans les maquettes), sans casser le Markdown. */
const lines=(t:string)=>t.replace(/([^\n])\n(?!\n)/g,'$1  \n');

/** Graphique affiché, envoyé avec chaque message (revalidé par le serveur). */
type ChartContext={ticker:string,tf:string,shown:string[],studies?:unknown[]};

/**
 * Conversation avec Herzig sur un écran : messages enregistrés par le serveur (un fil par écran), réponse en flux,
 * actions structurées (blocs ```herzig```) appliquées une seule fois, à la fin de la réponse.
 */
export function useHerzig(screen:HerzigScreen,opts:{chart?:()=>ChartContext,onActions?:(actions:HerzigAction[],messageId:string)=>void}={}){
  const state=useQx();
  const saved=state?.threads[screen]??[];
  const [live,setLive]=useState<QxMessage[]|null>(null);
  const [stream,setStream]=useState<{id:string,text:string}|null>(null);
  const [error,setError]=useState('');
  const abort=useRef<AbortController|null>(null);
  const optsRef=useRef(opts);optsRef.current=opts;
  const messages=live??saved;
  useEffect(()=>()=>abort.current?.abort(),[]);

  async function send(text:string){
    const clean=text.trim();
    if(!clean||stream)return;
    const base=[...messages,{id:crypto.randomUUID(),role:'user' as const,text:clean,at:Date.now()}];
    setLive(base);setError('');
    const id=crypto.randomUUID();
    setStream({id,text:''});
    const ac=new AbortController();abort.current=ac;
    let full='';
    try{
      for await(const chunk of streamHerzig(screen,base,ac.signal,optsRef.current.chart?.())){full+=chunk;setStream({id,text:full})}
      const next=[...base,{id,role:'assistant' as const,text:full.trim()||'Je n’ai rien à ajouter pour l’instant.',at:Date.now()}];
      setLive(next);setStream(null);
      const {actions}=parseHerzig(full);
      if(actions.length)optsRef.current.onActions?.(actions,id);
      void qx.saveThread(screen,next).catch(()=>{});
    }catch(e){
      if(ac.signal.aborted)return;
      setStream(null);setError(e instanceof Error?e.message:String(e));
      void qx.saveThread(screen,base).catch(()=>{});
    }
  }
  /** Message d’Herzig écrit par l’interface (après une action du serveur), sans appel à l’IA. */
  function say(text:string){
    const next=[...messages,{id:crypto.randomUUID(),role:'assistant' as const,text,at:Date.now()}];
    setLive(next);
    void qx.saveThread(screen,next).catch(()=>{});
  }
  return {messages,stream,error,send,say,busy:stream!==null};
}
export type HerzigConversation=ReturnType<typeof useHerzig>;

/** Liste des messages, réponses rapides et champ de saisie. */
export function HerzigChat({chat,intro=[],suggestions=[],placeholder='Écris à Herzig…',variant='compact',after,children,sendTone='green',input=true}:{
  chat:HerzigConversation,intro?:QxMessage[],suggestions?:string[],placeholder?:string,variant?:'compact'|'medium'|'large',
  /** Contenu affiché sous un message d’Herzig (plan, stratégie…), selon ses actions. */
  after?:(m:QxMessage,actions:HerzigAction[],last:boolean)=>ReactNode,
  /** Affiché après les messages (choix de départ, positions prises…). */
  children?:ReactNode,sendTone?:'green'|'light',
  /** false : pas de champ libre (pendant les questions de départ d’Herzig). */
  input?:boolean,
}){
  const [draft,setDraft]=useState('');
  const end=useRef<HTMLDivElement>(null);
  const all=[...intro,...chat.messages];
  const lastAssistant=[...chat.messages].reverse().find(m=>m.role==='assistant');
  const choices=!chat.busy&&lastAssistant&&chat.messages[chat.messages.length-1]===lastAssistant
    ?parseHerzig(lastAssistant.text).actions.find(a=>a.type==='choices')?.data.choix:undefined;
  const quick=choices??suggestions;
  // Défile seulement quand un message arrive pendant la visite, pas à l’ouverture de l’écran.
  const seen=useRef(all.length);
  useEffect(()=>{if(all.length===seen.current&&!chat.stream)return;seen.current=all.length;end.current?.scrollIntoView({block:'nearest'})},[all.length,chat.stream?.text]);
  const submit=(e:FormEvent)=>{e.preventDefault();if(draft.trim()&&!chat.busy){void chat.send(draft);setDraft('')}};

  return <div className={`qx-chat ${variant}`}>
    <div className="qx-msgs" aria-live="polite">
      {all.map(m=>{
        const parsed=m.role==='assistant'?parseHerzig(m.text):null;
        return <div key={m.id}>
          <div className={`qx-msg ${m.role==='user'?'me':''}`}><div>{parsed?<ReactMarkdown remarkPlugins={[remarkGfm]}>{lines(parsed.text)}</ReactMarkdown>:m.text}</div></div>
          {parsed&&after?.(m,parsed.actions,m===lastAssistant)}
        </div>;
      })}
      {chat.stream&&<div className="qx-msg"><div>{parseHerzig(chat.stream.text).text?<ReactMarkdown remarkPlugins={[remarkGfm]}>{lines(parseHerzig(chat.stream.text).text)}</ReactMarkdown>:<InfinityLoader size={32} className="qx-thinking" label="Herzig prépare sa réponse"/>}</div></div>}
      {children}
      <div ref={end}/>
    </div>
    {chat.error&&<p className="qx-chat-error" role="alert">{chat.error}</p>}
    {quick.length>0&&<div className="qx-sugg">{quick.map(s=><button key={s} type="button" disabled={chat.busy} onClick={()=>void chat.send(s)}>{s}</button>)}</div>}
    {input&&<form className="qx-ask" onSubmit={submit}>
      <input value={draft} onChange={e=>setDraft(e.target.value)} placeholder={placeholder} aria-label="Message à Herzig" maxLength={2000}/>
      <button type="submit" aria-label="Envoyer" className={sendTone==='light'?'light':''} disabled={!draft.trim()||chat.busy}><ArrowUp size={variant==='large'?20:17} strokeWidth={2.2}/></button>
    </form>}
  </div>;
}
