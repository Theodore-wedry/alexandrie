import {useLayoutEffect, useRef, useState, type RefObject} from 'react';
import {ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Plus, Square, X} from 'lucide-react';
import type {Attachment, Effort} from '../storage';
import {EFFORTS, MODELS, effortLabel, modelName, type ModelId} from '../lib/settings';
import {MODEL_NAMES, MODEL_VARIANTS} from '../lib/brand/models';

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
  model:ModelId,
  ultraAllowed:boolean,
  onModelChange:(model:ModelId)=>void,
  onLockedModel:()=>void,
  /** Mode guidé d’OpenMind (valeur `alma`) : undefined masque l’option (réservée au compte admin). */
  alma?:boolean,
  onAlmaChange?:(alma:boolean)=>void,
  remaining:number,
  /** Quota géré par le serveur (école) : compteur visible, pas d’offres payantes. */
  school?:boolean,
  onLimit:()=>void,
  error:string,
  onRetry:()=>void,
};

const MAX_HEIGHT=200;

export function Composer(p:Props){
  const fileRef=useRef<HTMLInputElement>(null);
  const [menu,setMenu]=useState(false);
  const [sub,setSub]=useState(false);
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
    {p.school&&p.remaining>0&&Number.isFinite(p.remaining)&&<div className="quota-hint" role="status"><span className="green-dot"/>{p.remaining===1?'Plus qu’une requête aujourd’hui':`${p.remaining} requêtes restantes aujourd’hui`}</div>}
    {!p.school&&p.remaining===1&&<div className="quota-hint" role="status"><span className="green-dot"/>Plus qu’un message aujourd’hui</div>}
    {p.remaining<=0&&<button className="quota-hint quota-out" onClick={p.onLimit}>'Limite du jour atteinte · Passer au niveau supérieur'</button>}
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
          <button className="model-trigger" aria-label={`Modèle ${modelName(p.model)}, effort ${effortLabel(p.effort)}`} aria-expanded={menu} aria-haspopup="menu" disabled={p.busy} onClick={()=>{setMenu(!menu);setSub(false)}}>
            <span>{modelName(p.model)}</span>{p.alma&&<em className="effort-tag alma-tag">{MODEL_NAMES.guided}</em>}<span className="mode-label">{effortLabel(p.effort)}</span><ChevronDown size={15}/>
          </button>
          {menu&&<>
            <button className="model-dismiss" aria-label="Fermer le sélecteur" onClick={()=>{setMenu(false);setSub(false)}}/>
            <div className="model-popover" role="menu" aria-label="Modèle">
              {MODELS.map(m=>{
                const locked=m.id==='aikida-1-ultra'&&!p.ultraAllowed;
                return <button key={m.id} role="menuitemradio" aria-checked={p.model===m.id} className={`model-option ${locked?'locked':''}`}
                  onClick={()=>{setMenu(false);if(locked)p.onLockedModel();else p.onModelChange(m.id)}}>
                  <div><strong>{m.name}{locked&&<em className="effort-tag plan">MAX</em>}</strong><small>{m.description}</small></div>
                  {p.model===m.id&&!locked&&<Check size={17}/>}
                </button>;
              })}
              <hr/>
              <button className={`model-effort-row ${sub?'open':''}`} aria-haspopup="menu" aria-expanded={sub} onClick={()=>setSub(!sub)}>
                <span>Effort</span><span className="mode-label">{effortLabel(p.effort)}</span><ChevronRight size={16}/>
              </button>
              {p.alma!==undefined&&<><hr/><button role="menuitemcheckbox" aria-checked={p.alma} className="model-option" onClick={()=>{setMenu(false);p.onAlmaChange?.(!p.alma)}}>
                <div><strong>Mode {MODEL_NAMES.guided}<em className="effort-tag plan">Admin</em></strong><small>OpenMind guide pas à pas les débutants en HTML/CSS/PHP.</small></div>
                {p.alma&&<Check size={17}/>}
              </button></>}
              {(!p.ultraAllowed||!p.allowedEfforts.includes('fort'))&&<><hr/><p className="model-note">
                {!p.ultraAllowed&&`${MODEL_VARIANTS.max} est inclus avec l’offre MAX. `}
                {!p.allowedEfforts.includes('fort')&&`L’effort Fort est inclus à partir de l’offre ${p.lockedPlanName}. `}
                <button onClick={()=>{setMenu(false);p.onLockedModel()}}>Voir les offres</button>
              </p></>}
              {sub&&<div className="effort-submenu" role="menu" aria-label="Niveau d’effort">
                <button className="effort-back" onClick={()=>setSub(false)}><ChevronLeft size={15}/>Effort</button>
                <p>Un effort plus élevé donne des réponses plus approfondies, mais prend plus de temps et consomme tes limites plus vite.</p>
                {EFFORTS.map(e=>{
                  const locked=!p.allowedEfforts.includes(e.id);
                  return <button role="menuitemradio" aria-checked={p.effort===e.id} key={e.id} className={locked?'locked':''} title={e.description}
                    onClick={()=>{setMenu(false);setSub(false);if(locked)p.onLockedEffort();else p.onEffortChange(e.id)}}>
                    <span>{e.label}</span>
                    {e.id==='moyen'&&<em className="effort-tag">Recommandé</em>}
                    {locked&&<em className="effort-tag plan">{p.lockedPlanName}</em>}
                    {p.effort===e.id&&!locked&&<Check size={17}/>}
                  </button>;
                })}
              </div>}
            </div>
          </>}
        </div>
        {p.busy
          ?<button className="send is-stop" aria-label="Arrêter la génération" onClick={p.onStop}><Square size={13} fill="currentColor"/></button>
          :<button className={`send ${ready?'ready':''}`} aria-label="Envoyer" disabled={!ready} onClick={submit}><ArrowUp size={19}/></button>}
      </div>
    </div>
    <div className="composer-note">Alexandrie peut se tromper. Vérifie les informations importantes.</div>
  </div>;
}
