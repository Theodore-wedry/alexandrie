import {useEffect, type ReactNode} from 'react';
import {X} from 'lucide-react';

export function Modal({label,onClose,children,className='',closable=true}:{label:string,onClose:()=>void,children:ReactNode,className?:string,closable?:boolean}){
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[onClose]);
  return <div className="modal-overlay" onClick={onClose}>
    <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={label} onClick={e=>e.stopPropagation()}>
      {closable&&<button className="icon-button modal-close" aria-label="Fermer" onClick={onClose}><X size={17}/></button>}
      {children}
    </div>
  </div>;
}

export function ConfirmModal({title,body,confirm,danger,onConfirm,onClose}:{title:string,body:ReactNode,confirm:string,danger?:boolean,onConfirm:()=>void,onClose:()=>void}){
  return <Modal label={title} onClose={onClose}>
    <h2>{title}</h2>
    <p>{body}</p>
    <div className="modal-actions">
      <button className="secondary" onClick={onClose}>Annuler</button>
      <button className={danger?'primary danger':'primary'} onClick={()=>{onConfirm();onClose()}}>{confirm}</button>
    </div>
  </Modal>;
}
