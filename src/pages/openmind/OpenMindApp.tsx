import {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowLeft, Check, ChevronDown, ChevronRight, Folder, FolderOpen, FolderPlus, Laptop, Menu, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Plus, ScanSearch, Settings, SquarePen, Trash2, X} from 'lucide-react';
import {useStore} from '../../lib/store';
import {useAccount} from '../../lib/account';
import {useSettings} from '../../lib/settings';
import {FREE_ACCESS, fetchOpenMindAccess, type OpenMindAccess, type OpenMindMode} from '../../lib/openmind';
import {createProject, deleteProject, deleteReview, deleteThread, migrateLegacy, renameProject, updateThread, useWorkspace, workspaceError, type OmProject} from '../../lib/openmind-workspace';
import {ConfirmModal, Modal} from '../../components/Modal';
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

/** Âge court façon Cursor / ChatGPT (« 2m », « 20h », « 3j ») pour la barre latérale. */
function shortAge(ms:number){
  const diff=Math.max(0,Date.now()-ms);
  const m=Math.floor(diff/60_000);
  if(m<1)return '1m';
  if(m<60)return `${m}m`;
  const h=Math.floor(m/60);
  if(h<24)return `${h}h`;
  const d=Math.floor(h/24);
  if(d<30)return `${d}j`;
  return `${Math.floor(d/30)}mo`;
}

function initialsOf(name:string){
  const parts=name.trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return 'AL';
  return (parts.length>1?parts[0][0]+parts[parts.length-1][0]:parts[0].slice(0,2)).toUpperCase();
}

type Confirm={title:string,body:string,run:()=>void};

/** Dernier mode choisi, par projet, gardé dans le navigateur (simple confort : l’accès est vérifié par le serveur). */
const MODE_KEY='alexandrie.openmind.modes';
function savedMode(projectId:string|null):OpenMindMode{
  try{return projectId&&(JSON.parse(localStorage.getItem(MODE_KEY)??'{}') as Record<string,OpenMindMode>)[projectId]==='normal'?'normal':'alma'}catch{return 'alma'}
}
function saveMode(projectId:string,mode:OpenMindMode){
  try{const all=JSON.parse(localStorage.getItem(MODE_KEY)??'{}') as Record<string,OpenMindMode>;localStorage.setItem(MODE_KEY,JSON.stringify({...all,[projectId]:mode}))}catch{/* stockage indisponible : on garde le mode guidé */}
}

/** OpenMind : interface sombre épurée façon Cursor / ChatGPT, barre latérale compacte à gauche et chat centré. */
export function OpenMindApp({route,nav}:{route:string,nav:(path:string)=>void}){
  const ws=useWorkspace();
  const syncError=useStore(workspaceError);
  const account=useAccount();
  const settings=useSettings();
  const [access,setAccess]=useState<OpenMindAccess>(FREE_ACCESS);
  const [defaultMode,setDefaultMode]=useState<OpenMindMode>('alma');
  const [upsell,setUpsell]=useState(false);
  const [open,setOpen]=useState<Set<string>>(new Set());
  const [renaming,setRenaming]=useState<string|null>(null);
  const [menu,setMenu]=useState<string|null>(null);
  const [confirm,setConfirm]=useState<Confirm|null>(null);
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  const [again,setAgain]=useState<{code:string,title:string,language:string}|null>(null);
  const created=useRef(false);
  const {projectId,view,id}=parse(route);
  const project=ws.projects.find(p=>p.id===projectId)??null;
  const thread=view==='thread'&&id?ws.threads.find(t=>t.id===id&&t.projectId===projectId)??null:null;
  const review=view==='review'&&id?ws.reviews.find(r=>r.id===id&&r.projectId===projectId)??null:null;
  const mode=thread?.mode??defaultMode;
  const userName=account.user?.name||settings.firstName||account.user?.email?.split('@')[0]||'Utilisateur';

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
    if(!ws.projects.length&&created.current)return;
    created.current=true;
    const target=ws.projects[0]??createProject('Mon premier projet');
    replace(`/openmind/${target.id}`);
  },[project,id,thread,review,view,ws.projects,replace]);
  useEffect(()=>{if(projectId)setOpen(s=>s.has(projectId)?s:new Set(s).add(projectId))},[projectId]);
  useEffect(()=>{setDefaultMode(savedMode(projectId))},[projectId]);
  useEffect(()=>{if(!menu)return;const close=()=>setMenu(null);addEventListener('click',close);return ()=>removeEventListener('click',close)},[menu]);

  const switchMode=(m:OpenMindMode)=>{
    if(m==='normal'&&!access.unlocked){setUpsell(true);return}
    setDefaultMode(m);
    if(project)saveMode(project.id,m);
    if(!project||m===mode)return;
    if(thread&&thread.messages.length)go(`/openmind/${project.id}`);
    else if(thread)updateThread(thread.id,t=>({...t,mode:m}));
  };
  const newProject=()=>{const p=createProject(`Projet ${ws.projects.length+1}`);setRenaming(p.id);go(`/openmind/${p.id}`)};
  const askDelete=(p:OmProject)=>{
    const n=ws.threads.filter(t=>t.projectId===p.id).length+ws.reviews.filter(r=>r.projectId===p.id).length;
    setConfirm({title:'Supprimer ce projet ?',body:`« ${p.name} »${n?` et ses ${n} conversation${n>1?'s':''} et revue${n>1?'s':''}`:''} seront définitivement supprimés.`,run:()=>{deleteProject(p.id);if(p.id===projectId)replace('/openmind')}});
  };
  const history_=review?ws.reviews.filter(r=>r.projectId===review.projectId&&r.title===review.title).sort((a,b)=>a.created-b.created):[];
  const title=view==='review'?(review?review.title||'Revue de code':'Nouvelle revue de code'):thread?.title||'';

  return <div className="oma-app">
    <div className={`oma-shade ${mobile?'visible':''}`} onClick={()=>setMobile(false)}/>
    <aside className={`oma-side ${collapsed?'collapsed':''} ${mobile?'open':''}`} aria-label="Projets OpenMind">
      <div className="oma-top-bar">
        <button className="oma-icon-btn oma-collapse" aria-label="Replier la navigation" title="Replier la navigation" onClick={()=>setCollapsed(true)}><PanelLeftClose size={15}/></button>
        <button className="oma-brand-mini" onClick={()=>go('/chat')} title="Retour au chat Alexandrie">Alexandrie<span>.</span></button>
        <button className="oma-icon-btn oma-close" aria-label="Fermer le menu" onClick={()=>setMobile(false)}><X size={16}/></button>
      </div>

      <div className="oma-top-actions">
        {project&&<button className={`oma-nav-btn ${view==='thread'&&!id?'is-active':''}`} onClick={()=>go(`/openmind/${project.id}`)}>
          <SquarePen size={15}/><span>Nouvelle conversation</span>
        </button>}
        {project&&<button className={`oma-nav-btn ${view==='review'&&!id?'is-active':''}`} onClick={()=>{setAgain(null);go(`/openmind/${project.id}/revue`)}}>
          <ScanSearch size={15}/><span>Revue de code</span>
        </button>}
        <button className="oma-nav-btn" onClick={()=>go('/chat')}>
          <ArrowLeft size={15}/><span>Retour au chat</span>
        </button>
      </div>

      <div className="oma-section-head">
        <span>Projets</span>
        <button className="oma-icon-btn" aria-label="Nouveau projet" title="Nouveau projet" onClick={newProject}><FolderPlus size={14}/></button>
      </div>

      <nav className="oma-projects">
        {ws.projects.map(p=>{
          const expanded=open.has(p.id);
          const threads=ws.threads.filter(t=>t.projectId===p.id);
          const reviews=ws.reviews.filter(r=>r.projectId===p.id);
          return <div key={p.id} className={`oma-project ${p.id===projectId?'is-active':''}`}>
            <div className="oma-project-row">
              {renaming===p.id
                ?<form className="oma-rename" onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget).get('name');renameProject(p.id,String(v??''));setRenaming(null)}}>
                  <input name="name" defaultValue={p.name} autoFocus onFocus={e=>e.currentTarget.select()} maxLength={80} aria-label="Nom du projet" onBlur={e=>{renameProject(p.id,e.currentTarget.value);setRenaming(null)}} onKeyDown={e=>{if(e.key==='Escape')setRenaming(null)}}/>
                </form>
                :<button className="oma-project-name" aria-expanded={expanded} onClick={()=>{
                  setOpen(s=>{const n=new Set(s);if(p.id===projectId&&n.has(p.id))n.delete(p.id);else n.add(p.id);return n});
                  if(p.id!==projectId)go(`/openmind/${p.id}`);
                }} onDoubleClick={()=>setRenaming(p.id)}>
                  {expanded?<FolderOpen size={14}/>:<Folder size={14}/>}
                  <span>{p.name}</span>
                  {expanded?<ChevronDown size={12} className="oma-chev"/>:<ChevronRight size={12} className="oma-chev"/>}
                </button>}
              <button className="oma-more" aria-label={`Actions du projet ${p.name}`} aria-haspopup="menu" onClick={e=>{e.stopPropagation();setMenu(menu===p.id?null:p.id)}}><MoreHorizontal size={14}/></button>
              {menu===p.id&&<div className="oma-menu" role="menu" onClick={e=>e.stopPropagation()}>
                <button role="menuitem" onClick={()=>{setMenu(null);go(`/openmind/${p.id}`)}}><Plus size={13}/>Nouvelle conversation</button>
                <button role="menuitem" onClick={()=>{setMenu(null);setAgain(null);go(`/openmind/${p.id}/revue`)}}><ScanSearch size={13}/>Revue de code</button>
                <button role="menuitem" onClick={()=>{setMenu(null);setRenaming(p.id)}}><Pencil size={13}/>Renommer</button>
                <button role="menuitem" className="danger" onClick={()=>{setMenu(null);askDelete(p)}}><Trash2 size={13}/>Supprimer</button>
              </div>}
            </div>
            {expanded&&<div className="oma-project-body">
              {!threads.length&&!reviews.length&&<p className="oma-none">Aucune conversation</p>}
              {threads.map(t=><div key={t.id} className={`oma-item ${t.id===id?'is-active':''}`}>
                <button onClick={()=>go(`/openmind/${p.id}/c/${t.id}`)}>
                  <i className="oma-dot" aria-hidden="true"/>
                  <span>{t.title||'Nouvelle conversation'}</span>
                  <time>{shortAge(t.updated||t.created)}</time>
                </button>
                <button className="oma-del" aria-label={`Supprimer ${t.title||'la conversation'}`} onClick={()=>setConfirm({title:'Supprimer cette conversation ?',body:`« ${t.title||'Nouvelle conversation'} » sera définitivement supprimée.`,run:()=>deleteThread(t.id)})}><Trash2 size={12}/></button>
              </div>)}
              {reviews.map(r=><div key={r.id} className={`oma-item ${r.id===id?'is-active':''}`}>
                <button onClick={()=>go(`/openmind/${p.id}/revue/${r.id}`)}>
                  <i className="oma-dot is-review" aria-hidden="true"/>
                  <span>{r.title||'Revue de code'}</span>
                  <time>{shortAge(r.created)}</time>
                </button>
                <button className="oma-del" aria-label={`Supprimer la revue ${r.title}`} onClick={()=>setConfirm({title:'Supprimer cette revue ?',body:`La revue du ${reviewDate(r.created)} sera définitivement supprimée.`,run:()=>deleteReview(r.id)})}><Trash2 size={12}/></button>
              </div>)}
            </div>}
          </div>;
        })}
      </nav>

      <div className="oma-side-foot">
        <span className="oma-avatar">{initialsOf(userName)}</span>
        <span className="oma-user-name">{userName}</span>
        <button className="oma-icon-btn" aria-label="Paramètres" title="Paramètres" onClick={()=>go('/parametres')}><Settings size={14}/></button>
      </div>
    </aside>

    <main className="oma-main">
      <header className="oma-header">
        <div className="oma-header-left">
          {collapsed&&<button className="oma-icon-btn oma-expand" aria-label="Ouvrir la navigation" onClick={()=>setCollapsed(false)}><PanelLeftOpen size={16}/></button>}
          {collapsed&&project&&<button className="oma-icon-btn oma-expand" aria-label="Nouvelle conversation" title="Nouvelle conversation" onClick={()=>go(`/openmind/${project.id}`)}><SquarePen size={15}/></button>}
          <button className="oma-icon-btn oma-menu-button" aria-label="Ouvrir les projets" onClick={()=>setMobile(true)}><Menu size={18}/></button>
          {title&&<div className="oma-crumbs"><span>{project?.name}</span><strong>{title}</strong></div>}
        </div>
      </header>
      {syncError&&<div className="offline">{syncError}</div>}
      {project&&(view==='review'
        ?review?<ReviewResult review={review} history={history_} onOpen={rid=>go(`/openmind/${project.id}/revue/${rid}`)}
            onReviewAgain={()=>{setAgain({code:review.corrected,title:review.title,language:review.language});go(`/openmind/${project.id}/revue`)}}/>
          :<ReviewForm key={`${project.id}:${again?.title??''}`} projectId={project.id} access={access} onRefreshAccess={refreshAccess} initial={again??undefined}
            onCreated={rid=>{setAgain(null);go(`/openmind/${project.id}/revue/${rid}`)}} nav={go}/>
        :<ThreadView project={project} projects={ws.projects} thread={thread} mode={mode} access={access}
          onRefreshAccess={refreshAccess} onSwitchMode={switchMode} onNewProject={newProject} nav={go}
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
export {Check, Laptop};
