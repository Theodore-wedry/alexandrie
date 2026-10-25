import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {LuxHighlights, LuxResponsibilities, LuxSortingSchema} from './ModulePage';
import {siClaude, siGmail, siGooglecalendar, siGoogledrive, siGooglegemini, siMeta, siMistralai, siNotion, siOpenai, siPerplexity, siSlack, type SimpleIcon} from 'simple-icons';
import {InfinityLoader} from '../components/InfinityLoader';
import {Archive, ArrowLeft, Monitor, ArrowRight, ArrowUp, BellRing, CalendarClock, Check, FileText, FileSpreadsheet, FolderTree, Gem, Mail, Radar, Search, Sunrise, Zap, Layers, GitMerge, MessageSquareText, MousePointerClick, FileDown, Activity, Smartphone, Mic, Folder} from 'lucide-react';
import {MODEL_NAMES, MODEL_PRONUNCIATION, MODEL_VARIANTS} from '../lib/brand/models';


gsap.registerPlugin(ScrollTrigger);
const DESKTOP='(min-width: 901px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)';

/** Fige une section le temps de `length` (en % d’écran) et renvoie la progression 0 → 1. */
function usePinned(ref:React.RefObject<HTMLElement|null>,length:number,onProgress?:(p:number)=>void){
  useLayoutEffect(()=>{const mm=gsap.matchMedia();mm.add(DESKTOP,()=>{
    const st=ScrollTrigger.create({trigger:ref.current,start:'top top',end:`+=${length}%`,pin:true,anticipatePin:1,onUpdate:self=>onProgress?.(self.progress)});
    return()=>st.kill()});return()=>mm.revert()},[]);// eslint-disable-line react-hooks/exhaustive-deps
}

/* ——— Logo officiel de Lux, sur sa tuile claire ——— */
export function LuxLogoTile({className=''}:{className?:string}){
  return <span className={`lux-logo-tile ${className}`}><img src="/assets/lux.webp" alt="Lux"/></span>;
}

/* ——— Téléphone : on parle à Lux ——— */
export function LuxPhone({step}:{step:number}){
  const time=['23:40','03:12','08:00'][step];
  return <div className="lux-phone-scene">
    <LuxDesk step={step}/>
    <div className="iphone-wrap"><span className="lux-scene-tag"><Smartphone size={13}/>Parle-lui depuis ton téléphone</span><div className="iphone">
      <div className="iphone-screen">
        <div className="iphone-status"><span>{time}</span><span className="iphone-island"/><span className="iphone-icons"><i/><i/><i/></span></div>
        <div className="iphone-header"><span className="iphone-avatar"><LuxMascot size={30} glow={false}/></span><div><strong>Lux</strong><small><i/>{step===2?'Mission terminée':'En mission'}</small></div></div>
        <div className="iphone-chat">
          <div className="ip-msg me">Bonjour Lux ! Est-ce que tu peux ranger mes téléchargements cette nuit et me préparer un récap pour demain matin ?</div>
          <div className="ip-msg">Avec plaisir. Je m’en occupe pendant que tu dors, je te préviens dès que c’est prêt.</div>
          {step>=1&&<>
            <div className="ip-card"><span><FolderTree size={14}/></span><div><small>23:41</small><strong>Téléchargements rangés</strong><em>48 fichiers classés par projet</em></div></div>
            <div className="ip-card"><span><Radar size={14}/></span><div><small>02:15</small><strong>Veille terminée</strong><em>3 concurrents analysés</em></div></div>
          </>}
          {step===1&&<div className="ip-typing"><i/><i/><i/></div>}
          {step>=2&&<div className="ip-msg">Bonjour ! Ton récap du matin est prêt :<ul><li>2 rendez-vous aujourd’hui</li><li>1 facture à valider</li><li>Une opportunité repérée cette nuit</li></ul></div>}
        </div>
        <div className="iphone-input"><span>Écris ou parle à Lux…</span><span className="ip-mic"><Mic size={14}/></span><span className="ip-send"><ArrowUp size={14}/></span></div>
      </div>
    </div></div>
  </div>;
}

/* ——— Le bureau : Lux, sa mascotte, et ce qu’on fait avec ——— */
const DESK_FILES=['Téléchargements','Factures','Projet Alba','Photos'];
function LuxDesk({step}:{step:number}){
  return <div className={`lux-desk desk-${step}`}>
    <span className="lux-scene-tag"><Monitor size={13}/>Sur ton bureau</span>
    <div className="lux-desk-screen">
      <div className="lux-desk-bar"><span className="window-dots"><i/><i/><i/></span><span>Ton ordinateur</span><span className="lux-desk-live"><i/>{step===2?'Terminé':'Lux est là'}</span></div>
      <div className="lux-desk-area">
        <div className="lux-desk-files">{DESK_FILES.map((f,i)=><span key={f} className={step===1&&i===0?'is-busy':''}><Folder size={26}/>{f}</span>)}</div>
        {step===0&&<span className="lux-drop"><FileText size={15}/>contrat.pdf<MousePointerClick size={14}/></span>}
        <div className="lux-desk-bubble" key={step}>
          {step===0&&<><strong>Que fait-on aujourd’hui ?</strong><ul className="lux-desk-menu"><li className="on"><FolderTree size={13}/>Ranger mes téléchargements</li><li><FileText size={13}/>Résumer ce PDF</li><li><Radar size={13}/>Lancer ma veille</li></ul></>}
          {step===1&&<><strong>Je range tes téléchargements…</strong><span className="lux-desk-progress"><i/></span><small>32 fichiers sur 48 · classés par projet</small></>}
          {step===2&&<><strong>C’est fait !</strong><ul className="lux-desk-done"><li><Check size={13}/>48 fichiers rangés</li><li><Check size={13}/>Résumé du PDF prêt</li><li><Check size={13}/>Récap envoyé sur ton téléphone</li></ul></>}
        </div>
        <div className="lux-desk-mascot"><LuxMascot size={108}/></div>
      </div>
    </div>
  </div>;
}

const LUX_WAYS:[typeof Mail,string,string][]=[
  [MousePointerClick,'Clique sur Lux','Un menu s’ouvre : confie-lui une mission en une phrase.'],
  [FileDown,'Glisse un fichier sur lui','Il le range, le résume ou le renomme.'],
  [Activity,'Suis-le en direct','Il te montre ce qu’il fait, étape par étape.'],
  [Smartphone,'Parle-lui depuis ton téléphone','Où que tu sois, il répond et t’envoie son compte rendu.'],
];
export function LuxWays(){
  return <ul className="lux-ways">{LUX_WAYS.map(([Icon,title,text])=><li key={title}><span><Icon size={15}/></span><div><strong>{title}</strong><small>{text}</small></div></li>)}</ul>;
}

/* ——— Lux en détail, figé au défilement ——— */
export function LuxDetail(){
  const ref=useRef<HTMLElement>(null);
  const [step,setStep]=useState(0);
  usePinned(ref,110,p=>setStep(p<.5?0:1));
  return <section ref={ref} className="lp-lux-more lp-section">
    <div className="lp-lux-more-head">
      <LuxLogoTile/>
      <h2>Ton agent, 24 h/24.</h2>
      <p>Range, prépare, surveille et te fait un compte rendu. Sur ton ordinateur, ou dans le cloud avec MAX.</p>
    </div>
    <div className="lp-lux-more-inner">
      <LuxHighlights/>
      <div className="lux-more-switch">
        <div className={`lux-more-panel ${step===0?'is-on':''}`} aria-hidden={step!==0}><h3 className="module-subtitle">Exemple : ranger ton dossier Téléchargements</h3><LuxSortingSchema/></div>
        <div className={`lux-more-panel ${step===1?'is-on':''}`} aria-hidden={step!==1}><h3 className="module-subtitle">Des responsabilités, au pluriel</h3><LuxResponsibilities/></div>
      </div>
      <div className="scene-steps lux-more-steps">{[0,1].map(i=><span key={i} className={i<=step?'is-active':''}/>)}</div>
    </div>
  </section>;
}

/* ——— Mascotte Lux, dessinée en SVG pour s’adapter au jour comme à la nuit ——— */
export function LuxMascot({size=120,glow=true}:{size?:number,glow?:boolean}){
  return <svg className="lux-mascot-svg" width={size} height={size*110/120} viewBox="0 0 120 110" aria-label="Lux, la mascotte" role="img">
    <defs>
      <radialGradient id="lux-body" cx="58%" cy="28%" r="78%"><stop offset="0%" stopColor="#ffffff"/><stop offset="62%" stopColor="#f3f4f6"/><stop offset="100%" stopColor="#d9dde3"/></radialGradient>
      <filter id="lux-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
    </defs>
    {glow&&<ellipse cx="62" cy="99" rx="34" ry="6" fill="#3ee08f" opacity=".45" filter="url(#lux-soft)"/>}
    <ellipse cx="62" cy="98" rx="30" ry="3.6" fill="#000" opacity=".16"/>
    <path d="M32 97C20 97 15 86 20 76C12 72 8 60 14 51C20 43 30 45 34 52C37 32 50 19 67 19C88 19 101 37 101 61C101 83 93 97 77 97Z" fill="url(#lux-body)"/>
    <path d="M14 51C20 43 30 45 34 52" fill="none" stroke="#c9ced6" strokeWidth="1.2" opacity=".5"/>
    <rect x="58" y="50" width="8.5" height="17" rx="4.25" fill="#1d1f23"/>
    <rect x="77" y="50" width="8.5" height="17" rx="4.25" fill="#1d1f23"/>
    <path d="M9 35l6 8M21 25l1.5 10" stroke="#3ee08f" strokeWidth="5" strokeLinecap="round"/>
  </svg>;
}

/* ——— Scène Lux : un cadran nuit → jour, et ce que Lux a fait pendant ce temps ——— */
const LUX_EVENTS=[
  {at:0,time:'23:41',title:'Téléchargements rangés',detail:'48 fichiers classés par projet',Icon:FolderTree,pos:'tl'},
  {at:1,time:'02:15',title:'Veille terminée',detail:'3 concurrents analysés',Icon:Radar,pos:'tr'},
  {at:1,time:'05:30',title:'Sauvegarde effectuée',detail:'Documents copiés et compressés',Icon:Archive,pos:'bl'},
  {at:2,time:'07:58',title:'Ton récap du matin est prêt',detail:'5 points à retenir',Icon:Sunrise,pos:'br'},
  {at:2,time:'08:00',title:'Nouvelle opportunité trouvée',detail:'Un appel d’offres pour ton profil',Icon:BellRing,pos:'ml'},
];
const LUX_MISSIONS:[typeof Mail,string][]=[[FolderTree,'Ranger tes fichiers'],[Sunrise,'Préparer ton récap du matin'],[Radar,'Faire ta veille'],[Archive,'Sauvegarder chaque soir'],[FileSpreadsheet,'Mettre à jour tes tableaux'],[Mail,'Trier tes emails'],[Search,'Chercher des opportunités'],[CalendarClock,'Tâches planifiées']];

export function LuxStage({step}:{step:number}){
  const time=['23:40','03:00','08:00'][step];
  const progress=[.22,.6,1][step];
  return <div className={`lux-stage sky-${step}`}>
    <div className="lux-dial">
      <svg className="lux-dial-ring" viewBox="0 0 400 400" aria-hidden="true">
        {Array.from({length:60},(_,i)=>{const a=i/60*Math.PI*2,r1=i%5?188:182,r2=194;return <line key={i} x1={200+Math.sin(a)*r1} y1={200-Math.cos(a)*r1} x2={200+Math.sin(a)*r2} y2={200-Math.cos(a)*r2} strokeWidth={i%5?1:1.6}/>})}
        <circle className="lux-dial-track" cx="200" cy="200" r="172"/>
        <circle className="lux-dial-progress" cx="200" cy="200" r="172" pathLength={100} style={{strokeDashoffset:100-progress*100}}/>
      </svg>
      {['00','06','12','18'].map((h,i)=><span key={h} className={`lux-hour h${i}`}>{h}</span>)}
      <div className="lux-orb">
        <span className="lux-stars" aria-hidden="true"/>
        <span className="lux-orb-time">{time}</span>
        <div className="lux-orb-mascot"><LuxMascot size={130}/></div>
        <span className="lux-orb-status"><i/>{step===2?'Tout est prêt':'Lux travaille'}</span>
      </div>
    </div>
    {LUX_EVENTS.map(e=><div key={e.time} className={`lux-note pos-${e.pos} ${e.at<=step?'is-on':''}`}>
      <span className="lux-note-icon"><e.Icon size={14}/></span>
      <div><small>Lux · {e.time}</small><strong>{e.title}</strong><span>{e.detail}</span></div>
    </div>)}
  </div>;
}
export function LuxMissions(){
  return <div className="lux-missions"><span>Des missions que tu peux lui confier</span>
    <div>{LUX_MISSIONS.map(([Icon,label])=><em key={label}><Icon size={13}/>{label}</em>)}</div>
  </div>;
}

/* ——— Code qui s’écrit, avec coloration syntaxique ——— */
const CODE=[
  'import { Kpi, Chart, Projets } from "./ui";',
  'import { useStudio } from "./donnees";',
  '',
  'export default function MonStudio() {',
  '  const studio = useStudio();',
  '',
  '  return (',
  '    <Dashboard titre="Vue d’ensemble">',
  '      <Kpi label="Revenus" tendance="+18 %" />',
  '      <Kpi label="Projets actifs" />',
  '      <Chart donnees={studio.activite} />',
  '      <Projets filtre="en cours" />',
  '    </Dashboard>',
  '  );',
  '}',
];
const TOKEN=/("[^"]*"?)|(\b(?:import|from|export|default|function|const|return)\b)|(<\/?[A-Z][A-Za-z]*)|(\b[a-z][A-Za-z]*(?==))|([{}()[\]])/g;
function highlight(text:string):ReactNode[]{
  const out:ReactNode[]=[];let last=0;
  for(const m of text.matchAll(TOKEN)){
    if(m.index>last)out.push(text.slice(last,m.index));
    const cls=m[1]?'tk-str':m[2]?'tk-kw':m[3]?'tk-tag':m[4]?'tk-attr':'tk-punc';
    out.push(<span key={m.index} className={cls}>{m[0]}</span>);
    last=m.index+m[0].length;
  }
  if(last<text.length)out.push(text.slice(last));
  return out;
}
const TOTAL=CODE.reduce((n,l)=>n+l.length+1,0);
/** Éditeur : le code apparaît caractère par caractère selon `built` (0 à 100). */
export function TypedCode({built}:{built:number}){
  let budget=Math.round(built/100*TOTAL);
  let cursorDone=false;
  return <pre className="typed-code" aria-label="Code du dashboard en cours d’écriture">{CODE.map((line,i)=>{
    const shown=Math.max(0,Math.min(line.length,budget));
    const full=budget>line.length;
    budget-=line.length+1;
    const cursor=!cursorDone&&!full;
    if(cursor)cursorDone=true;
    return <span key={i} className={`typed-line ${shown||full?'is-typed':''}`}><span className="typed-num">{String(i+1).padStart(2,'0')}</span>{highlight(line.slice(0,shown))}{cursor&&<i className="typed-cursor"/>}</span>;
  })}</pre>;
}

/* ——— Modèle d’Alexandrie : propulsé par les meilleures IA ——— */
const PROVIDERS:[SimpleIcon,string][]=[[siClaude,'Claude'],[siOpenai,'ChatGPT'],[siGooglegemini,'Gemini'],[siMistralai,'Mistral'],[siMeta,'Llama'],[siPerplexity,'Perplexity']];

function AlexOrbit(){
  const n=PROVIDERS.length;
  return <div className="alex-orbit" aria-label={`${MODEL_NAMES.main} relié aux meilleurs modèles d’IA`}>
    <svg className="alex-links" viewBox="-200 -150 400 300" aria-hidden="true">
      {PROVIDERS.map((_,i)=>{const a=-Math.PI/2+i/n*Math.PI*2,x=Math.cos(a)*165,y=Math.sin(a)*112;
        const d=`M0 0 Q${x*.35} ${y*.9} ${x} ${y}`;
        return <g key={i}><path d={d} className="alex-link"/><path d={d} className="alex-pulse" pathLength={100} style={{animationDelay:`${i*.45}s`}}/></g>})}
    </svg>
    <div className="alex-core"><InfinityLoader size={124} rest={3.4} label="Logo Alexandrie"/></div>
    {PROVIDERS.map(([icon,name],i)=>{const a=-Math.PI/2+i/n*Math.PI*2;
      return <div key={name} className="alex-node" style={{left:`${50+Math.cos(a)*41}%`,top:`${50+Math.sin(a)*37}%`,animationDelay:`${i*.12}s`}}>
        <span className="alex-node-logo"><svg viewBox="0 0 24 24" width="20" height="20" fill={icon.hex==='191919'||icon.hex==='412991'?'currentColor':`#${icon.hex}`} role="img" aria-label={name}><path d={icon.path}/></svg></span>
        <small>{name}</small>
      </div>})}
  </div>;
}

const MODES=[
  {name:'Faible',text:'Réponses rapides et directes',bars:1},
  {name:'Moyen',text:'Équilibre vitesse et profondeur',bars:2},
  {name:'Fort',text:'Réflexion approfondie',bars:3},
];

/* ——— Nos modèles ——— */
const MODELS=[
  {name:MODEL_VARIANTS.max,tag:'Le plus puissant',text:'Pour tes défis les plus difficiles : raisonnement long, analyses complexes, gros documents.',Icon:Gem,plan:'Avec MAX'},
  {name:MODEL_NAMES.main,tag:'Le plus polyvalent',text:'Pour le travail complexe et les tâches quotidiennes. Le meilleur équilibre entre vitesse et profondeur.',Icon:Layers,plan:'Dès l’offre Gratuite'},
  {name:MODEL_VARIANTS.flash,tag:'Le plus rapide',text:'Des réponses quasi instantanées pour les questions simples et les tâches courtes.',Icon:Zap,plan:'Dès l’offre Gratuite'},
];
export function ModelsSection(){
  const stage=useRef<HTMLDivElement>(null);
  usePinned(stage as React.RefObject<HTMLElement>,60);
  return <section id="modeles" className="lp-models lp-section">
    <div className="lp-models-stage" ref={stage}>
      <div className="lp-models-hero">
        <h2>{MODEL_NAMES.main}</h2>
        <small className="lp-say">se dit <em>{MODEL_PRONUNCIATION}</em></small>
        <p>Pour chaque question, il choisit la meilleure IA et combine leurs forces en une seule réponse.</p>
      </div>
      <AlexOrbit/>
      <div className="lp-models-steps">
        <span><Search size={15}/>Choisit le meilleur modèle</span>
        <span><GitMerge size={15}/>Combine leurs forces</span>
        <span><MessageSquareText size={15}/>Une seule réponse</span>
      </div>
    </div>
    <div className="lp-modes lp-reveal">
      <div className="lp-modes-head"><h3>Trois modèles. Trois niveaux d’effort.</h3><p>Choisis la vitesse ou la profondeur, à chaque question.</p></div>
      <div className="lp-modes-efforts">{MODES.map(m=><div key={m.name}><span className="lp-mode-bars">{[1,2,3].map(b=><i key={b} className={b<=m.bars?'on':''}/>)}</span><strong>{m.name}</strong><small>{m.text}</small></div>)}</div>
    </div>
    <div className="lp-models-grid">
      {MODELS.map(({name,tag,text,Icon,plan})=><article key={name} className="lp-model lp-reveal">
        <div className="lp-model-top"><span className="lp-model-icon"><Icon size={18} strokeWidth={1.6}/></span><span className="lp-model-tag">{tag}</span></div>
        <h3>{name}</h3>
        <p>{text}</p>
        <small><Check size={13}/>{plan}</small>
      </article>)}
    </div>
    <p className="lp-models-note">Les marques citées appartiennent à leurs propriétaires respectifs.</p>
  </section>;
}

/* ——— Carrousel de cas d’usage ——— */
function Bubble({children}:{children:ReactNode}){
  return <div className="uc-bubble"><p>{children}</p><div><span>+</span><span className="uc-send"><ArrowUp size={15}/></span></div></div>;
}
const CASES:{title:string,text:string,visual:ReactNode}[]=[
  {title:'Rédaction',text:'Transforme tes notes et tes idées brutes en textes clairs et soignés : emails, comptes rendus, présentations, publications. Puis affine-les à mesure que ta réflexion avance.',
    visual:<div className="uc-doc"><div className="uc-file"><span className="uc-file-icon"><FileText size={20}/></span><div><strong>Notes_lancement_T3.docx</strong><small>Document</small></div></div>
      <div className="uc-doc-body"><strong>Vue d’ensemble</strong><p>L’équipe a examiné le lancement du produit et fixé les priorités des deux prochaines semaines.</p><ul><li>Le design finalise la page d’accueil.</li><li>Le marketing prépare la campagne.</li><li>Le lancement est prévu dans deux semaines.</li></ul></div></div>},
  {title:'Économie & Finance',text:'Comprends un placement, analyse un budget, compare des options ou décrypte l’actualité économique, avec des chiffres, des tableaux et des formules expliquées simplement.',
    visual:<div className="uc-finance"><div className="uc-table"><div><span>Critère</span><span>Livret A</span><span>Assurance-vie</span></div><div><span>Plafond</span><span>22 950 €</span><span>Aucun</span></div><div><span>Risque</span><span>Aucun</span><span>Selon supports</span></div><div><span>Fiscalité</span><span>Exonérée</span><span>Après 8 ans</span></div></div>
      <Bubble>Compare livret A et assurance-vie pour mon épargne.</Bubble></div>},
  {title:'Travail',text:'Connecte Alexandrie à tes outils, comme Gmail, Google Drive ou Slack, pour retrouver une information, préparer un livrable et automatiser tes tâches.',
    visual:<div className="uc-plugins">{([[siGmail,'Gmail','Rechercher et rédiger des emails'],[siGoogledrive,'Google Drive','Utiliser Docs, Sheets et Slides'],[siSlack,'Slack','Retrouver fichiers et conversations'],[siNotion,'Notion','Créer des docs et des tâches'],[siGooglecalendar,'Google Agenda','Préparer ta journée']] as [SimpleIcon,string,string][]).map(([ic,n,d])=><div key={n}><span><svg viewBox="0 0 24 24" width="18" height="18" fill={ic.hex==='000000'?'currentColor':`#${ic.hex}`}><path d={ic.path}/></svg></span><div><strong>{n}</strong><small>{d}</small></div></div>)}<small className="uc-plugins-foot">Plugins inclus dès l’offre BASIC</small></div>},
  {title:'Programmation',text:'Écris, débogue et améliore du code. Crée un projet complet avec OpenMind, corrige ce qui ne fonctionne pas ou comprends comment marche un programme.',
    visual:<div className="uc-code"><div className="uc-code-head">app/src/<strong>dashboard.tsx</strong><span className="add">+23</span><span className="del">−16</span></div>
      <pre>{[['36','const data = await fetchStats();',''],['37','if (!data) return <Vide />;','add'],['38','setStats(data);',''],['44','const total = data.reduce(…);','del'],['45','const total = somme(data);','add'],['46','return <Graphique total={total} />;','']].map(([n,l,k])=><span key={n} className={k}><b>{n}</b>{l}</span>)}</pre>
      <Bubble>Corrige le bug de chargement du tableau de bord et améliore l’état vide.</Bubble></div>},
  {title:'Business & Stratégie',text:'Structure un business plan, prépare un pitch, analyse un marché ou fixe ton prix. Alexandrie t’aide à décider avec méthode.',
    visual:<div className="uc-swot"><div className="uc-swot-grid"><div><strong>Forces</strong><span>Produit différenciant</span></div><div><strong>Faiblesses</strong><span>Notoriété à construire</span></div><div><strong>Opportunités</strong><span>Marché en croissance</span></div><div><strong>Menaces</strong><span>Concurrents établis</span></div></div>
      <Bubble>Fais une analyse SWOT de ma marque de cosmétiques bio.</Bubble></div>},
];

export function UseCaseCarousel(){
  const section=useRef<HTMLElement>(null);
  const track=useRef<HTMLDivElement>(null);
  const scroll=(dir:number)=>{const el=track.current;if(!el)return;const card=el.querySelector('article');el.scrollBy({left:dir*((card?.clientWidth??400)+18),behavior:'smooth'})};
  // Sur grand écran, la section se fige et les cartes défilent à l’horizontale avec la molette.
  useLayoutEffect(()=>{const mm=gsap.matchMedia();mm.add(DESKTOP,()=>{
    const el=track.current!;
    // La dernière carte s’arrête avec la même marge à droite que la première à gauche.
    const distance=()=>Math.max(0,el.scrollWidth-el.clientWidth+parseFloat(getComputedStyle(el).paddingLeft));
    const tween=gsap.to(el,{x:()=>-distance(),ease:'none',scrollTrigger:{trigger:section.current,start:'top top',end:()=>`+=${distance()}`,pin:true,scrub:.6,anticipatePin:1,invalidateOnRefresh:true}});
    return()=>{tween.scrollTrigger?.kill();tween.kill();gsap.set(el,{x:0})};
  });return()=>mm.revert()},[]);
  // Les maquettes sont dessinées pour 330 px de haut : on les réduit si la carte manque de place, sans rien couper.
  useLayoutEffect(()=>{const el=track.current;if(!el)return;
    const fit=()=>el.querySelectorAll<HTMLElement>('.uc-card').forEach(card=>{const p=card.querySelector('p')!;const free=card.clientHeight-(p.offsetTop+p.offsetHeight+18);card.style.setProperty('--s',String(Math.max(.55,Math.min(1,free/330))))});
    const ro=new ResizeObserver(fit);ro.observe(el);el.querySelectorAll('.uc-card').forEach(c=>ro.observe(c));fit();return()=>ro.disconnect()},[]);
  return <section ref={section} className="lp-cases lp-section">
    <div className="lp-section-heading"><h2>À chaque idée, <br/>une nouvelle possibilité.</h2></div>
    <div className="lp-cases-nav"><button aria-label="Précédent" onClick={()=>scroll(-1)}><ArrowLeft size={18}/></button><button aria-label="Suivant" onClick={()=>scroll(1)}><ArrowRight size={18}/></button></div>
    <div className="lp-cases-track" ref={track}>
      {CASES.map(c=><article key={c.title} className="uc-card"><h3>{c.title}</h3><p>{c.text}</p><div className="uc-visual"><div className="uc-visual-inner">{c.visual}</div></div></article>)}
    </div>
  </section>;
}
