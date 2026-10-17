import {useRef, useState} from 'react';
import {ArrowUpRight, ChevronDown, LogOut, MoreHorizontal, PanelLeftClose, Pencil, Pin, PinOff, Plus, Search, Settings, Sparkles, Trash2, BarChart3, Shield} from 'lucide-react';
import type {Conversation} from '../storage';
import {groupConversations, updateConversation} from '../lib/conversations';
import {InfinityMark} from './InfinityLoader';
import {MemoryIcon, PluginsIcon, ProjectsIcon, SkillsIcon} from './BrandIcons';
import type {Plan} from '../lib/plans';

type Props={
  convs:Conversation[],
  activeId:string|null,
  /** Conversation dont la réponse est en cours d’écriture (même si elle n’est pas ouverte). */
  streamingId?:string|null,
  collapsed:boolean,
  mobileOpen:boolean,
  name:string,
  avatar:string|null,
  plan:Plan,
  theme:'light'|'dark',
  shortcut:string,
  onCollapse:()=>void,
  onNewChat:()=>void,
  onSearch:()=>void,
  onOpen:(id:string)=>void,
  onDelete:(id:string)=>void,
  onNavigate:(path:string)=>void,
  onLogout:()=>void,
  /** Compte administrateur : ajoute l’accès à l’espace Analyse. */
  isAdmin?:boolean,
  route:string,
};

export function Avatar({name,avatar,size=34}:{name:string,avatar:string|null,size?:number}){
  return <span className="avatar" style={{width:size,height:size}}>{avatar?<img src={avatar} alt=""/>:(name||'V').slice(0,1).toUpperCase()}</span>;
}

export function PlanBadge({plan}:{plan:Plan}){
  if(!plan.badge)return null;
  return <span className={`plan-badge-mini badge-${plan.id}`}>{plan.badge}</span>;
}

export function Sidebar(p:Props){
  const [profile,setProfile]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const [draft,setDraft]=useState('');
  // Sur écran tactile, les actions s’ouvrent via le bouton « ⋯ ».
  const [menuFor,setMenuFor]=useState<string|null>(null);
  const groups=groupConversations(p.convs);
  // Titres connus au chargement : seuls les titres nouvellement générés ou renommés s’animent.
  const initialTitles=useRef(new Map(p.convs.map(c=>[c.id,c.title])));

  const commitRename=()=>{
    if(editing&&draft.trim())updateConversation(editing,c=>({...c,title:draft.trim(),titlePending:false}));
    setEditing(null);
  };
  const go=(path:string)=>{setProfile(false);p.onNavigate(path)};

  return <aside className={`sidebar ${p.collapsed?'collapsed':''} ${p.mobileOpen?'mobile-open':''}`} aria-label="Navigation">
    <div className="sidebar-brand">
      <button className="plain-brand" onClick={p.onNewChat} aria-label="Accueil Alexandrie">Alexandrie<span>.</span></button>
      <button className="icon-button sidebar-collapse" aria-label="Replier la navigation" onClick={p.onCollapse}><PanelLeftClose size={18}/></button>
    </div>
    <button className="new-chat" onClick={p.onNewChat}><Plus size={18}/>Nouveau chat<span>{p.shortcut} ⇧ O</span></button>
    <button className="search-chats" onClick={p.onSearch}><Search size={17} strokeWidth={1.7}/>Rechercher<span>{p.shortcut} K</span></button>
    <nav className="sidebar-links" aria-label="Espaces">
      {[
        {path:'/projets',label:'Projets',icon:ProjectsIcon},
        {path:'/memoire',label:'Mémoire',icon:MemoryIcon},
        {path:'/skills',label:'Skills',icon:SkillsIcon},
        {path:'/plugins',label:'Plugins',icon:PluginsIcon},
      ].map(l=><button key={l.path} className={p.route.startsWith(l.path)?'active':''} aria-current={p.route.startsWith(l.path)?'page':undefined} onClick={()=>p.onNavigate(l.path)}>
        <l.icon size={18}/>{l.label}
      </button>)}
    </nav>

    <nav className="history" aria-label="Historique des conversations">
      {groups.length===0?<div className="history-empty-state">
        <InfinityMark width={52} count={10} stroke={.6}/>
        <p>Tes conversations apparaîtront ici.</p>
        <span>Pose une première question pour commencer.</span>
      </div>:groups.map(g=><section key={g.label} className="history-group">
        <h3 className="history-label">{g.label==='Épinglées'&&<Pin size={11}/>}{g.label}</h3>
        {g.items.map(c=>editing===c.id
          ?<div key={c.id} className="history-item editing">
            <input autoFocus aria-label="Nouveau titre" value={draft} maxLength={80} onChange={e=>setDraft(e.target.value)} onBlur={commitRename}
              onKeyDown={e=>{if(e.key==='Enter')commitRename();if(e.key==='Escape'){e.stopPropagation();setEditing(null)}}}/>
          </div>
          :<div key={c.id} className={`history-item ${p.activeId===c.id?'active':''} ${menuFor===c.id?'menu-open':''}`}>
            <button className="history-title" onClick={()=>p.onOpen(c.id)} title={c.title}>
              {c.titlePending?<span className="title-pending">Nouvelle conversation</span>:<span key={c.title} className={initialTitles.current.get(c.id)===c.title?'':'title-in'}>{c.title}</span>}
              {p.streamingId===c.id&&<i className="history-live" role="status" aria-label="Réponse en cours"/>}
            </button>
            <div className="history-actions">
              <button aria-label={`Renommer ${c.title}`} title="Renommer" onClick={()=>{setMenuFor(null);setEditing(c.id);setDraft(c.title)}}><Pencil size={13}/></button>
              <button aria-label={c.pinned?`Désépingler ${c.title}`:`Épingler ${c.title}`} title={c.pinned?'Désépingler':'Épingler'} onClick={()=>{setMenuFor(null);updateConversation(c.id,x=>({...x,pinned:!x.pinned}))}}>{c.pinned?<PinOff size={13}/>:<Pin size={13}/>}</button>
              <button aria-label={`Supprimer ${c.title}`} title="Supprimer" onClick={()=>{setMenuFor(null);p.onDelete(c.id)}}><Trash2 size={13}/></button>
            </div>
            <button className="history-more" aria-label={`Actions pour ${c.title}`} aria-expanded={menuFor===c.id} onClick={()=>setMenuFor(menuFor===c.id?null:c.id)}><MoreHorizontal size={16}/></button>
          </div>)}
      </section>)}
    </nav>

    <div className="sidebar-bottom">
      {p.plan.id==='gratuit'&&<button className="subscription-entry" onClick={()=>go('/abonnement')}><Sparkles size={19}/><span>Passer à une offre supérieure<small>À partir de 2 € par mois</small></span><ArrowUpRight size={16}/></button>}
      {profile&&<>
        <button className="model-dismiss" aria-label="Fermer le menu" onClick={()=>setProfile(false)}/>
        <div className="profile-menu" role="menu">
          {p.isAdmin&&<button role="menuitem" onClick={()=>go('/analyse')}><Shield size={16}/>Espace administrateur</button>}
          <button role="menuitem" onClick={()=>go('/parametres')}><Settings size={16}/>Paramètres</button>
          <button role="menuitem" onClick={()=>go('/parametres/utilisation')}><BarChart3 size={16}/>Utilisation</button>
          <button role="menuitem" onClick={()=>go('/abonnement')}><Sparkles size={16}/>Abonnement</button>
          <hr/>
          <button role="menuitem" onClick={()=>{setProfile(false);p.onLogout()}}><LogOut size={16}/>Se déconnecter</button>
        </div>
      </>}
      <button className="profile" aria-expanded={profile} onClick={()=>setProfile(!profile)}>
        <Avatar name={p.name} avatar={p.avatar}/>
        <span>{p.name||'Visiteur'}<small>Offre {p.plan.name}<PlanBadge plan={p.plan}/></small></span>
        <ChevronDown size={15}/>
      </button>
    </div>
  </aside>;
}
