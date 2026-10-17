import {useState} from 'react';
import {ArrowUpRight, Brain, Check, Pencil, Plus, Trash2, X} from 'lucide-react';
import {uid} from '../storage';
import {EXPERTISE, FORMATS, updateSettings, useSettings, type MemoryItem, type Settings} from '../lib/settings';
import {usePlan, requiredPlan} from '../lib/plans';
import {Segmented} from './Settings';
import {ConfirmModal} from '../components/Modal';
import {MemoryIcon} from '../components/BrandIcons';

function Field({label,hint,children}:{label:string,hint?:string,children:React.ReactNode}){
  return <label className="memory-field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
}

function MemoryRow({item,onSave,onDelete}:{item:MemoryItem,onSave:(text:string)=>void,onDelete:()=>void}){
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState(item.text);
  const commit=()=>{if(draft.trim())onSave(draft.trim());setEditing(false)};
  return <li className={editing?'editing':''}>
    {editing
      ?<input autoFocus aria-label="Modifier le souvenir" value={draft} maxLength={200} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter')commit();if(e.key==='Escape'){e.stopPropagation();setDraft(item.text);setEditing(false)}}}/>
      :<p>{item.text}</p>}
    <div className="memory-actions">
      {editing
        ?<><button aria-label="Enregistrer" onClick={commit}><Check size={15}/></button><button aria-label="Annuler" onClick={()=>{setDraft(item.text);setEditing(false)}}><X size={15}/></button></>
        :<><button aria-label={`Modifier : ${item.text}`} onClick={()=>setEditing(true)}><Pencil size={14}/></button><button aria-label={`Supprimer : ${item.text}`} onClick={onDelete}><Trash2 size={14}/></button></>}
    </div>
  </li>;
}

/** Mémoire : profil, préférences de réponse et souvenirs, joints à chaque message. */
export function MemoryPage({nav,notify}:{nav:(path:string)=>void,notify:(m:string)=>void}){
  const s=useSettings();
  const plan=usePlan();
  const available=plan.entitlements.memory;
  const [draft,setDraft]=useState('');
  const [confirm,setConfirm]=useState(false);
  const set=<K extends keyof Settings>(key:K)=>(value:Settings[K])=>updateSettings({[key]:value} as Partial<Settings>);
  const add=()=>{
    if(!draft.trim()||s.memories.length>=500)return;
    updateSettings({memories:[{id:uid(),text:draft.trim(),created:Date.now()},...s.memories]});
    setDraft('');
  };
  const required=requiredPlan(e=>e.memory);

  return <section className="memory-page">
    <div className="memory-inner">
      <header className="memory-head">
        <span className="section-kicker">Mémoire</span>
        <h1>Ce qu’Alexandrie sait de toi.</h1>
        <p>Ces informations accompagnent chaque message, pour des réponses qui te ressemblent. Tu gardes la main : tout est modifiable et supprimable.</p>
        {available&&<label className="switch-row">
          <span>Mémoire activée</span>
          <button role="switch" aria-checked={s.memoryEnabled} className={`switch ${s.memoryEnabled?'on':''}`} onClick={()=>set('memoryEnabled')(!s.memoryEnabled)}><span/></button>
        </label>}
      </header>

      {!available&&<div className="module-unlock compact">
        <div>
          <span className="section-kicker">Offre {required.name}</span>
          <h2>La mémoire personnalisée est incluse à partir de {required.name}.</h2>
          <p>Aperçu ci-dessous : Alexandrie se souviendra de qui tu es et de la façon dont tu préfères travailler.</p>
        </div>
        <button className="primary" onClick={()=>nav(`/abonnement#${required.id}`)}>Voir l’offre {required.name}<ArrowUpRight size={16}/></button>
      </div>}

      <fieldset className="memory-sections" disabled={!available||!s.memoryEnabled}>
        <section className="memory-card">
          <h2>Qui es-tu ?</h2>
          <div className="memory-grid">
            <Field label="Prénom"><input value={s.firstName} maxLength={30} placeholder="Ton prénom" autoComplete="given-name" onChange={e=>set('firstName')(e.target.value)}/></Field>
            <Field label="Métier"><input value={s.job} maxLength={80} placeholder="Ex. analyste financière, fondateur de start-up…" onChange={e=>set('job')(e.target.value)}/></Field>
          </div>
          <div className="memory-grid">
            <Field label="Entreprise ou organisation"><input value={s.company} maxLength={80} placeholder="Ex. Studio Moreau" onChange={e=>set('company')(e.target.value)}/></Field>
            <Field label="Secteur"><input value={s.sector} maxLength={80} placeholder="Ex. finance, santé, e-commerce…" onChange={e=>set('sector')(e.target.value)}/></Field>
            <Field label="Ville"><input value={s.city} maxLength={60} placeholder="Ex. Lyon" autoComplete="address-level2" onChange={e=>set('city')(e.target.value)}/></Field>
            <Field label="Outils que tu utilises"><input value={s.tools} maxLength={160} placeholder="Ex. Excel, Notion, Figma" onChange={e=>set('tools')(e.target.value)}/></Field>
          </div>
          <Field label="Centres d’intérêt" hint="Séparés par des virgules."><input value={s.interests} maxLength={200} placeholder="Ex. marchés financiers, design, course à pied" onChange={e=>set('interests')(e.target.value)}/></Field>
        </section>

        <section className="memory-card">
          <h2>Tes objectifs et tes projets</h2>
          <Field label="Ce que tu veux accomplir" hint="Alexandrie oriente ses conseils vers ces objectifs."><textarea rows={3} maxLength={800} value={s.goals} placeholder="Ex. lancer ma marque d’ici l’été, passer mon examen de finance, changer de métier…" onChange={e=>set('goals')(e.target.value)}/></Field>
          <Field label="Projets en cours"><textarea rows={3} maxLength={800} value={s.currentProjects} placeholder="Ex. refonte du site de l’entreprise, mémoire de fin d’études sur l’énergie solaire…" onChange={e=>set('currentProjects')(e.target.value)}/></Field>
        </section>

        <section className="memory-card">
          <h2>Comment Alexandrie doit te répondre</h2>
          <div className="memory-pref"><span>Ton</span><Segmented label="Ton" value={s.tone} onChange={set('tone')} options={[{id:'neutre',label:'Neutre'},{id:'chaleureux',label:'Chaleureux'},{id:'direct',label:'Direct'}]}/></div>
          <div className="memory-pref"><span>Longueur</span><Segmented label="Longueur" value={s.responseLength} onChange={set('responseLength')} options={[{id:'courte',label:'Courte'},{id:'equilibree',label:'Équilibrée'},{id:'detaillee',label:'Détaillée'}]}/></div>
          <div className="memory-pref"><span>Niveau</span><Segmented label="Niveau" value={s.expertise} onChange={set('expertise')} options={EXPERTISE.map(e=>({id:e.id,label:e.label}))}/></div>
          <div className="memory-pref"><span>Langue</span><Segmented label="Langue" value={s.responseLanguage} onChange={set('responseLanguage')} options={[{id:'auto',label:'Automatique'},{id:'fr',label:'Français'},{id:'en',label:'Anglais'}]}/></div>
          <div className="memory-formats"><span>Formats préférés</span>
            <div className="ob-chips">{FORMATS.map(f=>{const on=s.formats.includes(f);return <button key={f} type="button" role="checkbox" aria-checked={on} className={on?'on':''} onClick={()=>set('formats')(on?s.formats.filter(x=>x!==f):[...s.formats,f])}>{on&&<Check size={14}/>}{f}</button>})}</div>
          </div>
          <Field label="À éviter" hint="Sujets, tournures ou formats qu’Alexandrie ne doit pas utiliser."><textarea rows={2} maxLength={500} value={s.avoid} placeholder="Ex. pas de jargon anglais, pas de longues introductions…" onChange={e=>set('avoid')(e.target.value)}/></Field>
        </section>

        <section className="memory-card">
          <div className="memory-card-head">
            <h2>Ce qu’Alexandrie retient <small>{s.memories.length} / 500</small></h2>
            {s.memories.length>0&&<button className="text-button" onClick={()=>setConfirm(true)}>Tout effacer</button>}
          </div>
          <form className="memory-add" onSubmit={e=>{e.preventDefault();add()}}>
            <input aria-label="Ajouter un souvenir" value={draft} maxLength={200} placeholder="Ajouter quelque chose à retenir…" onChange={e=>setDraft(e.target.value)}/>
            <button className="secondary small" disabled={!draft.trim()}><Plus size={15}/>Ajouter</button>
          </form>
          {s.memories.length===0
            ?<div className="memory-empty"><MemoryIcon size={24}/><p>Rien pour l’instant.</p><span>Alexandrie retiendra ce que tu lui confies, comme ton métier ou tes projets en cours.</span></div>
            :<ul className="memory-list">{s.memories.map(m=><MemoryRow key={m.id} item={m}
              onSave={text=>updateSettings({memories:s.memories.map(x=>x.id===m.id?{...x,text}:x)})}
              onDelete={()=>{updateSettings({memories:s.memories.filter(x=>x.id!==m.id)});notify('Souvenir supprimé')}}/>)}</ul>}
        </section>
      </fieldset>
      <p className="settings-footnote">Ces informations sont jointes à chacun de tes messages. Enregistrées dans ce navigateur pour l’instant.</p>
    </div>
    {confirm&&<ConfirmModal danger title="Effacer toute la mémoire ?" body="Alexandrie oubliera tout ce qu’elle a retenu. Ton profil et tes préférences sont conservés." confirm="Tout effacer" onConfirm={()=>{updateSettings({memories:[]});notify('Mémoire effacée')}} onClose={()=>setConfirm(false)}/>}
  </section>;
}
