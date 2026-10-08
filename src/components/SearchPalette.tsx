import {useEffect, useMemo, useState} from 'react';
import {MessageSquare, Plus, Search} from 'lucide-react';
import type {Conversation} from '../storage';
import {lastActivity} from '../lib/conversations';

const normalize=(s:string)=>s.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu,'');

function snippet(text:string,query:string){
  const i=normalize(text).indexOf(normalize(query));
  if(i<0)return null;
  const start=Math.max(0,i-30);
  return (start?'…':'')+text.slice(start,i+query.length+60).replace(/[#*`>|$]/g,'').replace(/\s+/g,' ').trim()+'…';
}

/** Recherche dans les titres et le contenu des conversations (⌘K). */
export function SearchPalette({convs,onOpen,onNewChat,onClose}:{convs:Conversation[],onOpen:(id:string)=>void,onNewChat:()=>void,onClose:()=>void}){
  const [query,setQuery]=useState('');
  const [index,setIndex]=useState(0);
  const results=useMemo(()=>{
    const sorted=[...convs].sort((a,b)=>lastActivity(b)-lastActivity(a));
    if(!query.trim())return sorted.slice(0,8).map(c=>({c,snippet:null as string|null}));
    const q=normalize(query.trim());
    return sorted.flatMap(c=>{
      if(normalize(c.title).includes(q))return [{c,snippet:null}];
      const m=c.messages.find(m=>normalize(m.text).includes(q));
      return m?[{c,snippet:snippet(m.text,query.trim())}]:[];
    }).slice(0,12);
  },[convs,query]);
  useEffect(()=>setIndex(0),[query]);

  const choose=(i:number)=>{const r=results[i];if(r){onOpen(r.c.id);onClose()}};
  return <div className="modal-overlay palette-overlay" onClick={onClose}>
    <div className="palette" role="dialog" aria-modal="true" aria-label="Rechercher des conversations" onClick={e=>e.stopPropagation()}>
      <div className="palette-input"><Search size={18}/>
        <input autoFocus placeholder="Rechercher dans tes conversations…" value={query} onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{
            if(e.key==='ArrowDown'){e.preventDefault();setIndex(i=>Math.min(i+1,results.length-1))}
            if(e.key==='ArrowUp'){e.preventDefault();setIndex(i=>Math.max(i-1,0))}
            if(e.key==='Enter'){e.preventDefault();choose(index)}
            if(e.key==='Escape')onClose();
          }}/>
        <kbd>Échap</kbd>
      </div>
      <div className="palette-results" role="listbox">
        {!query&&<button className="palette-item" onClick={()=>{onNewChat();onClose()}}><Plus size={16}/><span><strong>Nouveau chat</strong></span></button>}
        {results.length>0&&<div className="palette-caption">{query?'Résultats':'Récentes'}</div>}
        {results.map((r,i)=><button key={r.c.id} role="option" aria-selected={i===index} className={`palette-item ${i===index?'selected':''}`} onMouseEnter={()=>setIndex(i)} onClick={()=>choose(i)}>
          <MessageSquare size={16}/>
          <span><strong>{r.c.title||'Nouvelle conversation'}</strong>{r.snippet&&<small>{r.snippet}</small>}</span>
          <time>{new Date(lastActivity(r.c)).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</time>
        </button>)}
        {query&&results.length===0&&<p className="palette-empty">Aucune conversation ne correspond à « {query} ».</p>}
        {!query&&convs.length===0&&<p className="palette-empty">Tes conversations apparaîtront ici.</p>}
      </div>
    </div>
  </div>;
}
