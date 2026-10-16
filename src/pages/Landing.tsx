import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronDown, Code2, FileSpreadsheet, FileText, Folder, Monitor, Pencil, Plus, Trash2, TrendingUp, MessageSquare, X} from 'lucide-react';
import {Logo} from '../components/Logo';
import {PLANS, PLAN_ORDER, formatPrice} from '../lib/plans';
import '@fontsource/manrope/600.css';
import './landing.css';
import './landing-v2.css';
import {LuxDetail, LuxLogoTile, LuxPhone, LuxWays, ModelsSection, TypedCode, UseCaseCarousel} from './LandingParts';
gsap.registerPlugin(ScrollTrigger);

function BrandOrbit({intro=false,busy=false}:{intro?:boolean,busy?:boolean}){
  return <div className={`lp-orbit ${intro?'orbit-intro':''} ${busy?'orbit-busy':''}`} aria-label="Symbole officiel Alexandrie"><div className="orbit-symbol"><Logo symbol/></div></div>
}
function WindowBar({name,right}:{name:string,right?:ReactNode}){return <div className="lp-window-bar"><span className="window-dots"><i/><i/><i/></span><span>{name}</span><span>{right}</span></div>}
const chatTitles=['Confie-lui un vrai travail.','Elle lit tout.','Elle te rend le livrable.'];
const codeTitles=['Décris ton idée.','Regarde-la se construire.','C’est déjà concret.'];
const luxTitles=['Ton agent qui ne s’arrête jamais.','Pendant que tu dors, Lux travaille.','Tu te réveilles. Tout est prêt.'];
function ProductLabel({kind}:{kind:'chat'|'code'|'lux'}){return <div className="lp-product-label">{kind==='chat'?<><Logo/><span className="lp-status"><i/>L’assistant</span></>:kind==='code'?<><span className="lp-openmind-logo"><img src="/assets/openmind.png" alt="OpenMind"/></span><span className="lp-badge"><i className="green-dot"/>Inclus dès BASIC</span></>:<><LuxLogoTile className="in-label"/><span className="lp-badge"><i className="green-dot"/>Avec MAX</span></>}</div>}
function PinnedStory({kind,children}:{kind:'chat'|'code'|'lux',children:(step:number,progress:number)=>ReactNode}){
  const ref=useRef<HTMLElement>(null);const [{step,progress},setScene]=useState({step:0,progress:0});
  useLayoutEffect(()=>{const mm=gsap.matchMedia();mm.add({desktop:'(min-width: 901px) and (min-height: 700px)',mobile:'(max-width: 900px), (max-height: 699px)',reduced:'(prefers-reduced-motion: reduce)'},context=>{
    const {desktop,reduced}=context.conditions!;if(reduced){setScene({step:2,progress:100});return}
    if(!desktop){setScene({step:2,progress:100});gsap.fromTo(ref.current!.querySelector('.lp-scene-inner'),{y:22,opacity:0},{y:0,opacity:1,duration:.7,scrollTrigger:{trigger:ref.current,start:'top 88%',once:true}});return}
    setScene({step:0,progress:0});const state={progress:0};let previous=-1;
    const tl=gsap.timeline({scrollTrigger:{trigger:ref.current,start:'top top',end:kind==='code'?'+=180%':'+=155%',pin:true,scrub:.35,anticipatePin:1,invalidateOnRefresh:true}});
    tl.to(state,{progress:1,duration:3,ease:'none',onUpdate:()=>{const value=Math.round(state.progress*100);if(value!==previous){previous=value;setScene({step:Math.min(2,Math.floor(state.progress*3)),progress:value})}}});
    return ()=>tl.kill();
  });return()=>mm.revert()},[kind]);
  const titles=kind==='chat'?chatTitles:kind==='code'?codeTitles:luxTitles;
  return <section ref={ref} id={kind==='chat'?'alexandrie':kind==='code'?'openmind':'lux'} className={`lp-scene lp-${kind}`} aria-label={kind==='chat'?'Alexandrie':kind==='code'?'OpenMind':'Lux'}>
    <div className="lp-scene-inner">
      {kind==='code'&&<div className="lp-code-heading"><ProductLabel kind="code"/></div>}
      <div className="lp-scene-copy">{kind!=='code'&&<ProductLabel kind={kind}/>}
        <div className="scene-headings">{titles.map((title,i)=><h2 key={title} className={i===step?'is-visible':''} aria-hidden={i!==step}>{title}</h2>)}</div>
        <p>{kind==='chat'?'Un rapport à produire. Un contrat à relire. Des devis à comparer. Ajoute tes fichiers, explique ce qu’il te faut : elle te rend un document prêt à envoyer.':kind==='code'?'Un dashboard, un site, un outil ou un petit jeu. Décris ce qu’il te faut. OpenMind écrit le code et donne vie à ton projet.':'Lux vit sur ton ordinateur, sous la forme d’une petite mascotte. Il range, prépare, surveille, 24 h/24, ou dans le cloud avec MAX.'}</p>
        {kind==='chat'&&<div className="chat-capabilities"><span><MessageSquare size={13}/>Répond à tout</span><span><FileText size={13}/>Analyse tes fichiers</span></div>}
        {kind==='lux'&&<LuxWays/>}
        <div className="scene-steps" aria-label={`Étape ${step+1} sur 3`}>{titles.map((_,i)=><span key={i} className={i<=step?'is-active':''}/>)}</div>
        
      </div>
      <div className="lp-scene-visual">{children(step,progress)}</div>
      {kind==='code'&&<div className="code-capabilities">{['Sites web','Dashboards','Outils internes','Mini-jeux','Projet téléchargeable .zip'].map((v,i)=><span key={v}>{i===4?<Folder size={13}/>:<Code2 size={13}/>} {v}</span>)}</div>}
    </div>
    
  </section>
}
/**
 * Démo du chat (scène du haut) : au défilement, une vraie demande avec ses documents (étape 1), la lecture
 * des fichiers (étape 2), puis le livrable (étape 3). Les onglets changent d’exemple et affichent l’échange complet.
 */
function ChatDemo({step}:{step:number}){
  const [picked,setPicked]=useState<number|null>(null);
  const selected=picked??0;
  const stage=picked===null?step:2;
  const w=works[selected];
  return <div className="lp-chat-demo lp-window mem-window"><WindowBar name={w.thread}/>
    <div className="mem-body work-body" key={selected}>
      <div className="mem-ask"><div className="work-files">{w.files.map(f=><span key={f.name} className="mem-file">{f.name.endsWith('.xlsx')?<FileSpreadsheet size={14}/>:<FileText size={14}/>}<b>{f.name}</b></span>)}</div><p>{w.ask}</p></div>
      {stage===1&&<ul className="work-reading" role="status">{w.files.map((f,i)=><li key={f.name} style={{animationDelay:`${.1+i*.25}s`}}><Check size={13}/><span>{f.name}</span><small>{f.meta} · {f.read}</small></li>)}<li className="is-busy" style={{animationDelay:`${.1+w.files.length*.25}s`}}><i/><span>{w.reading}</span></li></ul>}
      {stage>=2&&<><article className="work-doc"><header><span>{w.doc.kicker}</span><h3>{w.doc.title}</h3><small>{w.doc.sub}</small></header>{w.doc.body}<footer><span><FileText size={13}/>{w.doc.file}<small>{w.done}</small></span><span>Ouvrir <ArrowUpRight size={12}/></span></footer></article></>}
    </div>
    <div className="mem-switch" role="tablist" aria-label="Exemples de demandes">{works.map((item,i)=><button role="tab" aria-selected={selected===i} key={item.tab} onClick={()=>setPicked(i)}>{item.tab}</button>)}</div>
  </div>}
type Work={tab:string,thread:string,ask:string,files:{name:string,meta:string,read:string}[],reading:string,done:string,doc:{kicker:string,title:string,sub:string,body:ReactNode,file:string}};
/** Trois demandes de travail réelles, avec les fichiers joints et le document rendu. */
const works:Work[]=[
  {tab:'Rapport financier',thread:'Clôture T3',ask:'Fais-moi le rapport financier du T3 pour le comité de mardi. Compare au budget et signale ce qui dérape.',
    files:[{name:'Grand-livre_T3.xlsx',meta:'4 812 lignes',read:'4 812 écritures'},{name:'Budget_2026.xlsx',meta:'3 onglets',read:'Budget T3'},{name:'Releves_sept.pdf',meta:'9 pages',read:'Trésorerie au 30/09'}],
    reading:'Rapprochement réel / budget…',done:'6 pages',
    doc:{kicker:'Rapport financier',title:'Troisième trimestre 2026',sub:'Maison Verne SAS · juillet à septembre',file:'Rapport_T3_2026.docx',
      body:<><table className="work-table"><thead><tr><th/><th>Réel</th><th>Budget</th><th>Écart</th></tr></thead><tbody>
        <tr><td>Chiffre d’affaires</td><td>1 284 k€</td><td>1 210 k€</td><td className="up">+6,1 %</td></tr>
        <tr><td>Marge brute</td><td>41,8 %</td><td>44,0 %</td><td className="down">−2,2 pts</td></tr>
        <tr><td>Charges externes</td><td>392 k€</td><td>340 k€</td><td className="down">+15,3 %</td></tr>
        <tr><td>Trésorerie au 30/09</td><td>612 k€</td><td>580 k€</td><td className="up">+5,5 %</td></tr></tbody></table>
        <p className="work-note"><strong>À signaler.</strong> 38 k€ de sous-traitance non budgétée en août (factures F-2291 à F-2304) expliquent l’essentiel du dérapage.</p></>}},
  {tab:'Contrat',thread:'Bail des nouveaux bureaux',ask:'Relis ce bail avant que je signe. Dis-moi ce qui pose problème et ce que je dois négocier.',
    files:[{name:'Bail_commercial_Lyon.pdf',meta:'24 pages',read:'32 articles'}],
    reading:'Comparaison avec le statut des baux commerciaux…',done:'24 pages annotées',
    doc:{kicker:'Analyse de contrat',title:'Bail commercial · Lyon 3e',sub:'3 clauses à revoir avant signature',file:'Analyse_bail_annotée.pdf',
      body:<ol className="work-clauses">
        <li><span>Art. 7.2</span><div><strong>Indexation sans plafond.</strong> Le loyer peut suivre l’ILC sans limite. Demande un plafond annuel.</div></li>
        <li><span>Art. 11</span><div><strong>Gros travaux à ta charge.</strong> Les travaux de l’article 606 ne peuvent pas être imputés au locataire.</div></li>
        <li><span>Art. 15</span><div><strong>Préavis de 12 mois.</strong> Le statut prévoit 6 mois pour un congé triennal. À faire corriger.</div></li></ol>}},
  {tab:'Devis',thread:'Rénovation des bureaux',ask:'Compare ces trois devis pour la rénovation. Lequel je prends, et pourquoi ?',
    files:[{name:'Devis_Atelier-Roux.pdf',meta:'4 pages',read:'38 postes'},{name:'Devis_BatiPro.pdf',meta:'6 pages',read:'52 postes'},{name:'Devis_Gilles.pdf',meta:'3 pages',read:'29 postes'}],
    reading:'Alignement des postes ligne à ligne…',done:'119 postes alignés',
    doc:{kicker:'Comparatif',title:'Rénovation · 140 m²',sub:'Trois devis, mêmes postes, mêmes unités',file:'Comparatif_devis.xlsx',
      body:<><table className="work-table"><thead><tr><th/><th>Total TTC</th><th>Délai</th><th>Garantie</th></tr></thead><tbody>
        <tr><td>Atelier Roux</td><td>48 900 €</td><td>7 sem.</td><td>Décennale</td></tr>
        <tr className="is-pick"><td>BatiPro</td><td>52 300 €</td><td>5 sem.</td><td>Décennale</td></tr>
        <tr><td>Menuiserie Gilles</td><td>41 200 €</td><td>9 sem.</td><td className="down">Non fournie</td></tr></tbody></table>
        <p className="work-note"><strong>Recommandation : BatiPro.</strong> Le seul à inclure l’électricité et l’évacuation des gravats. À postes égaux, il revient 1 800 € moins cher qu’Atelier Roux.</p></>}},
];
/** Comment fonctionne la mémoire, en trois temps : on le dit, c’est noté en clair, c’est réutilisé. */
const memorySteps=[
  {title:'Tu le dis, une fois.',text:'Au détour d’une conversation, comme à un collègue. Pas de formulaire à remplir.'},
  {title:'C’est noté, en clair.',text:'Une ligne de texte dans ta page Mémoire. Tu la relis, la corriges ou la supprimes quand tu veux.'},
  {title:'Elle s’en sert ensuite.',text:'Chaque nouvelle conversation part de ces notes. Tu n’as plus à te répéter.'},
];
const savedNotes=['Tu es responsable financière chez Maison Verne.','Le comité veut des notes d’une page maximum.','Clôture des comptes chaque trimestre.','Tu travailles surtout sur Excel et Pennylane.'];
function MemoryPanel({step}:{step:number}){
  return <div className="lp-window mem-panel lpm" data-step={step}><WindowBar name={step===1?'Mémoire':step===0?'Clôture T3':'Nouvelle conversation'}/>
    <div className="lpm-body" key={step}>
      {step===0&&<div className="lpm-chat">
        <p className="lpm-msg">Pour info, <mark>je suis responsable financière chez Maison Verne</mark>. On clôture chaque trimestre, et <mark>le comité veut des notes d’une page max</mark>. Tu peux reprendre les chiffres du fichier ?</p>
        <p className="lpm-reply">Bien noté. Je reprends le grand-livre et je te fais une synthèse d’une page.</p>
        <div className="lpm-toast"><Check size={13}/>Mémoire mise à jour<span>2 éléments ajoutés</span><button tabIndex={-1}>Voir</button></div>
      </div>}
      {step===1&&<div className="lpm-page">
        <div className="lpm-head"><div><strong>Ce qu’Alexandrie sait de toi.</strong><span>Joint à chacun de tes messages.</span></div><span className="lpm-switch" aria-label="Mémoire activée"><i/></span></div>
        <div className="lpm-card"><div className="lpm-card-head"><strong>Ce qu’Alexandrie retient</strong><small>{savedNotes.length} / 500</small></div>
          <ul>{savedNotes.map((n,i)=><li key={n} className={i<2?'is-new':''}><p>{n}</p><small>{i<2?'Aujourd’hui':i===2?'12 sept.':'3 sept.'}</small><span className="lpm-tools"><Pencil size={13}/><Trash2 size={13}/></span></li>)}</ul></div>
        <div className="lpm-card lpm-prefs"><div><span>Ton</span><em>Neutre</em><em className="on">Direct</em><em>Chaleureux</em></div><div><span>Longueur</span><em className="on">Courte</em><em>Équilibrée</em><em>Détaillée</em></div></div>
      </div>}
      {step===2&&<div className="lpm-chat">
        <p className="lpm-msg">Prépare la note pour le comité de mardi.</p>
        <p className="lpm-used">D’après ta mémoire : <span>responsable financière</span><span>Maison Verne</span><span>une page max</span></p>
        <div className="lpm-note"><strong>Note au comité · Clôture T3</strong><small>Maison Verne · 1 page</small><p>Chiffre d’affaires au-dessus du budget (+6,1 %), mais marge brute en recul de 2,2 points, liée à 38 k€ de sous-traitance non prévue en août. Trésorerie solide : 612 k€ au 30 septembre.</p><p><strong>Décision attendue :</strong> intégrer la sous-traitance au budget T4 ou la réinternaliser.</p></div>
      </div>}
    </div>
  </div>;
}
function MemorySection(){const [selected,setSelected]=useState(0);const ref=useRef<HTMLElement>(null);
  // Section figée au défilement : les trois temps se succèdent, comme les scènes produit.
  useLayoutEffect(()=>{const mm=gsap.matchMedia();mm.add('(min-width: 901px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)',()=>{
    const st=ScrollTrigger.create({trigger:ref.current,start:'top top',end:'+=150%',pin:true,anticipatePin:1,onUpdate:self=>setSelected(Math.min(2,Math.floor(self.progress*3)))});
    return()=>st.kill()});return()=>mm.revert()},[]);
  return <section ref={ref} className="lp-memory">
  <div className="memory-copy"><h2>Dis-le une fois.<br/><span>Elle s’en souvient.</span></h2><p>Pas de magie : ce que tu lui confies est écrit en toutes lettres, dans une page que tu peux relire, corriger ou vider.</p>
    <ol className="lpm-steps">{memorySteps.map((s,i)=><li key={s.title}><button className={i===selected?'is-on':''} aria-pressed={i===selected} onClick={()=>setSelected(i)}><span>0{i+1}</span><div><strong>{s.title}</strong><p>{s.text}</p></div></button></li>)}</ol></div>
  <div className="memory-cards mem-demo"><MemoryPanel step={selected}/>
    <p className="memory-control">Exemple illustratif · la mémoire se désactive en un clic.</p>
  </div></section>}
function CodeDemo({step,progress}:{step:number,progress:number}){
  const built=Math.min(100,Math.round(progress/85*100));const parts=[built>8,built>27,built>45,built>68];
  return <div className="lp-code-demo lp-window"><WindowBar name="mon-studio / dashboard" right={<span className="build-status"><i/>{built===100?'Aperçu prêt':`Génération · ${built} %`}</span>}/><div className="code-workbench">
    <div className="code-request"><p>Crée un dashboard pour mon studio : revenus, activité et projets en cours.</p><div className="code-reply"><Code2 size={15}/><span>{step===0?'Je prépare la structure.':step===1?'Les composants prennent forme.':'Ton dashboard est prêt à évoluer.'}</span></div><div className="code-editor-head"><FileText size={13}/>dashboard.tsx<span>TypeScript · React</span></div><TypedCode built={built}/><div className="build-progress"><i style={{width:`${built}%`}}/></div></div>
    <div className="code-result"><div className="code-demo-tabs"><span className="active">Aperçu en direct</span><span>mon-studio.app</span><ArrowUpRight size={12}/></div><div className={`dashboard-demo ${parts[0]?'dashboard-ready':''}`}>
      <aside className="dashboard-sidebar"><span className="studio-mark">s<span>.</span></span><i className="selected"><Monitor size={14}/></i><i><TrendingUp size={14}/></i><i><Folder size={14}/></i><span className="studio-avatar">L</span></aside>
      <div className="dashboard-content"><div className="dashboard-title"><div><span>MON STUDIO</span><h3>Vue d’ensemble<span>.</span></h3></div><span className="dashboard-period">Ce mois-ci <ChevronDown size={9}/></span></div>
        <div className={`dashboard-kpis dashboard-build ${parts[1]?'is-built':''}`}>{[['Revenus','24 680 €','+18,6 %'],['Projets actifs','12','+3 ce mois'],['Clients','38','+8,2 %']].map(([label,value,trend])=><div key={label}><span>{label}</span><strong>{value}</strong><small>{trend}</small></div>)}</div>
        <div className={`dashboard-chart dashboard-build ${parts[2]?'is-built':''}`}><div><strong>Une belle dynamique</strong><span>Revenus mensuels</span></div><svg viewBox="0 0 520 98" preserveAspectRatio="none" role="img" aria-label="Courbe illustrative des revenus en progression"><defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".12"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs><path d="M0 28H520M0 60H520M0 92H520" stroke="currentColor" opacity=".07" strokeDasharray="3 4" fill="none"/><path d="M0 86C25 85 28 65 50 69S85 77 105 53S142 55 163 49S196 68 220 39S245 48 273 30S310 48 339 28S370 34 399 18S440 33 465 14S500 15 520 6V98H0Z" fill="url(#chart-fill)"/><path className="dashboard-line" d="M0 86C25 85 28 65 50 69S85 77 105 53S142 55 163 49S196 68 220 39S245 48 273 30S310 48 339 28S370 34 399 18S440 33 465 14S500 15 520 6" fill="none" stroke="currentColor" strokeWidth="2" pathLength="100" style={{strokeDashoffset:Math.max(0,100-(built-45)*4)}}/></svg><div className="chart-months"><span>JAN</span><span>FÉV</span><span>MAR</span><span>AVR</span><span>MAI</span><span>JUIN</span></div></div>
        <div className={`dashboard-projects dashboard-build ${parts[3]?'is-built':''}`}><div className="projects-heading"><strong>Projets en cours</strong><span>Voir tous <ArrowRight size={9}/></span></div>{[['Identité Maison Alba','Design','En cours'],['Campagne printemps','Photo','En révision']].map(([name,type,status])=><div className="dashboard-project" key={name}><span><i/>{name}</span><span>{type}</span><small>{status}</small></div>)}</div>
      </div>
    </div></div>
  </div><small className="lp-demo-caption">Génération illustrative · le code s’écrit, l’aperçu se met à jour en direct · export .zip</small></div>
}
function LuxDemo({step}:{step:number}){return <div className="lp-lux-demo v2"><LuxPhone step={step}/><small className="lp-demo-caption">Scénario illustratif · Lux agit uniquement avec les accès que tu lui donnes</small></div>}
const faqs=[['C’est quoi Alexandrie ?','Alexandrie réunit un assistant pour réfléchir, écrire et comprendre, et deux agents : OpenMind pour créer des projets et Lux pour agir sur ton ordinateur. Alexandrie 1, notre modèle, choisit pour chaque question la meilleure IA et combine leurs forces.'],['Est-ce gratuit ?','Oui, une offre Gratuite permet de découvrir le chat. Les offres BASIC, PRO et MAX présentent les capacités prévues pour des usages plus soutenus. Le paiement n’est pas encore ouvert.'],['Mes données sont-elles privées ?','Dans cette démonstration, tes conversations et tes préférences sont conservées dans ce navigateur. Aucun message n’est envoyé à un modèle d’IA. Tu peux modifier ou effacer ces données dans les paramètres. Les règles du service connecté seront précisées avant son lancement.'],['Comment accéder à OpenMind et Lux ?','OpenMind est inclus à partir de l’offre BASIC. Lux, avec son mode cloud 24 h/24, est inclus dans l’offre MAX.'],['Comment annuler un abonnement ?','Aucun abonnement payant ne peut encore être souscrit. Une fois le paiement disponible, la gestion et l’annulation seront accessibles depuis les réglages du compte.']];
export function Landing({nav}:{nav:(path:string)=>void}){
 const root=useRef<HTMLDivElement>(null);const [ready,setReady]=useState(false);const [scrolled,setScrolled]=useState(false);const [menu,setMenu]=useState(false);
 useLayoutEffect(()=>{const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;let timer:number|undefined;if(reduce)setReady(true);else timer=window.setTimeout(()=>setReady(true),1300);const scroll=()=>setScrolled(window.scrollY>32);window.addEventListener('scroll',scroll,{passive:true});scroll();const mm=gsap.matchMedia();mm.add('(prefers-reduced-motion: no-preference)',()=>{gsap.to('.lp-hero-core',{y:-70,opacity:0,ease:'none',scrollTrigger:{trigger:'.lp-hero',start:'top top',end:'bottom 25%',scrub:true}});gsap.utils.toArray<HTMLElement>('.lp-reveal').forEach(el=>gsap.fromTo(el,{y:30,opacity:0},{y:0,opacity:1,duration:.8,ease:'power2.out',scrollTrigger:{trigger:el,start:'top 88%',once:true}}));const memory=gsap.timeline({scrollTrigger:{trigger:'.lp-memory',start:'top 70%',once:true}});memory.fromTo('.memory-fill',{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0)',duration:.7,stagger:.35,ease:'none'}).fromTo('.memory-preview',{y:15,opacity:0},{y:0,opacity:1,duration:.6},'+=.15');});const refresh=()=>ScrollTrigger.refresh();document.fonts.ready.then(refresh);window.addEventListener('load',refresh);return()=>{if(timer)clearTimeout(timer);window.removeEventListener('scroll',scroll);window.removeEventListener('load',refresh);mm.revert()}},[]);
 const anchor=(id:string)=>{setMenu(false);document.getElementById(id)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};
 const start=()=>nav('/inscription');
 return <div className="lp" ref={root}><a className="lp-skip" href="#alexandrie">Découvrir le produit</a><header className={`lp-header ${ready?'is-ready':''} ${scrolled?'is-scrolled':''}`} inert={!ready}><button onClick={()=>window.scrollTo({top:0,behavior:'smooth'})} aria-label="Alexandrie — accueil"><Logo/></button><nav className={menu?'is-open':''} aria-label="Navigation principale">{[['Alexandrie','alexandrie'],['OpenMind','openmind'],['Lux','lux'],['Alexandrie 1','modeles'],['Offres','offres']].map(([label,id])=><button key={id} onClick={()=>anchor(id)}>{label}</button>)}</nav><div className="lp-header-actions"><button className="lp-signin" onClick={()=>nav('/connexion')}>Se connecter</button><button className="primary" onClick={start}>Commencer gratuitement <ArrowUpRight size={14}/></button><button className="lp-menu" aria-label="Ouvrir la navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X size={19}/>:<Plus size={19}/>}</button></div></header>
 <main><section className={`lp-hero ${ready?'hero-ready':''}`}><div className="lp-hero-core"><div className="lp-hero-logo" aria-label="Logo Alexandrie" role="img"><img className="hero-symbol" alt="" src="/assets/alexandrie-symbol-clear.png"/></div><h1 className="lp-hero-word">Alexandrie<span>.</span></h1><div className="lp-hero-actions"><button className="primary" onClick={start}>Commencer gratuitement <ArrowUpRight size={16}/></button><button className="secondary" onClick={()=>anchor('alexandrie')}>Découvrir <ArrowDown size={16}/></button></div></div></section>
 <PinnedStory kind="chat">{step=><ChatDemo step={step}/>}</PinnedStory>
 <MemorySection/>
 <PinnedStory kind="code">{(step,progress)=><CodeDemo step={step} progress={progress}/>}</PinnedStory>
 <PinnedStory kind="lux">{step=><LuxDemo step={step}/>}</PinnedStory>
 <LuxDetail/>
 <UseCaseCarousel/>
 <ModelsSection/>

 <section id="offres" className="lp-offers lp-section"><div className="lp-section-heading lp-reveal"><h2>À ton rythme.<br/>À ta mesure.</h2><p>De la première question aux grandes ambitions.</p></div><div className="price-grid lp-price-grid">{PLAN_ORDER.filter(id=>PLANS[id].price>0).map(id=>{const plan=PLANS[id];return <article className={`price-card lp-plan lp-reveal ${plan.highlight==='popular'?'is-popular':''}`} key={id}><header><h3>{plan.name}</h3>{plan.highlight==='popular'&&<span className="lp-badge"><i className="green-dot"/>Le plus populaire</span>}</header><div className="price-amount"><strong>{formatPrice(plan.price)}</strong><span>/mois</span></div><p className="price-tagline">{plan.tagline}</p><button className={id==='ramses'?'primary':'secondary'} onClick={start}>{id==='gratuit'?'Commencer gratuitement':`Découvrir ${plan.name}`}<ArrowUpRight size={14}/></button><ul className="price-features">{plan.features.map(f=><li key={f}><Check size={14}/><span>{f}</span></li>)}</ul></article>})}</div><div className="lp-offers-footer"><p>Sans engagement · change d’offre quand tu veux.</p><button className="lp-text-link" onClick={()=>nav('/abonnement')}>Voir le détail des offres <ArrowRight size={16}/></button></div></section>
 <section className="lp-faq lp-section"><div className="lp-section-heading lp-reveal"><h2>La curiosité commence ici.</h2></div><div className="lp-faq-list">{faqs.map(([q,a])=><details key={q} className="lp-reveal"><summary>{q}<Plus size={19}/></summary><p>{a}</p></details>)}</div></section>
 <section className="lp-final v2"><div className="lp-reveal"><BrandOrbit/><h2 className="lp-final-word">Alexandrie<span>.</span></h2><div className="lp-final-actions"><button className="primary" onClick={start}>Commencer gratuitement <ArrowUpRight size={16}/></button></div></div></section></main>
 <footer className="lp-footer"><div className="lp-footer-top"><button onClick={()=>window.scrollTo({top:0,behavior:'smooth'})} aria-label="Retour en haut"><Logo/></button><nav aria-label="Liens utiles"><button onClick={()=>anchor('alexandrie')}>Produit</button><button onClick={()=>anchor('offres')}>Offres</button><button onClick={()=>nav('/mentions-legales')}>Mentions légales</button><button onClick={()=>nav('/confidentialite')}>Politique de confidentialité</button><button onClick={()=>nav('/conditions-utilisation')}>Conditions d’utilisation</button><button onClick={()=>nav('/contact')}>Contact</button></nav></div><div className="lp-footer-bottom"><span>© 2026 Alexandrie.</span><button className="lp-footer-join" onClick={()=>nav('/rejoindre')}>Rejoindre l’équipe</button><span>Alexandrie est propulsée par des modèles d’IA tiers.</span></div></footer></div>
}
