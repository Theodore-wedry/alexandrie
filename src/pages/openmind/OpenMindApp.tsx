import {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronDown, ChevronRight, Code2, Menu, MessageSquare, MoreHorizontal, Pencil, Plus, ScanSearch, Trash2, X} from 'lucide-react';
import {useStore} from '../../lib/store';
import {FREE_ACCESS, fetchOpenMindAccess, type OpenMindAccess, type OpenMindMode} from '../../lib/openmind';
import {createProject, deleteProject, deleteReview, deleteThread, migrateLegacy, renameProject, updateThread, useWorkspace, workspaceError, type OmProject} from '../../lib/openmind-workspace';
import {ConfirmModal, Modal} from '../../components/Modal';
import {Logo} from '../../components/Logo';
import {ThreadView} from '../OpenMind';
import {ReviewForm, ReviewResult, reviewDate} from './ReviewView';
import '../openmind.css';
import './openmind-app.css';
import {MODEL_NAMES, OPENMIND_MODES} from '../../lib/brand/models';

/** Adresse dans l’espace OpenMind : /openmind/<projet>[/c/<conversation> | /revue[/<revue>]]. */
function parse(route:string){
  const [,,projectId=null,kind=null,id=null]=route.split('/');
  return {projectId,view:kind==='revue'?'review' as const:'thread' as const,id:kind==='c'||kind==='revue'?id:null};
}

type Confirm={title:string,body:string,run:()=>void};

/** OpenMind sur sa propre interface : projets à gauche, espace de travail à droite, même identité qu’Alexandrie. */
/** Dernier mode choisi, par projet, gardé dans le navigateur (simple confort : l’accès est vérifié par le serveur). */
const MODE_KEY='alexandrie.openmind.modes';
function savedMode(projectId:string|null):OpenMindMode{
  try{return projectId&&(JSON.parse(localStorage.getItem(MODE_KEY)??'{}') as Record<string,OpenMindMode>)[projectId]==='normal'?'normal':'alma'}catch{return 'alma'}
}
function saveMode(projectId:string,mode:OpenMindMode){
  try{const all=JSON.parse(localStorage.getItem(MODE_KEY)??'{}') as Record<string,OpenMindMode>;localStorage.setItem(MODE_KEY,JSON.stringify({...all,[projectId]:mode}))}catch{/* stockage indisponible : on garde le mode guidé */}
}

export function OpenMindApp({route,nav}:{route:string,nav:(path:string)=>void}){
  const ws=useWorkspace();
  const syncError=useStore(workspaceError);
  const [access,setAccess]=useState<OpenMindAccess>(FREE_ACCESS);
  const [defaultMode,setDefaultMode]=useState<OpenMindMode>('alma');
  const [upsell,setUpsell]=useState(false);
  const [open,setOpen]=useState<Set<string>>(new Set());
  const [renaming,setRenaming]=useState<string|null>(null);
  const [menu,setMenu]=useState<string|null>(null);
  const [confirm,setConfirm]=useState<Confirm|null>(null);
  const [mobile,setMobile]=useState(false);
  const [again,setAgain]=useState<{code:string,title:string,language:string}|null>(null);
  const created=useRef(false);
  const {projectId,view,id}=parse(route);
  const project=ws.projects.find(p=>p.id===projectId)??null;
  const thread=view==='thread'&&id?ws.threads.find(t=>t.id===id&&t.projectId===projectId)??null:null;
  const review=view==='review'&&id?ws.reviews.find(r=>r.id===id&&r.projectId===projectId)??null:null;
  const mode=thread?.mode??defaultMode;

  /** Remplace l’adresse sans ajouter d’étape à l’historique (redirections). */
  const replace=useCallback((path:string)=>{history.replaceState({},'',path);dispatchEvent(new PopStateEvent('popstate'))},[]);
  const go=(path:string)=>{setMobile(false);setMenu(null);nav(path)};
  const refreshAccess=useCallback(()=>{fetchOpenMindAccess().then(setAccess)},[]);

  useEffect(()=>{migrateLegacy();refreshAccess()},[refreshAccess]);
  // /openmind seul, projet supprimé ou élément introuvable : on retombe sur un projet existant (créé s’il n’y en a aucun).
  useEffect(()=>{
    if(project){
      if(id&&!thread&&!review)replace(`/openmind/${project.id}${view==='review'?'/revue':''}`);
      return;
    }
    // Un seul projet créé d’office, même si l’effet s’exécute deux fois (mode strict de React).
    if(!ws.projects.length&&created.current)return;
    created.current=true;
    const target=ws.projects[0]??createProject('Mon premier projet');
    replace(`/openmind/${target.id}`);
  },[project,id,thread,review,view,ws.projects,replace]);
  useEffect(()=>{if(projectId)setOpen(s=>s.has(projectId)?s:new Set(s).add(projectId))},[projectId]);
  // Nouveau projet ou nouvelle conversation : dernier mode choisi dans ce projet, Alex 2 par défaut.
  useEffect(()=>{setDefaultMode(savedMode(projectId))},[projectId]);
  useEffect(()=>{if(!menu)return;const close=()=>setMenu(null);addEventListener('click',close);return ()=>removeEventListener('click',close)},[menu]);

  const switchMode=(m:OpenMindMode)=>{
    // Mode Normal sans offre payante : il reste visible, mais propose l’offre BASIC au lieu de s’ouvrir.
    if(m==='normal'&&!access.unlocked){setUpsell(true);return}
    setDefaultMode(m);
    if(project)saveMode(project.id,m);
    if(!project||m===mode)return;
    // Conversation commencée : le nouveau mode ouvre une nouvelle conversation dans le même projet.
    if(thread&&thread.messages.length)go(`/openmind/${project.id}`);
    else if(thread)updateThread(thread.id,t=>({...t,mode:m}));
  };
  const newProject=()=>{const p=createProject(`Projet ${ws.projects.length+1}`);setRenaming(p.id);go(`/openmind/${p.id}`)};
  const askDelete=(p:OmProject)=>{
    const n=ws.threads.filter(t=>t.projectId===p.id).length+ws.reviews.filter(r=>r.projectId===p.id).length;
    setConfirm({title:'Supprimer ce projet ?',body:`« ${p.name} »${n?` et ses ${n} conversation${n>1?'s':''} et revue${n>1?'s':''}`:''} seront définitivement supprimés.`,run:()=>{deleteProject(p.id);if(p.id===projectId)replace('/openmind')}});
  };
  const history_=review?ws.reviews.filter(r=>r.projectId===review.projectId&&r.title===review.title).sort((a,b)=>a.created-b.created):[];
  const title=view==='review'?(review?review.title||'Revue de code':'Nouvelle revue de code'):thread?.title||'Nouvelle conversation';

  return <div className="oma-app">
    <div className={`oma-shade ${mobile?'visible':''}`} onClick={()=>setMobile(false)}/>
    <aside className={`oma-side ${mobile?'open':''}`} aria-label="Projets OpenMind">
      <div className="oma-brand">
        <button className="oma-brand-link" onClick={()=>go('/chat')} aria-label="Alexandrie, retour au chat"><Logo/></button>
        <span className="oma-brand-tag"><Code2 size={12}/>OpenMind</span>
        <button className="icon-button oma-close" aria-label="Fermer le menu" onClick={()=>setMobile(false)}><X size={18}/></button>
      </div>
      <button className="oma-back" onClick={()=>go('/chat')}><ArrowLeft size={15}/>Retour au chat Alexandrie</button>
      <button className="new-chat oma-new-project" onClick={newProject}><Plus size={16}/>Nouveau projet</button>
      <div className="oma-caption">PROJETS</div>
      <nav className="oma-projects">
        {ws.projects.map(p=>{
          const expanded=open.has(p.id);
          const threads=ws.threads.filter(t=>t.projectId===p.id);
          const reviews=ws.reviews.filter(r=>r.projectId===p.id);
          return <div key={p.id} className={`oma-project ${p.id===projectId?'is-active':''}`}>
            <div className="oma-project-row">
              <button className="oma-toggle" aria-expanded={expanded} aria-label={expanded?`Replier ${p.name}`:`Déplier ${p.name}`} onClick={()=>setOpen(s=>{const n=new Set(s);if(n.has(p.id))n.delete(p.id);else n.add(p.id);return n})}>
                {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}
              </button>
              {renaming===p.id
                ?<form className="oma-rename" onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget).get('name');renameProject(p.id,String(v??''));setRenaming(null)}}>
                  <input name="name" defaultValue={p.name} autoFocus onFocus={e=>e.currentTarget.select()} maxLength={80} aria-label="Nom du projet" onBlur={e=>{renameProject(p.id,e.currentTarget.value);setRenaming(null)}} onKeyDown={e=>{if(e.key==='Escape')setRenaming(null)}}/>
                </form>
                :<button className="oma-project-name" onClick={()=>go(`/openmind/${p.id}`)} onDoubleClick={()=>setRenaming(p.id)}>{p.name}</button>}
              <button className="oma-more" aria-label={`Actions du projet ${p.name}`} aria-haspopup="menu" onClick={e=>{e.stopPropagation();setMenu(menu===p.id?null:p.id)}}><MoreHorizontal size={15}/></button>
              {menu===p.id&&<div className="oma-menu" role="menu" onClick={e=>e.stopPropagation()}>
                <button role="menuitem" onClick={()=>{setMenu(null);setRenaming(p.id)}}><Pencil size={14}/>Renommer</button>
                <button role="menuitem" className="danger" onClick={()=>{setMenu(null);askDelete(p)}}><Trash2 size={14}/>Supprimer</button>
              </div>}
            </div>
            {expanded&&<div className="oma-project-body">
              <div className="oma-actions">
                <button onClick={()=>go(`/openmind/${p.id}`)}><Plus size={13}/>Conversation</button>
                <button onClick={()=>{setAgain(null);go(`/openmind/${p.id}/revue`)}}><ScanSearch size={13}/>Revue de code</button>
              </div>
              <div className="oma-group">Conversations</div>
              {!threads.length&&<p className="oma-none">Aucune conversation.</p>}
              {threads.map(t=><div key={t.id} className={`oma-item ${t.id===id?'is-active':''}`}>
                <button onClick={()=>go(`/openmind/${p.id}/c/${t.id}`)}><MessageSquare size={13}/><span>{t.title||'Nouvelle conversation'}</span>{t.mode==='alma'&&<em>{MODEL_NAMES.guided}</em>}</button>
                <button className="oma-del" aria-label={`Supprimer ${t.title||'la conversation'}`} onClick={()=>setConfirm({title:'Supprimer cette conversation ?',body:`« ${t.title||'Nouvelle conversation'} » sera définitivement supprimée.`,run:()=>deleteThread(t.id)})}><Trash2 size={13}/></button>
              </div>)}
              <div className="oma-group">Revues de code</div>
              {!reviews.length&&<p className="oma-none">Aucune revue.</p>}
              {reviews.map(r=><div key={r.id} className={`oma-item ${r.id===id?'is-active':''}`}>
                <button onClick={()=>go(`/openmind/${p.id}/revue/${r.id}`)}><ScanSearch size={13}/><span>{r.title||'Revue de code'}<small>{reviewDate(r.created)}</small></span></button>
                <button className="oma-del" aria-label={`Supprimer la revue ${r.title}`} onClick={()=>setConfirm({title:'Supprimer cette revue ?',body:`La revue du ${reviewDate(r.created)} sera définitivement supprimée.`,run:()=>deleteReview(r.id)})}><Trash2 size={13}/></button>
              </div>)}
            </div>}
          </div>;
        })}
      </nav>
    </aside>

    <main className="oma-main">
      <header className="oma-header">
        <button className="icon-button oma-menu-button" aria-label="Ouvrir les projets" onClick={()=>setMobile(true)}><Menu size={20}/></button>
        <div className="oma-crumbs"><span>{project?.name}</span><strong>{title}</strong></div>
        {view==='thread'&&<div className="omw-modes" role="radiogroup" aria-label="Mode">
          {(['alma','normal'] as const).map(m=><button key={m} role="radio" aria-checked={mode===m} className={mode===m?'active':''} onClick={()=>switchMode(m)}>
            {OPENMIND_MODES[m]}{m==='alma'?<em className="free">Gratuit</em>:!access.unlocked?<em>BASIC</em>:null}
          </button>)}
        </div>}
      </header>
      {syncError&&<div className="offline">{syncError}</div>}
      {project&&(view==='review'
        ?review?<ReviewResult review={review} history={history_} onOpen={rid=>go(`/openmind/${project.id}/revue/${rid}`)}
            onReviewAgain={()=>{setAgain({code:review.corrected,title:review.title,language:review.language});go(`/openmind/${project.id}/revue`)}}/>
          :<ReviewForm key={`${project.id}:${again?.title??''}`} projectId={project.id} access={access} onRefreshAccess={refreshAccess} initial={again??undefined}
            onCreated={rid=>{setAgain(null);go(`/openmind/${project.id}/revue/${rid}`)}} nav={go}/>
        :<ThreadView projectId={project.id} thread={thread} mode={mode} access={access}
          onRefreshAccess={refreshAccess} onSwitchMode={switchMode} nav={go}
          onCreated={tid=>replace(`/openmind/${project.id}/c/${tid}`)}/>)}
    </main>

    {upsell&&<Modal label="Mode Normal" onClose={()=>setUpsell(false)}>
      <h2>{OPENMIND_MODES.normal}</h2>
      <p>En mode Normal, OpenMind écrit tout le projet pour toi. Il est inclus dès l’offre BASIC ({access.priceLabel} par mois). {MODEL_NAMES.guided} reste gratuit, avec {access.alma?.limit??4} requêtes par jour.</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>setUpsell(false)}>Rester en {MODEL_NAMES.guided}</button>
        <button className="primary" onClick={()=>{setUpsell(false);nav('/abonnement#rat')}}>Voir l’offre BASIC</button>
      </div>
    </Modal>}
    {confirm&&<ConfirmModal danger title={confirm.title} body={confirm.body} confirm="Supprimer" onConfirm={confirm.run} onClose={()=>setConfirm(null)}/>}
  </div>;
}
