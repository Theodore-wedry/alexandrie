import {useState} from 'react';
import {ArrowLeft, Check} from 'lucide-react';
import {fmtDay, fmtEur, fmtPlainPct, fmtQty} from '../../lib/quantx/format';
import {instrument} from '../../lib/quantx/mock/sim';
import {shortName} from '../../lib/quantx/display';
import {BROKERS, RISK_PROFILES, START_BANDS, scenarios, type PlanProposal, type QxMessage, type QxState} from '../../lib/quantx/model';
import {qx} from '../../lib/quantx/qx-client';
import {HerzigChat, useHerzig, type HerzigConversation} from './HerzigChat';
import {AssetLogo, Delta, Disclaimer, HerzigMark, HerzigName} from './ui';

const SLICE_COLORS=['var(--qx-up)','var(--qx-c1)','var(--qx-c2)','var(--qx-c3)','var(--qx-c5)','var(--qx-cash)'];
const monthDay=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});

export function Herzig({nav,state}:{nav:(p:string)=>void,state:QxState}){
  const chat=useHerzig('herzig');
  const [error,setError]=useState('');
  const started=chat.messages.length>0;
  const first=state.profile?.firstName??'';
  const intro:QxMessage[]=[{id:'intro-herzig',role:'assistant',text:`Salut${first?` ${first}`:''}, moi c’est Herzig, ton trader.\nQuatre questions rapides, une par une, et je te prépare un plan sur mesure.`}];
  const linked=state.accounts;
  const hasPlan=state.plans.length>0;
  const proposed=chat.messages.some(m=>m.role==='assistant'&&m.text.includes('"type":"plan"'));
  const quick=started&&(proposed||hasPlan)?['Pourquoi ces actions ?','Moins de crypto','Ajuster le plan']:[];

  const toggle=async(id:typeof BROKERS[number]['id'])=>{
    setError('');
    try{await (linked.some(a=>a.provider===id)?qx.disconnect(id):qx.connect(id))}catch(e){setError(e instanceof Error?e.message:String(e))}
  };

  return <main className="qx-main fit">
    <div className="qx-cols" style={{marginTop:0}}>
      <section aria-label="Conversation avec Herzig" className="qx-card qx-hz-main">
        <div className="qx-hz-title"><HerzigMark size={52}/><div><h1><HerzigName/></h1><p>Ton trader. Il comprend ta situation, construit ton plan et prend les positions pour toi, en démo.</p></div></div>
        <HerzigChat chat={chat} variant="large" intro={intro} suggestions={quick} input={started}
          after={(m,actions,last)=>actions.filter(a=>a.type==='plan').map((a,k)=><PlanCard key={k} plan={a.data} message={m} latest={last} state={state} chat={chat}/>)}>
          {!started&&<Questions state={state} chat={chat} onError={setError}/>}
          {state.portfolio.positions.some(p=>p.source==='herzig')&&<Taken state={state}/>}
        </HerzigChat>
        {error&&<p className="qx-chat-error" role="alert">{error}</p>}
      </section>

      <aside className="qx-col-side">
        <section aria-label="Comptes" className="qx-card tight">
          <div className="qx-card-head"><h2 className="sm">Comptes</h2><span style={{fontSize:13}}>{state.viaApp&&!linked.length?'Compte QuantX':`${linked.length} connecté${linked.length>1?'s':''}`}</span></div>
          {state.viaApp&&<div className="qx-side-item"><span className="qx-offer-mark" style={{width:36,height:36,borderRadius:12,fontSize:12}} aria-hidden="true">QX<span className="qx-dot">.</span></span>
            <div><b>QuantX</b><small>Compte démo · {fmtEur(state.portfolio.cash)} de liquidités</small></div><em>Actif</em></div>}
          {linked.map(a=><div key={a.provider} className="qx-side-item"><AssetLogo symbol={a.provider} size={36}/>
            <div><b>{a.name}</b><small>{a.kind} · {fmtEur(a.balanceEur,0)} (démo)</small></div>
            <button className="qx-link" onClick={()=>void toggle(a.provider)}>Retirer</button></div>)}
          {!state.viaApp&&!linked.length&&<p className="qx-empty">Aucun compte pour l’instant. Herzig te le propose dès le début de la conversation.</p>}
        </section>

        <section aria-label="Plans programmés" className="qx-card tight">
          <div className="qx-card-head"><h2 className="sm">Plans programmés</h2></div>
          {state.plans.map(p=><div key={p.id} className="qx-plan-line">
            <div><b>{p.title}</b><em className={p.status==='actif'?'':'off'}>{p.status==='actif'?'Actif':'En pause'}</em></div>
            <small>{state.portfolio.positions.filter(x=>x.source==='herzig').length} positions Herzig · {p.monthlyEur&&p.status==='actif'?`prochain versement le ${monthDay.format(p.nextContribution)}`:'aucun versement programmé'}</small>
            <button className="qx-link" style={{fontSize:13,marginTop:6}} onClick={()=>void qx.setPlanStatus(p.id,p.status==='actif'?'pause':'actif').catch(()=>{})}>{p.status==='actif'?'Mettre en pause':'Réactiver'}</button>
          </div>)}
          {!state.plans.length&&<p className="qx-empty">Ton plan apparaîtra ici une fois validé avec Herzig.</p>}
        </section>

        <section aria-label="Comptes rendus" className="qx-card tight">
          <div className="qx-card-head"><h2 className="sm">Comptes rendus</h2><span style={{fontSize:13}}>Chaque lundi</span></div>
          {state.reports.map(r=><div key={r.week} className="qx-report"><div><span>Semaine du {fmtDay(Date.parse(r.week)-7*86_400_000)}</span><Delta value={r.perfPct} decimals={1}/></div><p>{r.text}</p></div>)}
          {!state.reports.length&&(hasPlan
            ?<div className="qx-report"><div><span>Lundi prochain</span><span>À venir</span></div><p>Premier compte rendu : ce qui a été acheté, pourquoi, et comment ça a bougé dans la semaine.</p></div>
            :<p className="qx-empty">Chaque lundi matin, Herzig résume ta semaine : performance, ce qui a porté le portefeuille, ce qui l’a freiné.</p>)}
        </section>
        <button className="qx-btn" onClick={()=>nav('/quantx/portefeuille')}>Voir mon portefeuille</button>
      </aside>
    </div>
    <Disclaimer>Version test : Herzig prend les positions en démo{state.portfolio.boost?' · données fictives':''} · ses propositions ne constituent pas un conseil en investissement</Disclaimer>
  </main>;
}

const JOBS=['Étudiant','Salarié','Indépendant','Fonctionnaire','Chef d’entreprise','Retraité'];
type BrokerId=typeof BROKERS[number]['id'];

/**
 * Premier échange avec Herzig : quatre questions, une à la fois (nom, appli utilisée, montant, travail).
 * À la fin : profil mis à jour, applis reliées (connexion simulée) ou compte QuantX, puis les réponses partent à Herzig.
 */
function Questions({state,chat,onError}:{state:QxState,chat:HerzigConversation,onError:(e:string)=>void}){
  const p=state.profile;
  const [step,setStep]=useState(0),[busy,setBusy]=useState(false);
  const [name,setName]=useState({first:p?.firstName??'',last:p?.lastName??''});
  const [apps,setApps]=useState<BrokerId[]>(state.accounts.map(a=>a.provider));
  const [none,setNone]=useState(false);
  const [band,setBand]=useState(p?.startBand??START_BANDS[1]);
  const [job,setJob]=useState('');
  const ok=[name.first.trim()!=='',apps.length>0||none,band!=='',job.trim()!==''][step];
  const toggle=(id:BrokerId)=>{setNone(false);setApps(x=>x.includes(id)?x.filter(y=>y!==id):[...x,id])};

  const finish=async()=>{
    setBusy(true);onError('');
    try{
      if(p)await qx.saveProfile({firstName:name.first.trim(),lastName:name.last.trim(),sectors:p.sectors,risk:p.risk,startBand:band,monthly:p.monthly,horizon:p.horizon,experience:p.experience,ack:true});
      const linked=state.accounts.map(a=>a.provider);
      for(const id of linked.filter(x=>!apps.includes(x)))await qx.disconnect(id);
      for(const id of apps.filter(x=>!linked.includes(x)))await qx.connect(id);
      if(!apps.length)await qx.viaApp();
      const names=apps.map(id=>BROKERS.find(b=>b.id===id)!.name).join(', ');
      void chat.send(`Je m’appelle ${[name.first.trim(),name.last.trim()].filter(Boolean).join(' ')}.\n${apps.length?`J’utilise ${names}.`:'Je n’utilise aucune appli : je passe par QuantX.'}\nJe veux investir : ${band}.\nMon travail : ${job.trim()}.`);
    }catch(e){onError(e instanceof Error?e.message:String(e));setBusy(false)}
  };
  const next=()=>{if(!ok||busy)return;if(step<3)setStep(step+1);else void finish()};

  return <form className="qx-quiz" aria-label="Questions d’Herzig" onSubmit={e=>{e.preventDefault();next()}}>
    <div className="qx-quiz-top">
      <span>Question {step+1} sur 4</span>
      <div className="qx-quiz-bar" aria-hidden="true">{[0,1,2,3].map(i=><i key={i} className={i<=step?'on':''}/>)}</div>
    </div>

    {step===0&&<section aria-label="Ton nom">
      <h2>Comment tu t’appelles ?</h2>
      <div className="qx-grid2">
        <label className="qx-field">Prénom<input className="qx-input" value={name.first} onChange={e=>setName({...name,first:e.target.value})} autoComplete="given-name" maxLength={60} autoFocus/></label>
        <label className="qx-field">Nom<input className="qx-input" value={name.last} onChange={e=>setName({...name,last:e.target.value})} autoComplete="family-name" maxLength={60}/></label>
      </div>
    </section>}

    {step===1&&<section aria-label="Tes applis">
      <h2>Quelle application tu utilises ?</h2>
      <p>Choisis-en autant que tu veux. Connexion simulée : aucun identifiant demandé.</p>
      <div className="qx-quiz-apps">
        {BROKERS.map(b=>{const on=apps.includes(b.id);return <button key={b.id} type="button" className={`qx-quiz-app ${on?'on':''}`} aria-pressed={on} onClick={()=>toggle(b.id)}>
          <AssetLogo symbol={b.id} size={36}/><b>{b.name}</b><small>{b.kind}</small>{on&&<i aria-hidden="true"><Check size={12} strokeWidth={3}/></i>}
        </button>})}
        <button type="button" className={`qx-quiz-app ${none?'on':''}`} aria-pressed={none} onClick={()=>{setNone(!none);setApps([])}}>
          <span className="qx-offer-mark" style={{width:36,height:36,borderRadius:999,fontSize:12}} aria-hidden="true">QX<span className="qx-dot">.</span></span>
          <b>Aucune</b><small>Je passe par QuantX</small>{none&&<i aria-hidden="true"><Check size={12} strokeWidth={3}/></i>}
        </button>
      </div>
    </section>}

    {step===2&&<section aria-label="Montant">
      <h2>Combien veux-tu investir ?</h2>
      <p>Pour démarrer. En démo, Herzig travaille avec 10 000 € fictifs quoi qu’il arrive.</p>
      <div role="radiogroup" aria-label="Montant de départ" className="qx-choices">
        {START_BANDS.map(x=><button key={x} type="button" role="radio" aria-checked={band===x} className={`qx-choice ${band===x?'on':''}`} onClick={()=>setBand(x)}>{x}</button>)}
      </div>
    </section>}

    {step===3&&<section aria-label="Ton travail">
      <h2>Quel est ton travail ?</h2>
      <div className="qx-choices">{JOBS.map(x=><button key={x} type="button" aria-pressed={job===x} className={`qx-choice ${job===x?'on':''}`} onClick={()=>setJob(x)}>{x}</button>)}</div>
      <input className="qx-input" value={job} onChange={e=>setJob(e.target.value)} placeholder="Ou écris-le : infirmière, développeur…" aria-label="Ton travail" maxLength={80}/>
    </section>}

    <div className="qx-quiz-btns">
      {step>0&&<button type="button" className="qx-btn ghost" onClick={()=>setStep(step-1)} disabled={busy}><ArrowLeft size={16}/>Retour</button>}
      <button type="submit" className="qx-btn green" disabled={!ok||busy}>{step<3?'Suivant':busy?'Envoi…':'Envoyer à Herzig'}</button>
    </div>
  </form>;
}

/** Plan proposé par Herzig : répartition, versement, garde-fou, achats prévus et scénarios (hypothèses du code, non garanties). */
function PlanCard({plan,message,latest,state,chat}:{plan:PlanProposal,message:QxMessage,latest:boolean,state:QxState,chat:HerzigConversation}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const launched=state.plans.find(p=>p.created>=(message.at??0)&&p.title===plan.title);
  const sc=scenarios(plan);
  const profile=RISK_PROFILES.find(r=>r.id===plan.risk)?.label.toLowerCase();
  const source=state.viaApp||!state.accounts.length?'ton compte QuantX':`ton compte ${state.accounts[0].name}`;
  const validate=async()=>{
    setBusy(true);setError('');
    try{
      const r=await qx.validatePlan(plan);
      const list=r.bought.map(b=>`${fmtQty(b.qty)} ${shortName(b.ticker)}`).join(', ');
      chat.say(r.bought.length
        ?`C’est parti. J’ai pris tes premières positions en démo : ${list}. Aucun ordre réel n’a été envoyé. Je te fais un compte rendu chaque lundi.${r.skipped.length?`\nJe n’ai pas pu acheter ${r.skipped.map(shortName).join(', ')} : montant trop faible ou liquidités insuffisantes.`:''}`
        :'Plan enregistré. Je n’ai pris aucune position : les montants prévus étaient trop faibles pour acheter une part entière.');
    }catch(e){setError(e instanceof Error?e.message:String(e))}
    setBusy(false);
  };
  return <div className="qx-plan">
    <div className="qx-plan-top">
      <div><span>Plan d’Herzig · profil {profile}</span><b>{fmtEur(plan.initialEur,0)} maintenant{plan.monthlyEur?` + ${fmtEur(plan.monthlyEur,0)} par mois`:''}</b></div>
      <div><span>Scénarios à {plan.horizonYears} ans</span><b>{fmtEur(Math.round(sc.low/100)*100,0)} – {fmtEur(Math.round(sc.high/100)*100,0)}</b>
        <small>Pour {fmtEur(sc.paid,0)} versés. Hypothèses de {fmtPlainPct(sc.rates[0]*100,0).replace('-','−')} à +{fmtPlainPct(sc.rates[2]*100,0)} par an, non garanties.</small></div>
    </div>
    <div className="qx-alloc-bar" aria-hidden="true">{plan.slices.map((s,i)=><span key={s.label} style={{width:`${s.pct}%`,background:SLICE_COLORS[i%SLICE_COLORS.length]}}/>)}</div>
    <div className="qx-plan-slices">{plan.slices.map((s,i)=><div key={s.label}><i className="qx-swatch" style={{background:SLICE_COLORS[i%SLICE_COLORS.length]}}/>
      <div><b>{s.pct} % · {s.label}</b><small>{s.why||s.tickers.map(t=>instrument(t).name).join(', ')}</small></div></div>)}</div>
    <div className="qx-plan-rules">
      {plan.monthlyEur>0&&<span>Versement : {fmtEur(plan.monthlyEur,0)} le {plan.day} de chaque mois, depuis {source} (démo)</span>}
      <span>Garde-fou : au-delà de −{plan.guardrailPct} %, Herzig te prévient avant toute nouvelle opération</span>
      <span>Compte rendu : chaque lundi matin</span>
    </div>
    {plan.buys.length>0&&<div className="qx-plan-buys"><span>Achats prévus, en démo</span>
      {plan.buys.map(b=><div key={b.ticker} className="qx-plan-buy"><AssetLogo symbol={b.ticker} size={28}/><span className="qx-plan-buy-text">{instrument(b.ticker).name}<small>{b.reason}</small></span><b>{fmtEur(b.amountEur,0)}</b></div>)}
    </div>}
    {error&&<p className="qx-error" role="alert" style={{marginTop:12}}>{error}</p>}
    {(latest||launched)&&<div className="qx-plan-btns">
      <button className={`qx-btn ${launched?'done':'green'}`} disabled={busy||Boolean(launched)} onClick={()=>void validate()}>{launched?'Plan lancé':busy?'Lancement…':'Valider et lancer'}</button>
      {!launched&&<button className="qx-btn" disabled={chat.busy} onClick={()=>void chat.send('Ajuster le plan')}>Ajuster le plan</button>}
    </div>}
  </div>;
}

/** Positions prises par Herzig, avec la raison de chaque achat. */
function Taken({state}:{state:QxState}){
  const list=state.portfolio.positions.filter(p=>p.source==='herzig');
  return <div className="qx-taken">
    <div className="qx-taken-head"><b>Positions prises par Herzig</b><span className="qx-badge">Démo</span></div>
    {list.map(p=><div key={p.ticker} className="qx-order"><AssetLogo symbol={p.ticker} size={36}/>
      <div><b>Achat · {fmtQty(p.qty)} {shortName(p.ticker)}</b><small>{p.reason??'Prévu par le plan.'}</small></div>
      <strong>{fmtEur(p.costEur,0)}</strong></div>)}
  </div>;
}
