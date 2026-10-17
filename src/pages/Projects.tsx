import {useState} from 'react';
import {ArrowLeft, ArrowUpRight, MessageSquare, Plus, Trash2} from 'lucide-react';
import type {Conversation} from '../storage';
import {createProject, deleteProject, updateProject, useProjects, type Project} from '../lib/projects';
import {lastActivity} from '../lib/conversations';
import {requiredPlan, usePlan} from '../lib/plans';
import {ConfirmModal, Modal} from '../components/Modal';
import {ProjectsIcon} from '../components/BrandIcons';

const when=(t:number)=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});

function NewProjectModal({onClose,onCreate}:{onClose:()=>void,onCreate:(p:Project)=>void}){
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  return <Modal label="Nouveau projet" onClose={onClose} className="project-modal">
    <h2>Nouveau projet</h2>
    <form className="project-form" onSubmit={e=>{e.preventDefault();if(name.trim())onCreate(createProject(name,description))}}>
      <label><span>Nom du projet</span><input autoFocus maxLength={60} value={name} placeholder="Ex. Lancement de ma marque" onChange={e=>setName(e.target.value)}/></label>
      <label><span>Description <em>(facultatif)</em></span><textarea rows={3} maxLength={300} value={description} placeholder="De quoi parle ce projet ?" onChange={e=>setDescription(e.target.value)}/></label>
      <div className="modal-actions">
        <button type="button" className="secondary" onClick={onClose}>Annuler</button>
        <button className="primary" disabled={!name.trim()}>Créer le projet</button>
      </div>
    </form>
  </Modal>;
}

/** Liste des projets, ou détail d’un projet : instructions et conversations. */
export function ProjectsPage({projectId,convs,nav,onNewChat,onOpen,notify}:{
  projectId:string|null,convs:Conversation[],nav:(path:string)=>void,
  onNewChat:(projectId:string)=>void,onOpen:(id:string)=>void,notify:(m:string)=>void,
}){
  const projects=useProjects();
  const plan=usePlan();
  const required=requiredPlan(e=>e.projects);
  const [creating,setCreating]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const project=projects.find(p=>p.id===projectId);
  const count=(id:string)=>convs.filter(c=>c.projectId===id).length;
  const startCreate=()=>plan.entitlements.projects?setCreating(true):setBlocked(true);

  if(project){
    const items=convs.filter(c=>c.projectId===project.id).sort((a,b)=>lastActivity(b)-lastActivity(a));
    return <section className="projects-page">
      <div className="projects-inner">
        <button className="subscription-back" onClick={()=>nav('/projets')}><ArrowLeft size={16}/>Tous les projets</button>
        <header className="project-head">
          <span className="project-icon large"><ProjectsIcon size={24}/></span>
          <div><h1>{project.name}</h1>{project.description&&<p>{project.description}</p>}</div>
          <button className="icon-button" aria-label="Supprimer le projet" title="Supprimer le projet" onClick={()=>setConfirm(true)}><Trash2 size={17}/></button>
        </header>
        <button className="project-new-chat" onClick={()=>onNewChat(project.id)}><Plus size={18}/>Nouvelle conversation dans ce projet</button>
        <div className="project-columns">
          <section className="project-card">
            <h2>Conversations</h2>
            {items.length===0
              ?<p className="project-empty">Aucune conversation pour l’instant. Commence-en une : elle sera rangée ici.</p>
              :<ul className="project-convs">{items.map(c=><li key={c.id}><button onClick={()=>onOpen(c.id)}><MessageSquare size={15}/><span>{c.title||'Nouvelle conversation'}</span><time>{when(lastActivity(c))}</time></button></li>)}</ul>}
          </section>
          <section className="project-card">
            <h2>Instructions du projet</h2>
            <p className="project-hint">Alexandrie les suit dans chaque conversation de ce projet.</p>
            <textarea rows={7} maxLength={2000} value={project.instructions} placeholder="Ex. Réponds comme un consultant en stratégie. Le projet concerne une marque de cosmétiques bio lancée en 2027."
              onChange={e=>updateProject(project.id,{instructions:e.target.value})}/>
            <small>{project.instructions.length} / 2000 · enregistré automatiquement</small>
          </section>
        </div>
      </div>
      {confirm&&<ConfirmModal danger title="Supprimer ce projet ?" body="Ses conversations sont conservées dans ton historique, mais ne seront plus rangées dans ce projet." confirm="Supprimer"
        onConfirm={()=>{deleteProject(project.id);notify('Projet supprimé');nav('/projets')}} onClose={()=>setConfirm(false)}/>}
    </section>;
  }

  return <section className="projects-page">
    <div className="projects-inner">
      <header className="projects-hero">
        <div>
          <span className="section-kicker">Projets</span>
          <h1>Organise ton travail par projet.</h1>
          <p>Regroupe tes conversations, donne des instructions communes et retrouve tout au même endroit.</p>
        </div>
        <button className="primary" onClick={startCreate}><Plus size={16}/>Nouveau projet</button>
      </header>
      {projects.length===0
        ?<div className="projects-empty">
          <span className="project-icon large"><ProjectsIcon size={26}/></span>
          <h2>Aucun projet pour l’instant</h2>
          <p>Un projet par client, par sujet ou par idée : Alexandrie garde le contexte de chacun.</p>
          <button className="secondary" onClick={startCreate}><Plus size={16}/>Créer mon premier projet</button>
        </div>
        :<div className="projects-grid">
          {projects.map(p=><button key={p.id} className="project-tile" onClick={()=>nav(`/projets/${p.id}`)}>
            <span className="project-icon"><ProjectsIcon size={19}/></span>
            <strong>{p.name}</strong>
            <span>{p.description||'Aucune description'}</span>
            <small>{count(p.id)} conversation{count(p.id)>1?'s':''} · modifié le {when(p.updated)}</small>
          </button>)}
        </div>}
      {!plan.entitlements.projects&&<div className="module-unlock">
        <div><span className="section-kicker">Offre {required.name}</span><h2>Les projets sont inclus à partir de l’offre {required.name}.</h2><p>{required.price} € par mois, sans engagement.</p></div>
        <button className="primary" onClick={()=>nav(`/abonnement#${required.id}`)}>Prendre l’abonnement<ArrowUpRight size={16}/></button>
      </div>}
    </div>
    {creating&&<NewProjectModal onClose={()=>setCreating(false)} onCreate={p=>{setCreating(false);notify('Projet créé');nav(`/projets/${p.id}`)}}/>}
    {blocked&&<Modal label="Abonnement requis" onClose={()=>setBlocked(false)}>
      <div className="modal-icon"><ProjectsIcon size={22}/></div>
      <h2>Il faut prendre l’abonnement</h2>
      <p>Les projets sont inclus à partir de l’offre <strong>{required.name}</strong> ({required.price} € par mois).</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>setBlocked(false)}>Plus tard</button>
        <button className="primary" onClick={()=>{setBlocked(false);nav(`/abonnement#${required.id}`)}}>Prendre l’abonnement</button>
      </div>
    </Modal>}
  </section>;
}
