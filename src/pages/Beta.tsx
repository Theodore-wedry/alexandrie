import {useState} from 'react';
import {ArrowLeft, ArrowRight, Check, Loader2} from 'lucide-react';
import {Logo} from '../components/Logo';
import {InfinityLoader} from '../components/InfinityLoader';

/**
 * Candidatures bêta : envoyées par email via FormSubmit (formsubmit.co), sans serveur.
 * La toute première candidature déclenche un email d’activation à cette adresse :
 * il faut cliquer sur le lien reçu pour que les suivantes soient transmises.
 */
const BETA_INBOX='wedrytheo@gmail.com';
const ENDPOINT=`https://formsubmit.co/ajax/${BETA_INBOX}`;

const PRODUCTS=['Alexandrie (chat)','OpenMind (code)','Lux (agent)'];
const PROFILES=['Étudiant·e','Créateur·rice de contenu','Développeur·se','Entrepreneur·e','Salarié·e','Autre'];

export function BetaPage({nav}:{nav:(path:string)=>void}){
  const [form,setForm]=useState({firstName:'',lastName:'',email:'',profile:'',instagram:'',tiktok:'',linkedin:'',other:'',why:''});
  const [products,setProducts]=useState<string[]>([]);
  const [consent,setConsent]=useState(false);
  const [status,setStatus]=useState<'idle'|'sending'|'sent'|'error'>('idle');
  const set=(k:keyof typeof form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
  const valid=form.firstName.trim()&&form.lastName.trim()&&/^\S+@\S+\.\S+$/.test(form.email)&&form.why.trim().length>=20&&consent;

  const submit=async()=>{
    if(!valid||status==='sending')return;
    setStatus('sending');
    try{
      const res=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({
        _subject:`Candidature bêta-testeur : ${form.firstName} ${form.lastName}`,
        _template:'table',
        _replyto:form.email,
        Prénom:form.firstName,Nom:form.lastName,Email:form.email,Profil:form.profile||'—',
        Instagram:form.instagram||'—',TikTok:form.tiktok||'—',LinkedIn:form.linkedin||'—','Autre réseau':form.other||'—',
        'Veut tester':products.join(', ')||'—',
        'Pourquoi serait-il un bon bêta-testeur':form.why,
      })});
      const data=await res.json().catch(()=>({}));
      setStatus(res.ok&&String(data.success)!=='false'?'sent':'error');
    }catch{setStatus('error')}
  };

  if(status==='sent')return <main className="beta-page"><section className="beta-card beta-done">
    <InfinityLoader size={96} spinKey={1} label="Logo Alexandrie"/>
    <h1>Merci, {form.firstName.trim()}<span>.</span></h1>
    <p>Ta candidature est bien envoyée. Nous revenons vers toi par email dès l’ouverture de la bêta.</p>
    <button className="primary" onClick={()=>nav('/')}>Retour à l’accueil<ArrowRight size={16}/></button>
  </section></main>;

  return <main className="beta-page">
    <button className="signup-back beta-back" onClick={()=>nav('/')}><ArrowLeft size={16}/>Alexandrie</button>
    <section className="beta-card">
      <header className="beta-head">
        <InfinityLoader size={84} spinKey={0} label="Logo Alexandrie"/>
        <Logo/>
        <span className="beta-kicker"><i className="green-dot"/>PROGRAMME BÊTA</span>
        <h1>Deviens bêta-testeur.</h1>
        <p>Teste Alexandrie, OpenMind et Lux avant tout le monde, et aide-nous à les façonner.</p>
      </header>
      <form className="beta-form" onSubmit={e=>{e.preventDefault();submit()}}>
        <div className="beta-row">
          <label>Prénom<input required autoComplete="given-name" maxLength={40} value={form.firstName} onChange={set('firstName')}/></label>
          <label>Nom<input required autoComplete="family-name" maxLength={60} value={form.lastName} onChange={set('lastName')}/></label>
        </div>
        <label>Adresse email<input required type="email" autoComplete="email" maxLength={120} placeholder="toi@exemple.fr" value={form.email} onChange={set('email')}/></label>
        <fieldset><legend>Tu es plutôt…</legend>
          <div className="ob-chips">{PROFILES.map(p=><button key={p} type="button" role="radio" aria-checked={form.profile===p} className={form.profile===p?'on':''} onClick={()=>setForm(f=>({...f,profile:f.profile===p?'':p}))}>{form.profile===p&&<Check size={14}/>}{p}</button>)}</div>
        </fieldset>
        <fieldset><legend>Tes réseaux <span>(facultatif)</span></legend>
          <div className="beta-row">
            <label>Instagram<input maxLength={80} placeholder="@pseudo" value={form.instagram} onChange={set('instagram')}/></label>
            <label>TikTok<input maxLength={80} placeholder="@pseudo" value={form.tiktok} onChange={set('tiktok')}/></label>
          </div>
          <div className="beta-row">
            <label>LinkedIn<input maxLength={120} placeholder="linkedin.com/in/…" value={form.linkedin} onChange={set('linkedin')}/></label>
            <label>Autre<input maxLength={120} placeholder="X, YouTube, site…" value={form.other} onChange={set('other')}/></label>
          </div>
        </fieldset>
        <fieldset><legend>Ce que tu veux tester</legend>
          <div className="ob-chips">{PRODUCTS.map(p=>{const on=products.includes(p);return <button key={p} type="button" role="checkbox" aria-checked={on} className={on?'on':''} onClick={()=>setProducts(on?products.filter(x=>x!==p):[...products,p])}>{on&&<Check size={14}/>}{p}</button>})}</div>
        </fieldset>
        <label>Pourquoi serais-tu un bon bêta-testeur ?
          <textarea required rows={4} maxLength={1200} placeholder="Ce que tu ferais avec Alexandrie, ce que tu attends d’une IA, ton expérience…" value={form.why} onChange={set('why')}/>
          <small>{form.why.trim().length<20?`Encore ${20-form.why.trim().length} caractères minimum`:`${form.why.length} / 1200`}</small>
        </label>
        <label className="beta-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
          <span>J’accepte que ces informations soient utilisées pour me recontacter au sujet du programme bêta. Elles ne sont pas partagées.</span>
        </label>
        {status==='error'&&<p className="beta-error" role="alert">L’envoi n’a pas abouti. Vérifie ta connexion et réessaie.</p>}
        <button className="primary beta-submit" disabled={!valid||status==='sending'}>{status==='sending'?<><Loader2 size={16} className="spin-icon"/>Envoi…</>:<>Envoyer ma candidature<ArrowRight size={16}/></>}</button>
      </form>
    </section>
  </main>;
}
