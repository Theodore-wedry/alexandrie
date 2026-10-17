import {useState} from 'react';
import {ArrowUpLeft, X} from 'lucide-react';
import {PROMPT_CATEGORIES} from '../lib/prompts';

const display=(text:string)=>/\s$/.test(text)?text.trim().replace(/\s*:$/,'')+'…':text;

/** Rangée de catégories ; un clic ouvre les prompts sous le champ, un clic sur un prompt préremplit le champ. */
export function PromptCategories({onPick}:{onPick:(text:string)=>void}){
  const [open,setOpen]=useState<string|null>(null);
  const category=PROMPT_CATEGORIES.find(c=>c.id===open);
  return <div className="prompt-zone">
    <div className="prompt-chips" aria-label="Catégories d’idées" inert={!!category}>
      {PROMPT_CATEGORIES.map((c,i)=><button key={c.id} onClick={()=>setOpen(c.id)} aria-expanded={open===c.id} style={{animationDelay:`${i*30}ms`}}><c.icon size={16} strokeWidth={1.7}/>{c.label}</button>)}
    </div>
    {category&&<div className="prompt-panel" role="region" aria-label={`Idées · ${category.label}`}
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(null)}}}>
      <div className="prompt-panel-head">
        <span><category.icon size={15}/>{category.label}</span>
        <button className="icon-button" aria-label="Fermer les idées" onClick={()=>setOpen(null)}><X size={16}/></button>
      </div>
      <ul>{category.prompts.map((p,i)=><li key={p.text} style={{animationDelay:`${40+i*35}ms`}}>
        <button autoFocus={i===0} onClick={()=>{onPick(p.text);setOpen(null)}}><span>{display(p.text)}</span><ArrowUpLeft size={15}/></button>
      </li>)}</ul>
    </div>}
  </div>;
}
