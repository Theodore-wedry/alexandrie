import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowRight, Check, ChevronLeft, Loader2, WifiOff, X} from 'lucide-react';
import {Logo} from '../components/Logo';
import {InfinityLoader} from '../components/InfinityLoader';
import {THEMES, type TradingTheme} from '../lib/recruitment/trading-grades';
import './recruit.css';
import './trading-results.css';

/**
 * « Pupitre trading » (/rejoindre/trading) : 20 QCM corrigés côté serveur, chrono global de 25 minutes.
 * Le navigateur ne reçoit jamais la bonne réponse avant la fin du test : les écrans d’accueil et de question
 * réutilisent le style de /rejoindre (rj-*, voir recruit.css) ; seule la page de résultats a sa propre mise en page
 * plein écran (trading-results.css).
 */
const SESSION_KEY='alx-trading';

type Question={index:number,theme:TradingTheme,text:string,options:string[]};
type StartPayload={attemptId:string,totalSeconds:number,startedAt:number,deadlineAt:number,questions:Question[]};
type ResultDetail={index:number,theme:TradingTheme,text:string,options:string[],chosen:number|null,correctIndex:number,correct:boolean,explanation:string};
type Done={done:true,attemptId:string,globalPct:number,themePct:Record<TradingTheme,number>,elite:number,admitted:boolean,grade:'A'|'B'|null,className:string|null,retestInDays:number|null,candidacySent:boolean,detail:ResultDetail[]};
type Result=Done|{done:false};
type Saved={attemptId:string,email:string,questions:Question[],totalSeconds:number,deadlineAt:number,answers:(number|null)[],index:number};

class TradingError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}

async function call<T>(path:string,method:'GET'|'POST',body?:unknown):Promise<T>{
  let res:Response;
  try{res=await fetch(`/api/recrutement/trading/${path}`,method==='GET'?undefined:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
  catch{throw new TradingError(0,'network','Connexion perdue.')}
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new TradingError(res.status,data.code??'',data.error??'Le serveur ne répond pas. Réessaie dans un instant.');
  return data as T;
}

const readSaved=():Saved|null=>{try{const v=JSON.parse(sessionStorage.getItem(SESSION_KEY)??'null');return v?.attemptId?v:null}catch{return null}};
const writeSaved=(v:Saved|null)=>{try{v?sessionStorage.setItem(SESSION_KEY,JSON.stringify(v)):sessionStorage.removeItem(SESSION_KEY)}catch{/* navigation privée */}};

/** Ajoute `noindex` tant que la page de résultats (partageable par lien) est affichée. */
function useNoIndex(active:boolean){
  useEffect(()=>{
    if(!active)return;
    const meta=document.createElement('meta');meta.name='robots';meta.content='noindex';
    document.head.appendChild(meta);
    return()=>meta.remove();
  },[active]);
}

function Brand({home}:{home?:()=>void}){
  const mark=<><InfinityLoader size={64} spinKey={1} label="Symbole Alexandrie"/><Logo/></>;
  return <header className="rj-brand">{home?<button onClick={home} aria-label="Retour à l’accueil d’Alexandrie">{mark}</button>:<div>{mark}</div>}</header>;
}

export function TradingTestPage({nav}:{nav:(path:string)=>void}){
  const sharedId=useRef(new URLSearchParams(location.search).get('resultat')??'');
  const [screen,setScreen]=useState<'intro'|'form'|'test'|'sending'|'result'|'loading'>(()=>sharedId.current?'loading':readSaved()?'test':'intro');
  const [question,setQuestion]=useState<Saved|null>(()=>readSaved());
  const [result,setResult]=useState<Done|null>(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    document.title='Pupitre trading · Alexandrie';
    return()=>{document.title='Alexandrie'};
  },[]);

  useEffect(()=>{
    if(screen!=='loading'||!sharedId.current)return;
    call<Result>(`resultat?id=${encodeURIComponent(sharedId.current)}`,'GET').then(r=>{
      if(r.done){setResult(r);setScreen('result')}else setScreen('intro');
    }).catch(e=>{setError((e as TradingError).message);setScreen('intro')});
  },[screen]);

  if(screen==='loading')return <main className="rj-page"><Brand/><section className="rj-card rj-center"><Loader2 className="spinning" size={20}/></section></main>;

  if(screen==='intro')return <main className="rj-page"><Brand home={()=>nav('/')}/><section className="rj-card">
    <span className="rj-kicker"><i className="green-dot"/>RECRUTEMENT · PUPITRE TRADING</span>
    <h1>Pupitre trading<span>.</span></h1>
    <p className="rj-lead">Un test de niveau salle de marché, pour un poste de trader ou d’analyste quantitatif.</p>
    <ul className="rj-rules">
      <li><b>20 questions</b> à choix unique, sur 5 thèmes : {THEMES.map(t=>t.label).join(', ')}.</li>
      <li>Difficulté croissante par palier de 5 questions.</li>
      <li><b>25 minutes au total</b>, chrono visible, non pausable.</li>
      <li>Vous pouvez revenir en arrière tant que vous n’avez pas validé. <b>Une seule tentative.</b></li>
    </ul>
    {error&&<p className="rj-error" role="alert">{error}</p>}
    <button className="primary rj-cta" onClick={()=>setScreen('form')}>Commencer<ArrowRight size={16}/></button>
  </section></main>;

  if(screen==='form')return <main className="rj-page"><Brand/><EmailForm onStart={s=>{
    writeSaved(s);setQuestion(s);setScreen('test');
  }} onError={setError} error={error}/></main>;

  if(screen==='test'&&question)return <main className="rj-page is-test"><Brand/>
    <TestRunner saved={question} onChange={s=>{writeSaved(s);setQuestion(s)}} onSubmitting={()=>setScreen('sending')}
      onDone={r=>{writeSaved(null);setResult(r);setScreen('result')}} onError={e=>{writeSaved(null);setError(e);setScreen('intro')}}/>
  </main>;

  if(screen==='sending')return <main className="rj-page"><Brand/><section className="rj-card rj-center"><Loader2 className="spinning" size={20}/><p className="rj-lead">Envoi de vos réponses…</p></section></main>;

  if(screen==='result'&&result)return <TradingResults result={result} onHome={()=>{nav('/')}}/>;

  return null;
}

function EmailForm({onStart,onError,error}:{onStart:(s:Saved)=>void,onError:(e:string)=>void,error:string}){
  const [email,setEmail]=useState('');
  const [busy,setBusy]=useState(false);
  const [already,setAlready]=useState('');
  const valid=/^\S+@\S+\.\S+$/.test(email.trim());

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!valid||busy)return;
    setBusy(true);onError('');setAlready('');
    try{
      const r=await call<StartPayload>('debut','POST',{email:email.trim()});
      onStart({attemptId:r.attemptId,email:email.trim(),questions:r.questions,totalSeconds:r.totalSeconds,deadlineAt:r.deadlineAt,answers:r.questions.map(()=>null),index:0});
    }catch(err){
      const x=err as TradingError;
      if(x.status===409)setAlready(x.message);else onError(x.message);
      setBusy(false);
    }
  };

  if(already)return <section className="rj-card rj-center rj-done">
    <h1>Déjà inscrit<span>.</span></h1>
    <p className="rj-lead">{already}</p>
  </section>;

  return <section className="rj-card">
    <span className="rj-kicker">AVANT DE COMMENCER</span>
    <h2>Votre adresse e-mail</h2>
    <form className="rj-form" onSubmit={submit}>
      <label>Email<input required type="email" inputMode="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" maxLength={120}/></label>
      {error&&<p className="rj-error" role="alert">{error}</p>}
      <p className="rj-note">Le chrono démarre dès que vous cliquez. Prévoyez 25 minutes au calme.</p>
      <button className="primary rj-cta" disabled={!valid||busy}>{busy?<Loader2 className="spinning" size={16}/>:<>Commencer<ArrowRight size={16}/></>}</button>
    </form>
  </section>;
}

function TestRunner({saved,onChange,onSubmitting,onDone,onError}:{
  saved:Saved,onChange:(s:Saved)=>void,onSubmitting:()=>void,onDone:(r:Done)=>void,onError:(e:string)=>void,
}){
  const [index,setIndex]=useState(saved.index);
  const [answers,setAnswers]=useState(saved.answers);
  const [left,setLeft]=useState(Math.max(0,saved.deadlineAt-Date.now()));
  const [offline,setOffline]=useState(false);
  const submitted=useRef(false);
  const savedRef=useRef(saved);
  savedRef.current=saved;

  const submit=useCallback(async(finalAnswers:(number|null)[])=>{
    if(submitted.current)return;
    submitted.current=true;onSubmitting();
    for(;;){
      try{
        const r=await call<Result>('reponses','POST',{attemptId:savedRef.current.attemptId,answers:finalAnswers});
        if(r.done){onDone(r);return}
        onError('Ce test a déjà été soumis.');return;
      }catch(e){
        const x=e as TradingError;
        if(x.status===410){onError(x.message);return}
        setOffline(true);
        await new Promise(r=>setTimeout(r,2000));
      }
    }
  },[onDone,onError,onSubmitting]);

  useEffect(()=>{
    const tick=()=>{
      const ms=Math.max(0,savedRef.current.deadlineAt-Date.now());
      setLeft(ms);
      if(ms<=0)submit(savedRef.current.answers);
    };
    tick();
    const t=setInterval(tick,250);
    return()=>clearInterval(t);
  },[submit]);

  const choose=(optionIndex:number)=>{
    const next=[...answers];next[index]=optionIndex;
    setAnswers(next);
    onChange({...saved,answers:next,index});
  };
  const go=(next:number)=>{
    setIndex(next);
    onChange({...saved,answers,index:next});
  };

  const total=saved.questions.length,q=saved.questions[index];
  const seconds=Math.ceil(left/1000);
  const urgent=seconds<=60;
  const last=index+1===total;

  return <section className="rj-test">
    <div className="rj-progress">
      <span>Question <b>{index+1}</b> / {total} <small className="tt-theme-chip">{THEMES.find(t=>t.id===q.theme)?.label}</small></span>
      <div className="rj-bar" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index+1}><i style={{width:`${(index+1)/total*100}%`}}/></div>
    </div>
    <div className={`rj-timer ${urgent?'is-urgent':''}`} role="timer" aria-live={urgent?'assertive':'off'} aria-label={`${Math.floor(seconds/60)} minutes ${seconds%60} secondes restantes`}>
      <strong>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</strong>
      <div className="rj-timebar"><i style={{width:`${left/(saved.totalSeconds*1000)*100}%`}}/></div>
    </div>
    <h1 className="rj-question">{q.text}</h1>
    <div className="rj-options" role="radiogroup" aria-label="Réponses possibles">
      {q.options.map((o,i)=>{const l='abcd'[i];return <button key={l} role="radio" aria-checked={answers[index]===i} className={answers[index]===i?'is-on':''}
        onClick={()=>choose(i)}><b>{l})</b>{o}</button>})}
    </div>
    <div className="rj-actions">
      <button className="secondary rj-next" onClick={()=>go(index-1)} disabled={index===0}><ChevronLeft size={16}/>Précédent</button>
      {offline&&<span className="rj-offline"><WifiOff size={14}/>Connexion instable, vos réponses seront renvoyées.</span>}
      {last
        ?<button className="primary rj-next" onClick={()=>submit(answers)}>Valider le test<Check size={16}/></button>
        :<button className="primary rj-next" onClick={()=>go(index+1)}>Suivant<ArrowRight size={16}/></button>}
    </div>
  </section>;
}

function TradingResults({result,onHome}:{result:Done,onHome:()=>void}){
  useNoIndex(true);
  const [shown,setShown]=useState(0);
  const [showDetail,setShowDetail]=useState(false);
  const [candidacy,setCandidacy]=useState<'idle'|'form'|'sending'|'sent'>(result.candidacySent?'sent':'idle');

  useEffect(()=>{
    let raf=0;
    const step=()=>{setShown(v=>{const d=result.globalPct-v;return Math.abs(d)<.3?result.globalPct:v+d*.14});raf=requestAnimationFrame(step)};
    raf=requestAnimationFrame(step);
    return()=>cancelAnimationFrame(raf);
  },[result.globalPct]);

  const toneOf=(pct:number)=>pct>=70?'is-good':pct>=40?'is-mid':'is-bad';

  return <main className="tt-page">
    <header className="rj-brand"><InfinityLoader size={48} spinKey={1} label="Symbole Alexandrie"/><Logo/></header>
    <div className="tt-result">
      <div className="tt-band">
        <div className="tt-global">
          <strong>{Math.round(shown)}</strong><span>%</span>
        </div>
        <div className="tt-themes">
          {THEMES.map(t=>{const pct=result.themePct[t.id];return <div key={t.id} className="tt-theme">
            <span className="tt-theme-label">{t.label}</span>
            <div className="tt-theme-bar"><i className={toneOf(pct)} style={{width:`${pct}%`}}/></div>
            <span className="tt-theme-pct">{pct} %</span>
          </div>})}
        </div>
      </div>

      <div className={`tt-verdict ${result.admitted?'is-in':'is-out'}`}>
        {result.admitted?<Check size={20}/>:<X size={20}/>}
        <div>
          <h1>{result.admitted?'Vous êtes admis':'Vous n’êtes pas admis'}<span>.</span></h1>
          {result.admitted?<p>{result.className}</p>:<p>{result.retestInDays?`Vous pourrez repasser le test dans ${result.retestInDays} jour${result.retestInDays>1?'s':''}.`:'Vous pourrez bientôt repasser le test.'}</p>}
        </div>
      </div>

      {result.admitted&&candidacy!=='sent'&&(candidacy==='idle'
        ?<button className="primary rj-cta tt-join" onClick={()=>setCandidacy('form')}>Rejoindre l’équipe<ArrowRight size={16}/></button>
        :<CandidacyForm attemptId={result.attemptId} onSending={()=>setCandidacy('sending')} onSent={()=>setCandidacy('sent')} onCancel={()=>setCandidacy('idle')}/>)}
      {candidacy==='sent'&&<p className="rj-lead tt-join">Candidature enregistrée. On revient vers vous rapidement.</p>}

      <button className="secondary tt-detail-toggle" onClick={()=>setShowDetail(v=>!v)}>{showDetail?'Masquer le détail':'Voir le détail des 20 questions'}</button>
      {showDetail&&<ol className="tt-detail">
        {result.detail.map(d=><li key={d.index} className={d.correct?'is-correct':'is-wrong'}>
          <p className="tt-detail-q">{d.index+1}. {d.text}</p>
          <p className="tt-detail-a">Votre réponse : {d.chosen===null?'—':d.options[d.chosen]}</p>
          {!d.correct&&<p className="tt-detail-correct">Bonne réponse : {d.options[d.correctIndex]}</p>}
          <p className="tt-detail-explain">{d.explanation}</p>
        </li>)}
      </ol>}
      <button className="secondary tt-home" onClick={onHome}>Retour à Alexandrie</button>
    </div>
  </main>;
}

function CandidacyForm({attemptId,onSending,onSent,onCancel}:{attemptId:string,onSending:()=>void,onSent:()=>void,onCancel:()=>void}){
  const [form,setForm]=useState({firstName:'',lastName:'',email:'',link:'',note:''});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const set=(k:keyof typeof form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
  const valid=form.firstName.trim()&&form.lastName.trim()&&/^\S+@\S+\.\S+$/.test(form.email.trim());

  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!valid||busy)return;
    setBusy(true);onSending();setError('');
    try{await call('candidature','POST',{attemptId,...form});onSent()}
    catch(err){setError((err as TradingError).message);setBusy(false)}
  };

  return <form className="rj-form tt-candidacy" onSubmit={submit}>
    <div className="rj-row">
      <label>Prénom<input required value={form.firstName} onChange={set('firstName')} maxLength={60}/></label>
      <label>Nom<input required value={form.lastName} onChange={set('lastName')} maxLength={60}/></label>
    </div>
    <label>Email<input required type="email" value={form.email} onChange={set('email')} maxLength={120}/></label>
    <label>LinkedIn ou GitHub <small>(facultatif)</small><input value={form.link} onChange={set('link')} maxLength={300}/></label>
    <label>Une phrase sur vous <small>(facultatif)</small><input value={form.note} onChange={set('note')} maxLength={600}/></label>
    {error&&<p className="rj-error" role="alert">{error}</p>}
    <div className="rj-actions">
      <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Annuler</button>
      <button className="primary rj-cta" disabled={!valid||busy}>{busy?<Loader2 className="spinning" size={16}/>:<>Envoyer<ArrowRight size={16}/></>}</button>
    </div>
  </form>;
}
