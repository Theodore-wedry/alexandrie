import {useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent, type MouseEvent, type RefObject} from 'react';
import {ArrowRight, Check, Loader2, WifiOff, X, Zap} from 'lucide-react';
import {Logo} from '../components/Logo';
import {InfinityLoader} from '../components/InfinityLoader';
import {useAccount} from '../lib/account';
import './recruit.css';

/**
 * Recrutement : test de connaissances en IA (/rejoindre), sans compte.
 * Le serveur sert les questions une par une et fait foi pour le chrono : ce module n’affiche que ce qu’il reçoit.
 * Les protections ci-dessous (collage bloqué, signaux enregistrés) sont un frein, pas une garantie :
 * le serveur refuse les réponses hors délai et calcule lui-même l’indice de suspicion.
 */
/** Session gardée dans le navigateur, une par test (IA et trader peuvent coexister). */
let SESSION_KEY='alx-recrutement';
const DRAFT_EVERY=4000;

type Question={index:number,total:number,text:string,remainingMs:number,draft:string,seconds?:number,kind?:'text'|'number'|'choice'|'open',options?:string[]|null,maxLength?:number,pasteAllowed?:boolean};
type State={done:true,firstName:string}|{done:false,question:Question,firstName?:string};
type Signals={pasteAttempts:number,tabSwitches:number,keystrokes:number,maxSingleInsert:number,pastedChars?:number,firstInputMs?:number|null};
type Result={test?:string,status:string,total:number,threshold:number,firstName:string,columns:{graded:boolean,score:number|null}[],graded:number,finalScore:number|null,admitted:boolean|null};
type Saved={token:string,firstName:string,index?:number,text?:string,signals?:Signals};

class RecruitError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}

async function post<T>(path:string,body:unknown):Promise<T>{
  let res:Response;
  try{res=await fetch(`/api/recrutement/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
  catch{throw new RecruitError(0,'network','Connexion perdue.')}
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new RecruitError(res.status,data.code??'',data.error??'Le serveur ne répond pas. Réessaie dans un instant.');
  return data as T;
}

const readSaved=():Saved|null=>{try{const v=JSON.parse(localStorage.getItem(SESSION_KEY)??'null');return v?.token?v:null}catch{return null}};
const writeSaved=(v:Saved|null)=>{try{v?localStorage.setItem(SESSION_KEY,JSON.stringify(v)):localStorage.removeItem(SESSION_KEY)}catch{/* navigation privée */}};

/** Logo centré en haut de chaque écran ; cliquable vers l’accueil seulement sur l’intro. */
function Brand({home}:{home?:()=>void}){
  const mark=<><InfinityLoader size={64} spinKey={1} label="Symbole Alexandrie"/><Logo/></>;
  return <header className="rj-brand">{home?<button onClick={home} aria-label="Retour à l’accueil d’Alexandrie">{mark}</button>:<div>{mark}</div>}</header>;
}

export function RecruitPage({nav,test='ia'}:{nav:(path:string)=>void,test?:'ia'|'trader'}){
  SESSION_KEY=test==='trader'?'alx-recrutement-trader':'alx-recrutement';
  const trader=test==='trader';
  // Lien d’invitation : /recrutement/trader?invite=CODE.
  const invite=useRef(new URLSearchParams(location.search).get('invite')??'');
  // Lien « Test rapide » du panel admin : #test-rapide lance directement un test rapide.
  const autoQuick=useRef(location.hash==='#test-rapide');
  const [screen,setScreen]=useState<'loading'|'starting'|'choice'|'intro'|'form'|'test'|'done'>(()=>autoQuick.current?'starting':readSaved()?'loading':trader?'intro':'choice');
  const [firstName,setFirstName]=useState(()=>readSaved()?.firstName??'');
  const [question,setQuestion]=useState<Question|null>(null);
  const [token,setToken]=useState(()=>readSaved()?.token??'');
  const [resumeError,setResumeError]=useState('');
  const account=useAccount();
  const isAdmin=account.user?.role==='admin';

  useEffect(()=>{
    document.title=trader?'Test trader · Alexandrie':'Rejoindre l’équipe · Alexandrie';
    return()=>{document.title='Alexandrie'};
  },[]);

  const apply=useCallback((s:State,name?:string)=>{
    if(s.done){setScreen('done');if(s.firstName)setFirstName(s.firstName);return}
    setQuestion(s.question);setScreen('test');
    if(name)setFirstName(name);
  },[]);

  /** Test rapide (admin) : repart de zéro, même si un test est déjà en mémoire dans ce navigateur. */
  const quickStart=useCallback(async()=>{
    setResumeError('');
    try{
      const r=await post<State&{token:string,firstName:string}>('start',{quick:true,test});
      writeSaved({token:r.token,firstName:r.firstName});setToken(r.token);apply(r,r.firstName);
    }catch(e){
      const x=e as RecruitError;
      setResumeError(x.status===401||x.status===403?'Connecte-toi avec le compte administrateur pour lancer un test rapide.':x.message);
      setScreen('intro');
    }
  },[apply,test]);

  useEffect(()=>{
    if(screen!=='starting'||!account.ready)return;
    history.replaceState(null,'',location.pathname);
    quickStart();
  },[screen,account.ready,quickStart]);

  // Reprise après une coupure ou un rechargement : le serveur renvoie la question en cours, chrono intact.
  useEffect(()=>{
    if(screen!=='loading')return;
    let stop=false;
    const resume=()=>post<State>('state',{token}).then(s=>!stop&&apply(s)).catch((e:RecruitError)=>{
      if(stop)return;
      if(e.status===401){writeSaved(null);setScreen('intro');return}
      setResumeError(e.message);setTimeout(resume,2500);
    });
    resume();
    return()=>{stop=true};
  },[screen,token,apply]);

  if(screen==='loading'||screen==='starting')return <main className="rj-page"><Brand/><section className="rj-card rj-center">
    {resumeError?<p className="rj-offline"><WifiOff size={15}/>{resumeError} Reconnexion…</p>:<Loader2 className="spinning" size={20}/>}
  </section></main>;

  // Bouton de test rapide : sur tous les écrans sauf pendant un test.
  const quick=isAdmin&&<button className="rj-admin-quick" onClick={quickStart} title="Visible uniquement par l’administrateur"><Zap size={14}/>Test rapide (admin)</button>;

  if(screen==='choice')return <main className="rj-page"><Brand home={()=>nav('/')}/><section className="rj-card">
    <span className="rj-kicker"><i className="green-dot"/>RECRUTEMENT</span>
    <h1>Rejoignez l’équipe<span>.</span></h1>
    <p className="rj-lead">Choisissez le poste visé.</p>
    <div className="rj-choices">
      <button onClick={()=>setScreen('intro')}><b>Test IA</b><span>20 questions · 1 minute par question</span><ArrowRight size={16}/></button>
      <button onClick={()=>nav('/recrutement/trader')}><b>Test trader</b><span>7 questions · environ 9 minutes</span><ArrowRight size={16}/></button>
      <button onClick={()=>nav('/rejoindre/trading')}><b>Pupitre trading</b><span>20 questions · 25 minutes · niveau salle de marché</span><ArrowRight size={16}/></button>
    </div>
  </section></main>;

  if(screen==='intro'&&trader)return <main className="rj-page">{quick}
    <Brand home={()=>nav('/')}/><section className="rj-card">
    <span className="rj-kicker"><i className="green-dot"/>RECRUTEMENT · TRADER</span>
    <h1>Test trader<span>.</span></h1>
    <p className="rj-lead">Poste visé : trader de niveau intermédiaire. Un test court pour mesurer votre niveau réel.</p>
    <ul className="rj-rules">
      <li><b>7 questions</b> : 5 courtes (60 s chacune) et 2 ouvertes (120 s chacune), <b>environ 9 minutes</b>.</li>
      <li>Une question par écran, <b>pas de retour en arrière</b>.</li>
      <li>Le chrono démarre <b>dès l’affichage de la question</b> ; à zéro, on passe automatiquement à la suivante.</li>
      <li><b>Une seule tentative.</b> Votre résultat s’affiche à la fin.</li>
    </ul>
    {resumeError&&<p className="rj-error" role="alert">{resumeError}</p>}
    <button className="primary rj-cta" onClick={()=>setScreen('form')}>Commencer<ArrowRight size={16}/></button>
  </section></main>;

  if(screen==='intro')return <main className="rj-page">{quick}
    <Brand home={()=>nav('/')}/><section className="rj-card">
    <span className="rj-kicker"><i className="green-dot"/>RECRUTEMENT</span>
    <h1>Rejoins l’équipe<span>.</span></h1>
    <p className="rj-lead">Un test court pour voir comment tu raisonnes sur l’IA.</p>
    <ul className="rj-rules">
      <li><b>20 questions</b> sur l’IA, de plus en plus difficiles.</li>
      <li><b>1 minute</b> par question, réponse écrite libre (pas de QCM).</li>
      <li>Copier-coller désactivé, <b>une seule tentative</b>.</li>
      <li>Réponds avec tes mots, même court. On veut voir comment <b>TU</b> penses.</li>
    </ul>
    {resumeError&&<p className="rj-error" role="alert">{resumeError}</p>}
    <button className="primary rj-cta" onClick={()=>setScreen('form')}>Commencer<ArrowRight size={16}/></button>
  </section></main>;

  if(screen==='form')return <main className="rj-page">{quick}<Brand/><CandidateForm test={test} invite={invite.current} onStart={(s,t,name)=>{
    writeSaved({token:t,firstName:name});setToken(t);apply(s,name);
  }}/></main>;

  if(screen==='done')return <main className="rj-page">{quick}<Brand/><Results token={token} firstName={firstName} onRestart={()=>{writeSaved(null);setToken('');setScreen('intro')}}/></main>;

  return <main className="rj-page is-test"><Brand/>{question&&<TestRunner key={question.index} token={token} question={question} onState={s=>apply(s)}/>}</main>;
}

function CandidateForm({onStart,test,invite}:{onStart:(s:State,token:string,firstName:string)=>void,test:'ia'|'trader',invite:string}){
  const v=test==='trader';
  const [form,setForm]=useState({firstName:'',lastName:'',email:'',social:''});
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [already,setAlready]=useState(false);
  const set=(k:keyof typeof form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
  const valid=form.firstName.trim()&&form.lastName.trim()&&/^\S+@\S+\.\S+$/.test(form.email.trim())&&confirm;

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(!valid||busy)return;
    setBusy(true);setError('');
    try{
      const r=await post<State&{token:string,firstName:string}>('start',{...form,confirm,test,invite:invite||undefined});
      onStart(r,r.token,r.firstName);
    }catch(err){
      const x=err as RecruitError;
      if(x.code==='already'||x.code==='already_ip')setAlready(true);else setError(x.message);
      setBusy(false);
    }
  };

  if(already)return <section className="rj-card rj-center rj-done">
    <h1>{v?'Vous avez déjà passé ce test':'Tu as déjà passé le test'}<span>.</span></h1>
    <p className="rj-lead">{v?'Une seule tentative par personne. On revient vers vous rapidement.':'Une seule tentative par personne. On revient vers toi rapidement.'}</p>
  </section>;

  return <section className="rj-card">
    <span className="rj-kicker">AVANT DE COMMENCER</span>
    <h2>{v?'Qui êtes-vous ?':'Qui es-tu ?'}</h2>
    <form className="rj-form" onSubmit={submit}>
      <div className="rj-row">
        <label>Prénom<input required value={form.firstName} onChange={set('firstName')} autoComplete="given-name" maxLength={60}/></label>
        <label>Nom<input required value={form.lastName} onChange={set('lastName')} autoComplete="family-name" maxLength={60}/></label>
      </div>
      <label>Email<input required type="email" inputMode="email" value={form.email} onChange={set('email')} autoComplete="email" maxLength={120}/></label>
      <label>{v?'LinkedIn ou X':'Réseau social'} <small>(facultatif)</small><input value={form.social} onChange={set('social')} maxLength={200} autoCapitalize="none" placeholder={v?'Lien vers votre profil':'Instagram, LinkedIn, X… lien ou @pseudo'}/></label>
      <label className="rj-consent"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/><span>Je confirme répondre seul et sans IA.</span></label>
      {error&&<p className="rj-error" role="alert">{error}</p>}
      <p className="rj-note">{v?'Le chrono démarre dès que vous cliquez. Prévoyez 10 minutes au calme.':'Le chrono démarre dès que tu cliques. Prévois 20 minutes au calme.'}</p>
      <button className="primary rj-cta" disabled={!valid||busy}>{busy?<Loader2 className="spinning" size={16}/>:<>{v?'Commencer':'Lancer le test'}<ArrowRight size={16}/></>}</button>
    </form>
  </section>;
}

/**
 * Résultat : une colonne par question, qui se remplit dès que l’IA a corrigé la réponse,
 * puis le pourcentage final et le verdict (seuil d’admission).
 */
function Results({token,firstName,onRestart}:{token:string,firstName:string,onRestart:()=>void}){
  const [r,setR]=useState<Result|null>(null);
  const [shown,setShown]=useState(0);
  const [error,setError]=useState('');
  const final=r?.admitted!==null&&r?.admitted!==undefined;

  useEffect(()=>{
    let stop=false,t=0;
    const poll=()=>post<Result>('result',{token}).then(x=>{
      if(stop)return;
      setR(x);setError('');
      if(x.admitted===null)t=window.setTimeout(poll,1000);
    }).catch((e:RecruitError)=>{if(!stop){setError(e.status===401?'':e.message);if(e.status!==401)t=window.setTimeout(poll,2000)}});
    poll();
    return()=>{stop=true;clearTimeout(t)};
  },[token]);

  // Pourcentage qui monte au fil des corrections : moyenne des notes déjà reçues, sur toutes les questions.
  const live=r?r.columns.reduce((s,c)=>s+(c.score??0),0)/r.total:0;
  const target=final&&r?.finalScore!==null&&r?.finalScore!==undefined?r.finalScore:live;
  useEffect(()=>{
    let raf=0;
    const step=()=>{setShown(v=>{const d=target-v;return Math.abs(d)<.05?target:v+d*.12});raf=requestAnimationFrame(step)};
    raf=requestAnimationFrame(step);
    return()=>cancelAnimationFrame(raf);
  },[target]);

  if(!r)return <section className="rj-card rj-center">{error?<p className="rj-offline"><WifiOff size={15}/>{error}</p>:<Loader2 className="spinning" size={20}/>}</section>;
  const manual=r.status==='manual_review';
  return <section className="rj-card rj-result">
    <span className="rj-kicker"><i className="green-dot"/>{final?'RÉSULTAT':'CORRECTION EN COURS'}</span>
    <h1>Merci {firstName}<span>.</span></h1>
    <p className="rj-lead">{r.test==='trader'?(final?'Votre score :':`Correction en cours… ${r.graded} / ${r.total}`):final?'Voici ton score :':`L’IA corrige tes réponses… ${r.graded} / ${r.total}`}</p>
    <div className={`rj-score ${final?(r.admitted?'is-in':'is-out'):''}`}>
      <strong>{shown.toLocaleString('fr-FR',{maximumFractionDigits:0})}</strong><span>{r.test==='trader'?'/ 100':'%'}</span>
    </div>
    <div className="rj-columns" role="img" aria-label={`Notes par question : ${r.columns.map((c,i)=>`Q${i+1} ${c.graded?(c.score??'à vérifier'):'en cours'}`).join(', ')}`}
      style={{gridTemplateColumns:`repeat(${r.total},minmax(0,1fr))`}}>
      <i className="rj-threshold" style={{bottom:`${r.threshold}%`}}><span>{r.threshold} %</span></i>
      {r.columns.map((c,i)=><div key={i} className={`rj-col ${c.graded?'is-graded':'is-pending'} ${c.graded&&(c.score??0)>=r.threshold?'is-high':''}`}>
        <b style={{height:c.graded?`${Math.max(c.score??0,2)}%`:undefined}}/>
      </div>)}
    </div>
    <div className="rj-col-labels" style={{gridTemplateColumns:`repeat(${r.total},minmax(0,1fr))`}}>{r.columns.map((_,i)=><span key={i}>{i+1}</span>)}</div>
    {final&&<div className={`rj-verdict ${r.admitted?'is-in':'is-out'}`}>
      {r.admitted?<Check size={18}/>:<X size={18}/>}
      <div>
        {r.test==='trader'?<><strong>{manual?'Une partie de vos réponses sera vérifiée à la main.':r.admitted?'Entretien proposé.':r.status==='discuss'?'Votre profil sera étudié.':'Pas retenu cette fois.'}</strong>
          <span>Entretien à partir de {r.threshold} / 100.</span></>
        :<><strong>{manual?'Une partie de tes réponses sera vérifiée à la main.':r.admitted?'Tu es admis·e.':'Pas admis·e cette fois.'}</strong>
        <span>Il fallait {r.threshold} % pour être admis·e.{manual?'':r.admitted?' Bravo !':''}</span></>}
      </div>
    </div>}
    {final&&<p className="rj-lead rj-after">{r.test==='trader'?'Réponses enregistrées, on revient vers vous.':'On revient vers toi rapidement.'}</p>}
    {final&&r.firstName==='Test'&&<button className="secondary rj-cta" onClick={onRestart}>Refaire un test</button>}
  </section>;
}

function TestRunner({token,question,onState}:{token:string,question:Question,onState:(s:State)=>void}){
  const saved=readSaved();
  // Brouillon local (même question) prioritaire : il peut être plus récent que celui reçu par le serveur.
  const [text,setText]=useState(()=>saved?.index===question.index&&typeof saved.text==='string'?saved.text:question.draft);
  const [left,setLeft]=useState(question.remainingMs);
  const [sending,setSending]=useState(false);
  const [offline,setOffline]=useState(false);
  const deadline=useRef(performance.now()+question.remainingMs);
  const signals=useRef<Signals>(saved?.index===question.index&&saved.signals?saved.signals:{pasteAttempts:0,tabSwitches:0,keystrokes:0,maxSingleInsert:0,pastedChars:0,firstInputMs:null});
  const totalMs=(question.seconds??60)*1000,kind=question.kind??'text',pasteOk=Boolean(question.pasteAllowed);
  // Temps avant la première frappe (ou le premier clic d’un QCM), compté depuis l’affichage.
  const shownAt=useRef(performance.now()-(totalMs-question.remainingMs));
  const firstInput=()=>{if(signals.current.firstInputMs==null)signals.current.firstInputMs=Math.round(performance.now()-shownAt.current)};
  const textRef=useRef(text);
  // Dernier envoi au serveur (texte + signaux) : on renvoie dès que l’un des deux change.
  const snapshot=()=>textRef.current+'\n'+JSON.stringify(signals.current);
  const lastSent=useRef('');
  const submitted=useRef(false);
  const away=useRef(false);
  const area=useRef<HTMLTextAreaElement|HTMLInputElement>(null);
  textRef.current=text;

  const submit=useCallback(async()=>{
    if(submitted.current)return;
    submitted.current=true;setSending(true);
    const body={token,index:question.index,text:textRef.current,signals:signals.current};
    const last=question.index+1===question.total;
    // Dernière question : on passe tout de suite au résultat, qui suit la correction en direct pendant que la réponse part.
    let moved=false;
    if(last)setTimeout(()=>{if(!moved){moved=true;onState({done:true,firstName:''})}},600);
    // En cas de coupure on réessaie : le serveur applique le délai et garde le dernier brouillon reçu à temps.
    for(;;){
      try{
        const s=await post<State>('answer',body);
        const kept=readSaved();if(kept)writeSaved({token:kept.token,firstName:kept.firstName});
        if(!moved){moved=true;onState(s)}
        return;
      }
      catch(e){
        const x=e as RecruitError;
        if(x.status===401){writeSaved(null);location.reload();return}
        setOffline(true);
        await new Promise(r=>setTimeout(r,2000));
      }
    }
  },[token,question.index,onState]);

  // Chrono : calculé sur l’horloge locale à partir du temps restant donné par le serveur.
  useEffect(()=>{
    area.current?.focus();
    const tick=()=>{
      const ms=Math.max(0,deadline.current-performance.now());
      setLeft(ms);
      if(ms<=0)submit();
    };
    tick();
    const t=setInterval(tick,200);
    return()=>clearInterval(t);
  },[submit]);

  // Brouillon envoyé régulièrement : c’est lui qui compte si la connexion coupe avant la fin.
  useEffect(()=>{
    const t=setInterval(()=>{
      const s=readSaved();if(s)writeSaved({...s,index:question.index,text:textRef.current,signals:signals.current});
      const key=snapshot();
      if(submitted.current||key===lastSent.current)return;
      post<{ok:boolean}>('draft',{token,index:question.index,text:textRef.current,signals:signals.current}).then(()=>{lastSent.current=key;setOffline(false)}).catch(()=>setOffline(true));
    },DRAFT_EVERY);
    return()=>clearInterval(t);
  },[token,question.index]);

  // Copier, couper, coller, glisser et menu contextuel bloqués sur toute la page ; sorties d’onglet comptées.
  useEffect(()=>{
    // Test trader : le collage est mesuré, pas bloqué (la copie de la question reste bloquée).
    const block=(e:Event)=>{
      if(pasteOk&&e.type==='paste'){signals.current.pasteAttempts++;signals.current.pastedChars=(signals.current.pastedChars??0)+((e as globalThis.ClipboardEvent).clipboardData?.getData('text').length??0);return}
      e.preventDefault();if(e.type==='paste'||e.type==='drop')signals.current.pasteAttempts++;
    };
    const leave=()=>{if(!away.current){away.current=true;signals.current.tabSwitches++}};
    const back=()=>{away.current=false};
    const vis=()=>document.visibilityState==='hidden'?leave():back();
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault()};
    const events=['paste','copy','cut','drop','dragstart','contextmenu'];
    events.forEach(n=>document.addEventListener(n,block));
    document.addEventListener('visibilitychange',vis);
    window.addEventListener('blur',leave);window.addEventListener('focus',back);
    window.addEventListener('beforeunload',unload);
    const online=()=>setOffline(false);
    window.addEventListener('online',online);
    return()=>{
      window.removeEventListener('online',online);
      events.forEach(n=>document.removeEventListener(n,block));
      document.removeEventListener('visibilitychange',vis);
      window.removeEventListener('blur',leave);window.removeEventListener('focus',back);
      window.removeEventListener('beforeunload',unload);
    };
  },[pasteOk]);

  const onKeyDown=(e:KeyboardEvent<HTMLTextAreaElement|HTMLInputElement>)=>{
    signals.current.keystrokes++;firstInput();
    const k=e.key.toLowerCase();
    if((e.metaKey||e.ctrlKey)&&['c','x'].includes(k))e.preventDefault();
    if(!pasteOk&&(e.metaKey||e.ctrlKey)&&k==='v'){e.preventDefault();signals.current.pasteAttempts++}
    if(!pasteOk&&e.shiftKey&&k==='insert'){e.preventDefault();signals.current.pasteAttempts++}
    if(kind==='number'&&k==='enter'){e.preventDefault();submit()}
    // Cmd/Ctrl + Entrée : valider.
    if((e.metaKey||e.ctrlKey)&&k==='enter'){e.preventDefault();submit()}
  };
  const onBeforeInput=(e:FormEvent<HTMLTextAreaElement|HTMLInputElement>)=>{
    const type=(e.nativeEvent as InputEvent).inputType;
    if(pasteOk&&type==='insertFromPaste')return;
    if(type==='insertFromPaste'||type==='insertFromDrop'||type==='insertFromYank'||type==='insertFromPasteAsQuotation'){e.preventDefault();signals.current.pasteAttempts++}
  };
  const onChange=(value:string)=>{
    const added=value.length-textRef.current.length;
    if(added>signals.current.maxSingleInsert)signals.current.maxSingleInsert=added;
    setText(value);
    const s=readSaved();if(s)writeSaved({...s,index:question.index,text:value,signals:signals.current});
  };
  const stop=(e:ClipboardEvent|DragEvent|MouseEvent)=>e.preventDefault();
  const stopUnlessPaste=(e:ClipboardEvent)=>{if(!pasteOk)e.preventDefault()};

  const seconds=Math.ceil(left/1000);
  const urgent=seconds<=10;
  return <section className="rj-test">
    <div className="rj-progress">
      <span>Question <b>{question.index+1}</b> / {question.total}</span>
      <div className="rj-bar" role="progressbar" aria-valuemin={1} aria-valuemax={question.total} aria-valuenow={question.index+1}><i style={{width:`${(question.index+1)/question.total*100}%`}}/></div>
    </div>
    <div className={`rj-timer ${urgent?'is-urgent':''}`} role="timer" aria-live={urgent?'assertive':'off'} aria-label={`${seconds} secondes restantes`}>
      <strong>{seconds}</strong><span>s</span>
      <div className="rj-timebar"><i style={{width:`${left/totalMs*100}%`}}/></div>
    </div>
    <h1 className="rj-question">{question.text}</h1>
    {kind==='choice'&&question.options?<div className="rj-options" role="radiogroup" aria-label="Réponses possibles">
      {question.options.map((o,i)=>{const l='abcd'[i];return <button key={l} role="radio" aria-checked={text===l} disabled={sending} className={text===l?'is-on':''}
        onClick={()=>{firstInput();onChange(l)}}><b>{l})</b>{o}</button>})}
    </div>
    :kind==='number'?<input ref={area as RefObject<HTMLInputElement>} className="rj-answer rj-number" value={text} disabled={sending} placeholder="Votre réponse" maxLength={question.maxLength??40}
      inputMode="decimal" autoComplete="off" data-1p-ignore="true" data-lpignore="true"
      onChange={e=>onChange(e.target.value)} onKeyDown={onKeyDown} onBeforeInput={onBeforeInput} onPaste={stopUnlessPaste} onCopy={stop} onCut={stop} onDrop={stop} onContextMenu={stop}/>
    :<textarea ref={area as RefObject<HTMLTextAreaElement>} className="rj-answer" value={text} disabled={sending} placeholder={pasteOk?'Votre réponse…':'Ta réponse, avec tes mots…'} maxLength={question.maxLength??5000}
      autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false} data-gramm="false" data-1p-ignore="true" data-lpignore="true"
      onChange={e=>onChange(e.target.value)} onKeyDown={onKeyDown} onBeforeInput={onBeforeInput}
      onPaste={stopUnlessPaste} onCopy={stop} onCut={stop} onDrop={stop} onContextMenu={stop}/>}
    {kind==='open'&&<span className="rj-count">{text.length.toLocaleString('fr-FR')} / {(question.maxLength??1200).toLocaleString('fr-FR')}</span>}
    <div className="rj-actions">
      {sending&&question.index+1===question.total?<span className="rj-hint">Envoi de tes réponses…</span>
        :offline?<span className="rj-offline"><WifiOff size={14}/>{pasteOk?'Connexion instable, vos réponses seront renvoyées.':'Connexion instable, tes réponses seront renvoyées.'}</span>:<span className="rj-hint">Pas de retour en arrière possible.</span>}
      <button className="primary rj-next" onClick={submit} disabled={sending}>{sending?<Loader2 className="spinning" size={16}/>:<>{question.index+1===question.total?'Terminer':'Suivant'}<ArrowRight size={16}/></>}</button>
    </div>
  </section>;
}
