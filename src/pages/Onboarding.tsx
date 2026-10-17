import {useState, type ReactNode} from 'react';
import {ArrowLeft, ArrowRight, Check} from 'lucide-react';
import {InfinityLoader} from '../components/InfinityLoader';
import {updateSettings, type ResponseLength} from '../lib/settings';

const ROLES=['Étudiant·e','Salarié·e','Indépendant·e','Entrepreneur·e','Dirigeant·e','Développeur·se','Créatif·ve','Autre'];
const USES=['Travail','Études','Projets personnels','Créer une entreprise','Code','Finances','Écriture','Apprendre'];

const EXAMPLE_Q='« Comment améliorer mon CV ? »';
const LENGTHS:{id:ResponseLength,label:string,text:string,example:string}[]=[
  {id:'courte',label:'Courtes',text:'L’essentiel en 2 ou 3 phrases.',example:'Garde une page, chiffre tes résultats et adapte le titre au poste.'},
  {id:'equilibree',label:'Équilibrées',text:'Un paragraphe et une liste.',example:'Trois priorités : 1. une page claire, 2. des résultats chiffrés, 3. un titre adapté…'},
  {id:'detaillee',label:'Détaillées',text:'Explications, exemples et étapes.',example:'Commençons par la structure. Un recruteur lit un CV en 7 secondes : voici comment…'},
];

const q=(text:string)=>text.replace(/ ([?:!])/g,' $1');

function Chips({options,selected,onToggle,multi=true}:{options:string[],selected:string[],onToggle:(v:string)=>void,multi?:boolean}){
  return <div className="ob-chips" role={multi?'group':'radiogroup'}>
    {options.map(o=>{const on=selected.includes(o);return <button key={o} type="button" role={multi?'checkbox':'radio'} aria-checked={on} className={on?'on':''} onClick={()=>onToggle(o)}>{on&&<Check size={15}/>}{o}</button>})}
  </div>;
}

function ExampleCards<T extends string>({items,value,onChange,context}:{items:{id:T,label:string,example:string,text?:string}[],value:T,onChange:(v:T)=>void,context?:string}){
  return <>
    {context&&<p className="ob-context">Exemple de question : {context}</p>}
    <div className="ob-examples">{items.map(it=><button key={it.id} type="button" aria-pressed={value===it.id} className={value===it.id?'on':''} onClick={()=>onChange(it.id)}>
      <span className="ob-example-head"><strong>{it.label}</strong>{value===it.id&&<Check size={16}/>}</span>
      {it.text&&<small>{it.text}</small>}
      <span className="ob-example-bubble">{it.example}</span>
    </button>)}</div>
  </>;
}

/** Accueil après inscription (ou première connexion sur un appareil) : quelques questions rapides, le reste se complète dans la Mémoire. */
export function Onboarding({demo,initialName='',onBack,onDone}:{demo:boolean,initialName?:string,onBack:()=>void,onDone:()=>void}){
  // Le prénom saisi à l’inscription saute la première question.
  const [step,setStep]=useState(initialName?1:0);
  const [name,setName]=useState(initialName);
  const [role,setRole]=useState('');
  const [job,setJob]=useState('');
  const [uses,setUses]=useState<string[]>([]);
  const [length,setLength]=useState<ResponseLength>('equilibree');
  const toggle=(list:string[],set:(v:string[])=>void)=>(v:string)=>set(list.includes(v)?list.filter(x=>x!==v):[...list,v]);
  const first=name.trim();

  const finish=()=>{
    updateSettings({
      firstName:first,nickname:'',
      job:job.trim()||(role&&role!=='Autre'?role:''),
      aboutMe:uses.length?`J’utilise Alexandrie pour : ${uses.join(', ').toLowerCase()}.`:'',
      responseLength:length,
    });
    onDone();
  };

  const steps:{title:ReactNode,lead:string,body:ReactNode,valid:boolean,optional?:boolean}[]=[
    {title:q('Comment t’appelles-tu ?'),lead:'Un prénom, pour commencer la conversation.',valid:first.length>0,
      body:<input className="ob-input" autoFocus autoComplete="given-name" maxLength={40} placeholder="Ton prénom" value={name} onChange={e=>setName(e.target.value)}/>},
    {title:q(`Enchantée, ${first}. Que fais-tu dans la vie ?`),lead:'Alexandrie adapte ses exemples à ton quotidien.',valid:true,optional:true,
      body:<><Chips multi={false} options={ROLES} selected={role?[role]:[]} onToggle={v=>setRole(role===v?'':v)}/>
        <input className="ob-input small" maxLength={80} placeholder="Ton métier ou ton domaine (facultatif)" value={job} onChange={e=>setJob(e.target.value)}/></>},
    {title:q('Pour quoi vas-tu utiliser Alexandrie ?'),lead:'Choisis tout ce qui s’applique.',valid:true,optional:true,
      body:<Chips options={USES} selected={uses} onToggle={toggle(uses,setUses)}/>},
    {title:q('Des réponses courtes ou détaillées ?'),lead:'Voici comment Alexandrie répondrait. Tout reste modifiable dans la Mémoire.',valid:true,
      body:<ExampleCards items={LENGTHS} value={length} onChange={setLength} context={EXAMPLE_Q}/>},
  ];
  const current=steps[step];
  const last=step===steps.length-1;
  const next=()=>{if(!current.valid)return;if(last)finish();else setStep(step+1)};

  return <main className="signup-page">
    <section className="signup-card onboarding">
      <div className="ob-logo"><InfinityLoader size={92} spinKey={step} label="Logo Alexandrie"/></div>
      <div className="ob-progress" aria-label={`Étape ${step+1} sur ${steps.length}`}>{steps.map((_,i)=><span key={i} className={i<=step?'done':''}/>)}</div>
      <span className="signup-label">{demo?'PERSONNALISATION DE LA DÉMO':'BIENVENUE'} · {step+1}/{steps.length}</span>
      <form key={step} className="ob-step" onSubmit={e=>{e.preventDefault();next()}}>
        <h1>{current.title}</h1>
        <p>{current.lead}</p>
        {current.body}
        <div className="ob-actions">
          <button type="button" className="signup-explore" onClick={()=>step?setStep(step-1):onBack()}><ArrowLeft size={15}/>Retour</button>
          {current.optional&&<button type="button" className="ob-skip" onClick={()=>last?finish():setStep(step+1)}>Passer</button>}
          <button className="primary" disabled={!current.valid}>{last?'Entrer dans Alexandrie':'Continuer'}<ArrowRight size={17}/></button>
        </div>
      </form>
      <small className="onboarding-note">{demo?'Aucun compte créé. ':''}Tes réponses sont enregistrées dans la Mémoire de ce navigateur et restent modifiables.</small>
    </section>
  </main>;
}
