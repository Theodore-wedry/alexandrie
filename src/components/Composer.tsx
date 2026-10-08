import {useLayoutEffect, useRef, useState, type RefObject} from 'react';
import {ArrowUp, Check, ChevronDown, FileText, Plus, Square, X} from 'lucide-react';
import type {Attachment, Effort} from '../storage';
import {EFFORTS, effortLabel} from '../lib/settings';

type Props={
  variant:'welcome'|'bottom',
  value:string,
  onChange:(value:string)=>void,
  textareaRef:RefObject<HTMLTextAreaElement|null>,
  attachments:Attachment[],
  onRemoveAttachment:(index:number)=>void,
  onAddFiles:(files:FileList|null)=>void,
  onSend:()=>void,
  onStop:()=>void,
  busy:boolean,
  effort:Effort,
  allowedEfforts:Effort[],
  onEffortChange:(effort:Effort)=>void,
  onLockedEffort:()=>void,
  /** Offre requise pour un niveau non inclus, affichée en étiquette. */
  lockedPlanName:string,
  remaining:number,
  onLimit:()=>void,
  error:string,
  onRetry:()=>void,
};

const MAX_HEIGHT=200;

export function Composer(p:Props){
  const fileRef=useRef<HTMLInputElement>(null);
  const [menu,setMenu]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const ready=(p.value.trim().length>0||p.attachments.length>0)&&!p.busy;

  // Le champ grandit avec le texte, jusqu’à MAX_HEIGHT.
  useLayoutEffect(()=>{
    const el=p.textareaRef.current;
    if(!el)return;
    el.style.height='auto';
    const h=Math.min(el.scrollHeight,MAX_HEIGHT);
    el.style.height=`${h}px`;
    el.style.overflowY=el.scrollHeight>MAX_HEIGHT?'auto':'hidden';
    setExpanded(h>(p.variant==='welcome'?48:52));
  },[p.value,p.variant,p.textareaRef]);

  const submit=()=>{if(p.remaining<=0){p.onLimit();return}if(ready)p.onSend()};

  return <div className="composer-wrap">
    {p.error&&<div role="alert" className="error">{p.error}<button onClick={p.onRetry}>Réessayer</button></div>}
    {p.remaining===1&&<div className="quota-hint" role="status"><span className="green-dot"/>Plus qu’un message aujourd’hui</div>}
    {p.remaining<=0&&<button className="quota-hint quota-out" onClick={p.onLimit}>Limite du jour atteinte · Voir les offres</button>}
    <div className={`composer ${expanded?'expanded':''} ${ready?'is-ready':''}`}>
      {p.attachments.length>0&&<div className="attachments">{p.attachments.map((f,i)=><div className="attachment" key={i}>
        {f.url?<img src={f.url} alt=""/>:<FileText size={22}/>}<span>{f.name}</span>
        <button aria-label={'Retirer '+f.name} onClick={()=>p.onRemoveAttachment(i)}><X size={14}/></button>
      </div>)}</div>}
      <textarea ref={p.textareaRef} aria-label="Message à Alexandrie" placeholder="Pose ta question à Alexandrie" value={p.value} rows={1}
        onChange={e=>p.onChange(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit()}}}/>
      <div className="composer-tools">
        <button className="icon-button" aria-label="Joindre une image ou un PDF" onClick={()=>fileRef.current?.click()}><Plus size={21}/></button>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={e=>{p.onAddFiles(e.target.files);e.target.value=''}}/>
        <div className="model-picker">
          <button className="model-trigger" aria-label={`Niveau d’effort : ${effortLabel(p.effort)}`} aria-expanded={menu} aria-haspopup="menu" disabled={p.busy} onClick={()=>setMenu(!menu)}>
            <span>AIKIDA 1</span><span className="mode-label">{effortLabel(p.effort)}</span><ChevronDown size={15}/>
          </button>
          {menu&&<>
            <button className="model-dismiss" aria-label="Fermer le sélecteur" onClick={()=>setMenu(false)}/>
            <div className="model-popover" role="menu" aria-label="Niveau d’effort">
              <div className="model-menu-heading">Niveau d’effort <span>AIKIDA 1</span></div>
              {EFFORTS.map(e=>{
                const locked=!p.allowedEfforts.includes(e.id);
                return <button role="menuitemradio" aria-checked={p.effort===e.id} key={e.id} className={locked?'locked':''}
                  onClick={()=>{setMenu(false);if(locked)p.onLockedEffort();else p.onEffortChange(e.id)}}>
                  <div><strong>{e.label}</strong><small>{e.description}</small></div>
                  {locked?<span className="plan-chip">{p.lockedPlanName}</span>:p.effort===e.id&&<Check size={16}/>}
                </button>;
              })}
            </div>
          </>}
        </div>
        {p.busy
          ?<button className="send is-stop" aria-label="Arrêter la génération" onClick={p.onStop}><Square size={13} fill="currentColor"/></button>
          :<button className={`send ${ready?'ready':''}`} aria-label="Envoyer" disabled={!ready} onClick={submit}><ArrowUp size={19}/></button>}
      </div>
    </div>
    <div className="composer-note">Alexandrie peut se tromper. Vérifie les informations importantes. <span>Démo</span></div>
  </div>;
}
