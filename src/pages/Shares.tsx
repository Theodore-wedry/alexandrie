import {useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {ArrowDown, ArrowRight, Check, Cpu, Gauge, Lock, Rocket, X} from 'lucide-react';
import {Logo} from '../components/Logo';
import {InfinityLoader} from '../components/InfinityLoader';
import {ConfirmModal} from '../components/Modal';
import {useAccount} from '../lib/account';
import {GOAL_LABEL, PRICE_STEP_CENTS, TOTAL_SHARES, euros, orderCents} from '../lib/shares/config';
import {TIERS, tierOf} from '../lib/shares/tiers';
import {RETURN_KEY} from './Signup';
import './shares.css';

/**
 * Actions Alexandrie (/actionnaires) : page privée, sur invitation, pour réserver des actions SANS ENGAGEMENT.
 * Aucun paiement : la société n’existe pas encore. Tout est calculé par le serveur (prix, plafond, accès) ;
 * la page n’affiche qu’une estimation avant l’envoi. Pas de lien depuis le reste du site, pas d’indexation.
 */
type Point={at:number,taken:number,priceCents:number};
type State={total:number,taken:number,remaining:number,raisedCents:number,goalCents:number,priceCents:number,firstPriceCents:number,
  history:Point[],feed:{firstName:string,qty:number,at:number}[],mine:{qty:number,amountCents:number,createdAt:number}|null};
type Screen={kind:'loading'}|{kind:'private',reason:'auth'|'invite'|'invalid'}|{kind:'error',message:string}|{kind:'ready',state:State};

const CREATOR='Créé par Théodore Wedrychowski';
const POLL_MS=5000;

class ShareError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}
async function call(method:string,path:string,body?:unknown):Promise<State>{
  const res=await fetch(`/api/shares/${path}`,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new ShareError(res.status,data.code??'',data.error??'Le serveur ne répond pas. Réessaie dans un instant.');
  return data as State;
}

const plural=(n:number,word:string)=>`${n.toLocaleString('fr-FR')} ${word}${n>1?'s':''}`;
function ago(at:number,now:number){
  const s=Math.max(0,Math.round((now-at)/1000));
  if(s<60)return 'à l’instant';
  const m=Math.round(s/60);if(m<60)return `il y a ${m} min`;
  const h=Math.round(m/60);if(h<24)return `il y a ${h} h`;
  return `il y a ${plural(Math.round(h/24),'jour')}`;
}
const dateTime=(at:number)=>new Date(at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

/** Pas de référencement : balise posée tant que la page est ouverte (le serveur ne la sert qu’aux invités, de toute façon). */
function useNoIndex(){
  useEffect(()=>{
    const meta=document.createElement('meta');meta.name='robots';meta.content='noindex, nofollow';
    document.head.appendChild(meta);const title=document.title;document.title='Actions Alexandrie · vente privée';
    return()=>{meta.remove();document.title=title};
  },[]);
}

/** En-tête : le symbole officiel qui tourne (le loader signature de l’app), le mot-symbole et la signature. */
function Brand(){
  return <header className="sh-brand">
    <InfinityLoader size={88} rest={3.4} label="Symbole Alexandrie"/>
    <Logo/>
    <small>{CREATOR}</small>
  </header>;
}

export function SharesPage({nav}:{nav:(path:string)=>void}){
  useNoIndex();
  const account=useAccount();
  const [screen,setScreen]=useState<Screen>({kind:'loading'});
  const invite=useMemo(()=>new URLSearchParams(location.search).get('invite')?.trim()??'',[]);

  const fail=useCallback((e:unknown)=>{
    if(e instanceof ShareError&&e.status===401)return setScreen({kind:'private',reason:'auth'});
    if(e instanceof ShareError&&e.code==='invite_required')return setScreen({kind:'private',reason:'invite'});
    if(e instanceof ShareError&&e.code==='invite_invalid')return setScreen({kind:'private',reason:'invalid'});
    setScreen({kind:'error',message:e instanceof Error?e.message:'Le serveur ne répond pas.'});
  },[]);

  useEffect(()=>{
    if(!account.ready)return;
    if(!account.user){setScreen({kind:'private',reason:'auth'});return}
    let live=true;
    (async()=>{
      try{
        // Lien d’invitation : le code est lié au compte, puis retiré de l’adresse affichée.
        const state=invite?await call('POST','join',{code:invite}):await call('GET','state');
        if(invite)history.replaceState({},'','/actionnaires');
        if(live)setScreen({kind:'ready',state});
      }catch(e){if(live)fail(e)}
    })();
    return()=>{live=false};
  },[account.ready,account.user,invite,fail]);

  // « En direct » : relecture toutes les 5 s quand l’onglet est visible (aucune bibliothèque temps réel côté serveur).
  const ready=screen.kind==='ready';
  useEffect(()=>{
    if(!ready)return;
    const tick=()=>{if(document.visibilityState==='visible')call('GET','state').then(state=>setScreen({kind:'ready',state}),()=>undefined)};
    const id=setInterval(tick,POLL_MS);document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick)};
  },[ready]);

  if(screen.kind==='loading'||!account.ready)return <main className="sh-page sh-center-page"><Brand/><span className="sh-small sh-muted">Chargement…</span></main>;
  if(screen.kind==='error')return <main className="sh-page sh-center-page"><Brand/><p className="sh-lead">{screen.message}</p><button className="secondary sh-pill" onClick={()=>location.reload()}>Réessayer</button></main>;
  if(screen.kind==='private')return <Private reason={screen.reason} nav={nav} invite={invite}/>;
  return <Ready state={screen.state} setState={state=>setScreen({kind:'ready',state})}/>;
}

/** Sans invitation (ou sans session) : la page ne montre rien des chiffres. */
function Private({reason,nav,invite}:{reason:'auth'|'invite'|'invalid',nav:(p:string)=>void,invite:string}){
  const go=(path:string)=>{try{sessionStorage.setItem(RETURN_KEY,invite?`/actionnaires?invite=${encodeURIComponent(invite)}`:'/actionnaires')}catch{/* navigation privée */}nav(path)};
  return <main className="sh-page sh-center-page">
    <Brand/>
    <section className="sh-private">
      <span className="sh-pill-tag"><Lock size={12}/>Vente privée · sur invitation</span>
      <h1>Vente privée réservée aux invités.</h1>
      <p className="sh-lead">{reason==='auth'?(invite?'Connecte-toi (ou crée ton compte) pour ouvrir ton invitation.':'Connecte-toi avec le compte qui a reçu l’invitation.')
        :reason==='invalid'?'Ce lien d’invitation n’est pas valable : il a déjà servi, ou il est réservé à une autre adresse.'
        :'Ce compte n’a pas d’invitation. Ouvre le lien que tu as reçu, ou connecte-toi avec l’adresse invitée.'}</p>
      {reason==='auth'?<div className="sh-actions">
        <button className="primary sh-pill" onClick={()=>go('/connexion')}>Se connecter<ArrowRight size={16}/></button>
        <button className="secondary sh-pill" onClick={()=>go('/inscription')}>Créer un compte</button>
      </div>:<div className="sh-actions"><button className="secondary sh-pill" onClick={()=>nav('/chat')}>Retour à Alexandrie</button></div>}
    </section>
  </main>;
}

function Ready({state,setState}:{state:State,setState:(s:State)=>void}){
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),30_000);return()=>clearInterval(id)},[]);
  const soldOut=state.remaining===0;
  const pct=Math.min(100,state.raisedCents/state.goalCents*100);
  const change=state.priceCents-state.firstPriceCents;
  const scrollTo=()=>document.getElementById('reserver')?.scrollIntoView({behavior:'smooth',block:'start'});

  return <main className="sh-page">
    <Brand/>

    <section className="sh-hero">
      <span className="sh-pill-tag"><i className="live-dot"/>Vente privée · sur invitation</span>
      <h1>Deviens actionnaire d’Alexandrie<span>.</span></h1>
      <p className="sh-lead">L’avenir de l’IA. Réserve tes actions Alexandrie avant tout le monde, sans engagement.</p>
      <div className="sh-actions">
        <button className="primary sh-pill" onClick={scrollTo}>{state.mine?'Voir ma réservation':'Réserver mes actions'}<ArrowDown size={16}/></button>
      </div>
      <small className="sh-note">Aucun paiement n’est demandé · annulable à tout moment</small>
    </section>

    <section className="sh-grid">
      <article className="sh-card sh-price">
        <header>
          <div><span className="sh-label">Prix de la prochaine action</span>
            <strong key={state.priceCents} className="sh-big sh-tick">{euros(state.priceCents)}</strong>
            {change>0?<span className="sh-up">+{euros(change)} depuis la première action</span>:<span className="sh-muted sh-small">Prix de départ</span>}
          </div>
          <span className="sh-live"><i className="live-dot"/>En direct</span>
        </header>
        <PriceChart history={state.history} current={state.priceCents} first={state.firstPriceCents} now={now}/>
        <p className="sh-small sh-muted">Le prix monte d’un peu plus d’un centime toutes les 70 actions réservées ({(PRICE_STEP_CENTS).toLocaleString('fr-FR')} centime par action), de {euros(state.firstPriceCents)} pour la première à {euros(orderCents(TOTAL_SHARES-1,1))} pour la dernière. Chaque réservation garde le prix du moment où elle est faite.</p>
      </article>

      <div className="sh-side">
        <article className="sh-card sh-raise">
          {soldOut?<p className="sh-sold"><Check size={18}/>Toutes les actions ont été réservées. Merci.</p>:<>
            <p className="sh-raise-amount"><strong key={state.raisedCents} className="sh-tick">{euros(state.raisedCents)}</strong> réservés sur {GOAL_LABEL}</p>
            <div className="sh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Montant réservé"><i style={{width:`${pct}%`}}/></div>
            <p className="sh-small sh-muted">Il reste <b>{state.remaining.toLocaleString('fr-FR')}</b> actions sur {state.total.toLocaleString('fr-FR')}</p>
          </>}
          {soldOut&&<div className="sh-bar is-full"><i style={{width:'100%'}}/></div>}
        </article>
        <article className="sh-card sh-feed">
          <h2>Dernières réservations</h2>
          {state.feed.length?<ul>{state.feed.map(f=><li key={`${f.at}-${f.firstName}`}><span className="sh-avatar">{f.firstName[0]}</span><span><b>{f.firstName}</b> a réservé {plural(f.qty,'action')}</span><time>{ago(f.at,now)}</time></li>)}</ul>
            :<p className="sh-small sh-muted">Personne n’a encore réservé. Tu peux être le premier.</p>}
        </article>
      </div>
    </section>

    <Reserve state={state} setState={setState}/>

    <section className="sh-section">
      <h2 className="sh-title">Pourquoi on lève</h2>
      <div className="sh-why">
        <article className="sh-card"><Cpu size={20}/><h3>Plus de puissance</h3><p>Financer la puissance de calcul, serveurs et accès aux modèles, pour qu’Alexandrie réponde plus vite, à plus de monde.</p></article>
        <article className="sh-card"><Gauge size={20}/><h3>Nos propres modèles</h3><p>Préparer, à terme, l’entraînement de modèles conçus par Alexandrie.</p></article>
        <article className="sh-card"><Rocket size={20}/><h3>Aller plus vite</h3><p>Sortir plus vite OpenMind, QuantX et Lux.</p></article>
      </div>
    </section>

    <section className="sh-section">
      <h2 className="sh-title">Ce que tu débloques</h2>
      <p className="sh-lead sh-sub">Les paliers se cumulent. Ils seront activés à la création de la société, après ta souscription.</p>
      <Tiers qty={state.mine?.qty??0}/>
    </section>

    <section className="sh-legal">
      <p>Vente privée réservée aux personnes invitées. La société Alexandrie est en cours de création : les réservations n’engagent à rien et aucun paiement n’est demandé pour l’instant. Le prix affiché est un prix par palier fixé à l’avance, pas un cours de bourse. Investir dans une jeune entreprise comporte un risque de perte totale du capital.</p>
    </section>

    <footer className="sh-footer"><Logo symbol/><Logo/><small>{CREATOR}</small></footer>
  </main>;
}

function Tiers({qty}:{qty:number}){
  const mine=tierOf(qty);
  return <div className="sh-tiers">{TIERS.map((t,i)=>{
    const reached=qty>=t.min,current=mine===t;
    return <article key={t.min} className={`sh-card sh-tier ${reached?'is-reached':''} ${current?'is-current':''}`}>
      <header><strong>{t.title}</strong>{current?<span className="sh-pill-tag is-on">Ton palier</span>:reached?<Check size={16}/>:null}</header>
      {i>0&&<span className="sh-small sh-muted">Tout ce qui précède, plus :</span>}
      <ul>{t.perks.map(p=><li key={p}>{p}</li>)}</ul>
      <span className="sh-small sh-muted">Débloqué à l’ouverture de la vente</span>
    </article>})}</div>;
}

const SHORTCUTS=[1,10,50,100];
function Reserve({state,setState}:{state:State,setState:(s:State)=>void}){
  const [qty,setQty]=useState(10);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const max=state.remaining;
  const n=Math.min(Math.max(1,Math.floor(qty)||1),Math.max(1,max));
  const estimate=orderCents(state.taken,n);
  const tier=tierOf(n);

  const submit=async()=>{
    setBusy(true);setError('');
    try{setState(await call('POST','intent',{qty:n}));setDone(true)}
    catch(e){setError(e instanceof Error?e.message:'Le serveur ne répond pas.')}
    finally{setBusy(false)}
  };
  const cancel=async()=>{
    try{setState(await call('DELETE','intent'));setDone(false)}
    catch(e){setError(e instanceof Error?e.message:'Le serveur ne répond pas.')}
  };

  if(state.mine)return <section id="reserver" className="sh-card sh-reserve is-mine">
    <span className="sh-label">Ta réservation</span>
    <p className="sh-mine"><strong>{plural(state.mine.qty,'action')}</strong> · <span className="sh-amount">{euros(state.mine.amountCents)}</span></p>
    <p className="sh-small sh-muted">{done?'C’est noté. ':''}Prix figé le {dateTime(state.mine.createdAt)}. On te prévient dès l’ouverture de la vente{tierOf(state.mine.qty)?<> : tu débloqueras le palier <b>{tierOf(state.mine.qty)!.title}</b></>:''}.</p>
    <div className="sh-actions is-left"><button className="secondary sh-pill" onClick={()=>setConfirm(true)}><X size={15}/>Annuler ma réservation</button></div>
    {error&&<p className="sh-error">{error}</p>}
    {confirm&&<ConfirmModal danger title="Annuler ta réservation ?" body={`Tes ${state.mine.qty} actions repartent en vente. Si tu réserves à nouveau, ce sera au prix du moment.`} confirm="Annuler la réservation" onConfirm={cancel} onClose={()=>setConfirm(false)}/>}
  </section>;

  if(!max)return null;
  return <section id="reserver" className="sh-card sh-reserve">
    <div>
      <span className="sh-label">Réserver mes actions</span>
      <h2>Combien d’actions veux‑tu ?</h2>
      <div className="sh-qty">
        <button className="secondary sh-step" aria-label="Une action de moins" onClick={()=>setQty(Math.max(1,n-1))} disabled={n<=1}>−</button>
        <input type="number" inputMode="numeric" min={1} max={max} value={qty||''} aria-label="Nombre d’actions" onChange={e=>setQty(Number(e.target.value))} onBlur={()=>setQty(n)}/>
        <button className="secondary sh-step" aria-label="Une action de plus" onClick={()=>setQty(Math.min(max,n+1))} disabled={n>=max}>+</button>
      </div>
      <div className="sh-shortcuts">{SHORTCUTS.filter(s=>s<=max).map(s=><button key={s} className={`sh-chip ${n===s?'is-on':''}`} aria-pressed={n===s} onClick={()=>setQty(s)}>{s}</button>)}</div>
    </div>
    <div className="sh-summary">
      <dl>
        <div><dt>Total estimé</dt><dd className="sh-amount">{euros(estimate)}</dd></div>
        <div><dt>Prix moyen</dt><dd>{euros(Math.round(estimate/n))} l’action</dd></div>
        <div><dt>Palier</dt><dd>{tier?tier.title:'—'}</dd></div>
      </dl>
      <button className="primary sh-pill sh-submit" onClick={submit} disabled={busy}>{busy?<InfinityLoader size={20} label="Réservation en cours"/>:null}Réserver {plural(n,'action')}</button>
      <small className="sh-muted">Sans engagement, aucun paiement. Le montant exact est calculé par le serveur au moment de l’envoi.</small>
      {error&&<p className="sh-error">{error}</p>}
    </div>
  </section>;
}

/** Courbe du prix (en escalier : il ne change qu’à chaque réservation), réticule au survol ou au doigt. */
function PriceChart({history,current,first,now}:{history:Point[],current:number,first:number,now:number}){
  const ref=useRef<SVGSVGElement>(null);
  const box=useRef<HTMLDivElement>(null);
  const [hover,setHover]=useState<number|null>(null);
  // Largeur réelle du cadre : textes et points gardent leur taille, sans étirement.
  const [W,setW]=useState(640);
  useEffect(()=>{const el=box.current;if(!el)return;const ro=new ResizeObserver(([e])=>setW(Math.max(260,Math.round(e.contentRect.width))));ro.observe(el);return()=>ro.disconnect()},[]);
  const H=W<520?180:230,P={l:2,r:56,t:16,b:16};
  const points=useMemo(()=>{
    const start=history.length?Math.min(history[0].at,now)-Math.max(3_600_000,(now-history[0].at)*.08):now-86_400_000;
    return [{at:start,priceCents:first},...history.map(h=>({at:h.at,priceCents:h.priceCents})),{at:now,priceCents:current}];
  },[history,current,first,now]);
  const t0=points[0].at,t1=Math.max(points[points.length-1].at,t0+1);
  const lo=Math.min(...points.map(p=>p.priceCents),first),hi=Math.max(...points.map(p=>p.priceCents),first+2);
  const x=(t:number)=>P.l+(t-t0)/(t1-t0)*(W-P.l-P.r);
  const y=(c:number)=>P.t+(1-(c-lo)/(hi-lo))*(H-P.t-P.b);
  const line=points.map((p,i)=>i?`H${x(p.at).toFixed(1)}V${y(p.priceCents).toFixed(1)}`:`M${x(p.at).toFixed(1)},${y(p.priceCents).toFixed(1)}`).join('');
  const area=`${line}V${H-P.b}H${P.l}Z`;
  const ticks=[lo,(lo+hi)/2,hi];

  const move=(e:ReactPointerEvent<SVGSVGElement>)=>{
    const r=ref.current!.getBoundingClientRect(),t=t0+((e.clientX-r.left)/r.width*W-P.l)/(W-P.l-P.r)*(t1-t0);
    let i=0;for(let k=0;k<points.length;k++)if(points[k].at<=t)i=k;
    setHover(i);
  };
  const h=hover===null?null:points[hover];
  return <div className="sh-chart" ref={box}>
    <svg ref={ref} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Évolution du prix de l’action : ${euros(current)} aujourd’hui`}
      onPointerMove={move} onPointerDown={move} onPointerLeave={()=>setHover(null)}>
      <defs><linearGradient id="sh-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".16"/><stop offset="1" stopColor="var(--accent)" stopOpacity="0"/></linearGradient></defs>
      {ticks.map(c=><g key={c}><line x1={P.l} x2={W-P.r} y1={y(c)} y2={y(c)} className="sh-grid-line"/><text x={W-P.r+8} y={y(c)+4} className="sh-axis">{euros(Math.round(c))}</text></g>)}
      <path d={area} fill="url(#sh-fill)"/>
      <path d={line} className="sh-line"/>
      <circle cx={x(now)} cy={y(current)} r="4" className="sh-dot"/>
      {h&&<g><line x1={x(h.at)} x2={x(h.at)} y1={P.t} y2={H-P.b} className="sh-cross"/><circle cx={x(h.at)} cy={y(h.priceCents)} r="4" className="sh-dot"/></g>}
    </svg>
    {h&&<div className="sh-tip" style={{left:`${Math.min(82,Math.max(4,x(h.at)/W*100))}%`}}><b>{euros(h.priceCents)}</b><span>{hover===0?'Ouverture':hover===points.length-1?'Maintenant':dateTime(h.at)}</span></div>}
  </div>;
}
