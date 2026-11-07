import {useEffect, useState} from 'react';
import {Activity, ArrowLeft, BarChart3, Bot, BriefcaseBusiness, CandlestickChart, Gem, LayoutDashboard, Lock, Menu, MessageSquareText, Moon, Settings2, ShieldCheck, Sun, UserPlus, Users, Wallet, X} from 'lucide-react';
import {useAccount} from '../lib/account';
import {presetRange, type Range} from './api';
import {AiUsage, BudgetPage, Dashboard} from './insights';
import {ActivityPage, SignupsPage, StudentDetail, Students} from './people';
import {AnalyticsPage, SecurityPage, SettingsPage} from './ops';
import {RequestsPage} from './requests';
import {CandidateDetail, RecruitmentPage} from './recruitment';
import {SharesAdminPage} from './shares';
import {TradingAdminPage} from './trading';
import './analyse.css';

/**
 * Espace « Analyse » : le centre de contrôle de l’administrateur.
 * Chargé à part (import dynamique) : les utilisateurs ne téléchargent jamais ce code.
 * Ce garde-fou n’est qu’un confort d’affichage : chaque donnée est protégée par le serveur, qui vérifie le rôle à chaque requête.
 */
const SECTIONS=[
  {slug:'',label:'Vue d’ensemble',icon:LayoutDashboard,group:'Suivi'},
  {slug:'utilisateurs',label:'Utilisateurs',icon:Users,group:'Suivi'},
  {slug:'requetes',label:'Requêtes',icon:MessageSquareText,group:'Suivi'},
  {slug:'activite',label:'Activité',icon:Activity,group:'Suivi'},
  {slug:'inscriptions',label:'Inscriptions',icon:UserPlus,group:'Suivi'},
  {slug:'recrutement',label:'Recrutement',icon:BriefcaseBusiness,group:'Équipe'},
  {slug:'trading',label:'Pupitre trading',icon:CandlestickChart,group:'Équipe'},
  {slug:'actionnaires',label:'Actionnaires',icon:Gem,group:'Équipe'},
  {slug:'ia',label:'Intelligence artificielle',icon:Bot,group:'Ressources'},
  {slug:'budget',label:'Budget',icon:Wallet,group:'Ressources'},
  {slug:'analytics',label:'Analytics',icon:BarChart3,group:'Site'},
  {slug:'securite',label:'Sécurité',icon:ShieldCheck,group:'Site'},
  {slug:'parametres',label:'Paramètres',icon:Settings2,group:'Réglages'},
] as const;

export function AnalysePage({route,nav,theme,toggleTheme}:{route:string,nav:(path:string)=>void,theme:'light'|'dark',toggleTheme:()=>void}){
  const account=useAccount();
  const [range,setRange]=useState<Range>(()=>presetRange('30d'));
  const [menu,setMenu]=useState(false);
  const parts=route.split('/').filter(Boolean);// ['analyse', section?, id?]
  const section=parts[1]??'';
  const id=parts[2]?decodeURIComponent(parts[2]):null;
  const go=(path:string)=>{setMenu(false);nav(path)};
  const openUser=(uid:string)=>go(`/analyse/utilisateurs/${encodeURIComponent(uid)}`);
  const current=SECTIONS.find(s=>s.slug===section)??SECTIONS[0];

  useEffect(()=>{document.title=`${current.label} · Analyse · Alexandrie`;return()=>{document.title='Alexandrie'}},[current.label]);
  useEffect(()=>{
    const meta=document.createElement('meta');meta.name='robots';meta.content='noindex';
    document.head.appendChild(meta);return()=>meta.remove();
  },[]);

  if(!account.ready)return <div className="an-gate"><div className="an-loading" role="status">Chargement…</div></div>;
  if(!account.user||account.user.role!=='admin')return <div className="an-gate">
    <div className="an-gate-card">
      <Lock size={22}/>
      <h1>Espace réservé</h1>
      <p>{account.user?'Cet espace est réservé à l’administrateur d’Alexandrie.':'Connecte-toi avec le compte administrateur pour accéder à l’espace Analyse.'}</p>
      <div className="modal-actions">
        <button className="secondary" onClick={()=>nav('/chat')}>Retour à Alexandrie</button>
        {!account.user&&<button className="primary" onClick={()=>nav('/connexion')}>Se connecter</button>}
      </div>
    </div>
  </div>;

  let page;
  if(section==='utilisateurs')page=id?<StudentDetail key={id} id={id} back={()=>go('/analyse/utilisateurs')}/>:<Students range={range} openUser={openUser}/>;
  else if(section==='recrutement')page=id?<CandidateDetail key={id} id={id} back={()=>go('/analyse/recrutement')}/>:<RecruitmentPage openCandidate={cid=>go(`/analyse/recrutement/${encodeURIComponent(cid)}`)}/>;
  else if(section==='trading')page=<TradingAdminPage/>;
  else if(section==='actionnaires')page=<SharesAdminPage/>;
  else if(section==='requetes')page=<RequestsPage openUser={openUser}/>;
  else if(section==='activite')page=<ActivityPage range={range} setRange={setRange} openUser={openUser}/>;
  else if(section==='ia')page=<AiUsage range={range} setRange={setRange}/>;
  else if(section==='budget')page=<BudgetPage range={range} setRange={setRange} openSettings={()=>go('/analyse/parametres')} openUser={openUser}/>;
  else if(section==='analytics')page=<AnalyticsPage range={range} setRange={setRange}/>;
  else if(section==='inscriptions')page=<SignupsPage range={range} setRange={setRange} openUser={openUser}/>;
  else if(section==='securite')page=<SecurityPage range={range} setRange={setRange} openUser={openUser}/>;
  else if(section==='parametres')page=<SettingsPage/>;
  else page=<Dashboard range={range} setRange={setRange}/>;

  return <div className="an-shell">
    <div className={`an-shade ${menu?'is-open':''}`} onClick={()=>setMenu(false)}/>
    <aside className={`an-sidebar ${menu?'is-open':''}`} aria-label="Navigation de l’espace Analyse">
      <div className="an-brand">
        <span>Alexandrie<i>.</i><small>Espace administrateur</small></span>
        <button className="icon-button an-close" aria-label="Fermer le menu" onClick={()=>setMenu(false)}><X size={18}/></button>
      </div>
      <nav>
        {SECTIONS.map((s,i)=>{const Icon=s.icon;const on=s.slug===current.slug;
          return <div key={s.slug} className="an-nav-item">
            {s.group!==SECTIONS[i-1]?.group&&<span className="an-nav-group">{s.group}</span>}
            <button className={on?'is-active':''} aria-current={on?'page':undefined} onClick={()=>go(`/analyse${s.slug?'/'+s.slug:''}`)}><Icon size={16} strokeWidth={1.75}/>{s.label}</button>
          </div>})}
      </nav>
      <div className="an-sidebar-foot">
        <span className="an-admin">{account.user.email}<small>Administrateur</small></span>
        <button className="an-back-app" onClick={()=>nav('/chat')}><ArrowLeft size={15}/>Retour à Alexandrie</button>
      </div>
    </aside>
    <main className="an-main">
      <header className="an-topbar">
        <button className="icon-button an-menu" aria-label="Ouvrir le menu" onClick={()=>setMenu(true)}><Menu size={20}/></button>
        <span className="an-crumb">Administration <span>/</span> {current.label}</span>
        <button className="icon-button" onClick={toggleTheme} aria-label="Changer le thème">{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
      </header>
      <div className="an-content" key={section+(id??'')}>{page}</div>
    </main>
  </div>;
}
