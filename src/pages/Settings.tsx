import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, ArrowUpRight, Download, LogOut, Trash2, User} from 'lucide-react';
import {APP_VERSION, SECTIONS, type SectionId} from './settings-sections';
import {updateSettings, useSettings, type Settings as SettingsT} from '../lib/settings';
import {PLANS, PLAN_ORDER, planStore, requiredPlan, usePlan} from '../lib/plans';
import {openBillingPortal} from '../lib/billing';
import {UsagePanel} from './Usage';
import {Avatar, PlanBadge} from '../components/Sidebar';
import {ConfirmModal, Modal} from '../components/Modal';
import {deleteMyAccount, exportMyData, useAccount} from '../lib/account';


function Row({label,hint,children,stack}:{label:string,hint?:ReactNode,children:ReactNode,stack?:boolean}){
  return <div className={`settings-row ${stack?'stack':''}`}>
    <div className="settings-row-text"><span>{label}</span>{hint&&<small>{hint}</small>}</div>
    <div className="settings-row-control">{children}</div>
  </div>;
}

export function Segmented<T extends string>({value,options,onChange,label}:{value:T,options:{id:T,label:string,icon?:ReactNode}[],onChange:(v:T)=>void,label:string}){
  return <div className="segmented" role="radiogroup" aria-label={label}>
    {options.map(o=><button key={o.id} role="radio" aria-checked={value===o.id} className={value===o.id?'active':''} onClick={()=>onChange(o.id)}>{o.icon}{o.label}</button>)}
  </div>;
}

function TextArea({value,onChange,placeholder,max=1500,label}:{value:string,onChange:(v:string)=>void,placeholder:string,max?:number,label:string}){
  return <div className="settings-textarea">
    <textarea aria-label={label} value={value} maxLength={max} rows={4} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>
    <small>{value.length} / {max}</small>
  </div>;
}

/** Réduit la photo de profil avant stockage local. */
async function resizeImage(file:File,size=256):Promise<string>{
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=url});
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const s=Math.min(img.width,img.height);
    canvas.getContext('2d')!.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,size,size);
    return canvas.toDataURL('image/jpeg',.85);
  }finally{URL.revokeObjectURL(url)}
}

type Props={
  section:SectionId,
  nav:(path:string)=>void,
  onBack:()=>void,
  conversationCount:number,
  onExport:()=>void,
  onDeleteHistory:()=>void,
  onLogout:()=>void,
  onDeleteAccount:()=>void,
  notify:(message:string)=>void,
  shortcut:string,
};

export function SettingsPage(p:Props){
  const s=useSettings();
  const plan=usePlan();
  const [confirm,setConfirm]=useState<'history'|'account'|null>(null);
  const account=useAccount();
  // Historique et compte enregistrés sur le serveur (base de données) pour un étudiant connecté.
  const synced=account.history&&account.user?.role==='student';
  const [password,setPassword]=useState('');
  const [deleting,setDeleting]=useState(false);
  const [deleteError,setDeleteError]=useState('');
  const [exporting,setExporting]=useState(false);
  const closeDelete=()=>{setConfirm(null);setPassword('');setDeleteError('')};
  const deleteAccount=async()=>{
    setDeleting(true);setDeleteError('');
    try{await deleteMyAccount(password);setPassword('');p.onDeleteAccount()}
    catch(e){setDeleteError(e instanceof Error?e.message:'Suppression impossible pour le moment.')}
    finally{setDeleting(false)}
  };
  const [portal,setPortal]=useState(false);
  const photoRef=useRef<HTMLInputElement>(null);
  const navRef=useRef<HTMLElement>(null);
  // Sur mobile, la navigation défile pour garder la section active visible.
  useEffect(()=>{navRef.current?.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'center'})},[p.section]);
  const set=<K extends keyof SettingsT>(key:K)=>(value:SettingsT[K])=>updateSettings({[key]:value} as Partial<SettingsT>);
  const current=SECTIONS.find(x=>x.id===p.section)!;

  const content:Record<SectionId,ReactNode>={
    general:<>
      <Row label="Langue" hint="Langue de l’interface.">
        <select className="settings-select" aria-label="Langue" value={s.language} onChange={e=>set('language')(e.target.value as SettingsT['language'])}>
          <option value="fr">Français</option>
        </select>
      </Row>
      <Row label="Taille du texte" hint="Appliquée aux conversations et au champ de saisie.">
        <Segmented label="Taille du texte" value={s.textSize} onChange={set('textSize')} options={[{id:'small',label:'Petite'},{id:'medium',label:'Normale'},{id:'large',label:'Grande'}]}/>
      </Row>
    </>,
    personnalisation:<>
      <Row label="Ton prénom"><input className="settings-input" aria-label="Ton prénom" value={s.firstName} maxLength={30} placeholder="Ton prénom" autoComplete="given-name" onChange={e=>set('firstName')(e.target.value)}/></Row>
      <Row label="Comment Alexandrie doit t’appeler" hint="Un surnom, ton prénom, ou rien du tout."><input className="settings-input" aria-label="Comment Alexandrie doit t’appeler" value={s.nickname} maxLength={30} placeholder={s.firstName||'Ton surnom'} onChange={e=>set('nickname')(e.target.value)}/></Row>
      <Row stack label="Ce qu’Alexandrie doit savoir sur toi" hint="Ton métier, tes centres d’intérêt, tes objectifs…">
        <TextArea label="Ce qu’Alexandrie doit savoir sur toi" value={s.aboutMe} onChange={set('aboutMe')} placeholder="Je suis architecte à Lyon, je lance mon agence…"/>
      </Row>
      <Row stack label="Comment elle doit répondre" hint="Longueur, format, niveau de détail…">
        <TextArea label="Comment elle doit répondre" value={s.responseStyle} onChange={set('responseStyle')} placeholder="Va droit au but, utilise des listes, donne des exemples concrets…"/>
      </Row>
      <Row label="Ton de réponse">
        <Segmented label="Ton de réponse" value={s.tone} onChange={set('tone')} options={[{id:'neutre',label:'Neutre'},{id:'chaleureux',label:'Chaleureux'},{id:'direct',label:'Direct'}]}/>
      </Row>
      <p className="settings-footnote">Enregistré automatiquement. Ces informations accompagneront chaque message envoyé à Alexandrie.</p>
    </>,
    compte:<>
      <Row label="Photo de profil">
        <div className="avatar-edit">
          <Avatar name={s.firstName} avatar={s.avatar} size={48}/>
          <button className="secondary small" onClick={()=>photoRef.current?.click()}>Changer</button>
          {s.avatar&&<button className="text-button" onClick={()=>set('avatar')(null)}>Retirer</button>}
          <input ref={photoRef} type="file" accept="image/*" hidden onChange={async e=>{
            const file=e.target.files?.[0];e.target.value='';
            if(!file)return;
            if(!file.type.startsWith('image/')){p.notify('Choisis une image.');return}
            try{set('avatar')(await resizeImage(file));p.notify('Photo mise à jour')}catch{p.notify('Cette image n’a pas pu être lue.')}
          }}/>
        </div>
      </Row>
      <Row label="Adresse email" hint="Utilisée pour ton compte et tes factures.">
        <input className="settings-input" type="email" aria-label="Adresse email" value={s.email} placeholder="toi@exemple.fr" autoComplete="email" onChange={e=>set('email')(e.target.value)}/>
      </Row>
      <Row label="Déconnexion" hint={synced?'Tes conversations restent enregistrées dans ton compte.':'Tes conversations restent sur cet appareil.'}>
        <button className="secondary small" onClick={p.onLogout}><LogOut size={15}/>Se déconnecter</button>
      </Row>
      <Row label="Supprimer le compte" hint="Supprime ton profil, tes préférences et toutes tes conversations.">
        <button className="secondary small danger-text" onClick={()=>setConfirm('account')}><Trash2 size={15}/>Supprimer</button>
      </Row>
    </>,
    abonnement:<>
      <div className="usage-plan">
        <div><small>Offre actuelle</small><h3>{plan.name}<PlanBadge plan={plan}/></h3><p>{plan.price?`${plan.price} € par mois`:'Gratuit, sans engagement'}</p></div>
        <button className="primary" onClick={()=>p.nav('/abonnement')}>Voir les offres<ArrowUpRight size={15}/></button>
      </div>
      <ul className="settings-features">{plan.features.map(f=><li key={f}>{f}</li>)}</ul>
      {plan.id!=='gratuit'&&<Row label="Gérer mon abonnement" hint="Moyen de paiement, factures, résiliation.">
        <button className="secondary small" onClick={async()=>{const r=await openBillingPortal();if(r.status==='redirect')location.href=r.url;else setPortal(true)}}>Gérer</button>
      </Row>}
      {import.meta.env.DEV&&<Row label="Simuler une offre" hint="Visible en développement uniquement, pour tester les accès.">
        <select className="settings-select" aria-label="Simuler une offre" value={plan.id} onChange={e=>planStore.set(e.target.value as typeof plan.id)}>
          {PLAN_ORDER.map(id=><option key={id} value={id}>{PLANS[id].name}</option>)}
        </select>
      </Row>}
    </>,
    utilisation:<UsagePanel nav={p.nav}/>,
    donnees:<>
      <Row label="Exporter mes conversations" hint={`${p.conversationCount} conversation${p.conversationCount>1?'s':''}, au format JSON.`}>
        {plan.entitlements.exportConversations
          ?<button className="secondary small" disabled={!p.conversationCount} onClick={p.onExport}><Download size={15}/>Exporter</button>
          :<button className="secondary small" onClick={()=>p.nav(`/abonnement#${requiredPlan(e=>e.exportConversations).id}`)}>Inclus avec {requiredPlan(e=>e.exportConversations).name}<ArrowUpRight size={14}/></button>}
      </Row>
      {synced&&<Row label="Télécharger toutes mes données" hint="Profil, conversations, requêtes et compteurs enregistrés sur le serveur, au format JSON.">
        <button className="secondary small" disabled={exporting} onClick={async()=>{setExporting(true);try{await exportMyData();p.notify('Export prêt')}catch(e){p.notify(e instanceof Error?e.message:'Export impossible pour le moment.')}finally{setExporting(false)}}}><Download size={15}/>Télécharger</button>
      </Row>}
      <Row label="Supprimer tout l’historique" hint="Cette action est définitive.">
        <button className="secondary small danger-text" disabled={!p.conversationCount} onClick={()=>setConfirm('history')}><Trash2 size={15}/>Tout supprimer</button>
      </Row>
    </>,
    raccourcis:<ul className="shortcut-list">
      {[
        ['Envoyer le message',['Entrée']],
        ['Aller à la ligne',['Maj','Entrée']],
        ['Rechercher',[p.shortcut,'K']],
        ['Nouveau chat',[p.shortcut,'⇧','O']],
      ].map(([label,keys])=><li key={label as string}><span>{label}</span><span>{(keys as string[]).map(k=><kbd key={k}>{k}</kbd>)}</span></li>)}
    </ul>,
    'a-propos':<>
      <Row label="Version"><span className="settings-value">Alexandrie {APP_VERSION} · aperçu</span></Row>
      <Row label="Mentions légales"><button className="text-button" onClick={()=>p.nav('/mentions-legales')}>Consulter<ArrowUpRight size={14}/></button></Row>
      <Row label="Confidentialité"><button className="text-button" onClick={()=>p.nav('/confidentialite')}>Consulter<ArrowUpRight size={14}/></button></Row>
      <Row label="Conditions d’utilisation"><button className="text-button" onClick={()=>p.nav('/conditions-utilisation')}>Consulter<ArrowUpRight size={14}/></button></Row>
      <p className="settings-footnote">Alexandrie est propulsée par des modèles d’IA tiers.</p>
    </>,
  };

  return <section className="settings-page">
    <aside className="settings-nav" aria-label="Sections des paramètres">
      <button className="subscription-back" onClick={p.onBack}><ArrowLeft size={16}/>Retour au chat</button>
      <h1>Paramètres</h1>
      <nav ref={navRef}>{SECTIONS.map(x=><button key={x.id} aria-current={x.id===p.section?'page':undefined} className={x.id===p.section?'active':''} onClick={()=>p.nav(`/parametres/${x.id}`)}><x.icon size={16}/>{x.label}</button>)}</nav>
    </aside>
    <div className="settings-content" key={p.section}>
      <h2>{current.label}</h2>
      {content[p.section]}
    </div>
    {confirm==='history'&&<ConfirmModal danger title="Supprimer tout l’historique ?" body={synced?'Toutes tes conversations seront définitivement supprimées de ton compte, sur tous tes appareils.':'Toutes tes conversations seront définitivement supprimées de cet appareil.'} confirm="Tout supprimer" onConfirm={p.onDeleteHistory} onClose={()=>setConfirm(null)}/>}
    {confirm==='account'&&!synced&&<ConfirmModal danger title="Supprimer ton compte ?" body="Ton profil, tes préférences et toutes tes conversations seront supprimés. Cette action est définitive." confirm="Supprimer mon compte" onConfirm={p.onDeleteAccount} onClose={()=>setConfirm(null)}/>}
    {confirm==='account'&&synced&&<Modal label="Supprimer ton compte" onClose={closeDelete}>
      <div className="modal-icon"><Trash2 size={22}/></div>
      <h2>Supprimer ton compte ?</h2>
      <p>Ton compte, ton profil, toutes tes conversations et tes compteurs seront définitivement effacés du serveur. Les statistiques d’usage restent, sans lien avec toi.</p>
      <form onSubmit={e=>{e.preventDefault();if(password)void deleteAccount()}}>
        <label htmlFor="delete-password">Confirme avec ton mot de passe</label>
        <input id="delete-password" className="settings-input" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/>
        {deleteError&&<p role="status" className="signup-message">{deleteError}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={closeDelete}>Annuler</button>
          <button className="primary danger" disabled={!password||deleting}>{deleting?'Suppression…':'Supprimer mon compte'}</button>
        </div>
      </form>
    </Modal>}
    {portal&&<Modal label="Gestion de l’abonnement" onClose={()=>setPortal(false)}><div className="modal-icon"><User size={22}/></div><h2>Gestion de l’abonnement</h2><p>La gestion de l’abonnement ouvrira avec le paiement en ligne.</p><div className="modal-actions"><button className="primary" onClick={()=>setPortal(false)}>Compris</button></div></Modal>}
  </section>;
}
