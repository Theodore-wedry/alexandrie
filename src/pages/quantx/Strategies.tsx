import {useEffect, useState, type FormEvent} from 'react';
import {Plus, Trash2} from 'lucide-react';
import {usePlan} from '../../lib/plans';
import {backtest} from '../../lib/quantx/backtest';
import {fmtDay, fmtNum, fmtPct} from '../../lib/quantx/format';
import {instrument} from '../../lib/quantx/mock/sim';
import {describeCondition} from '../../lib/quantx/strategies';
import {qx} from '../../lib/quantx/qx-client';
import type {QxMessage, QxState} from '../../lib/quantx/model';
import type {BacktestSummary, Strategy, StrategyRules, StrategyStatus} from '../../lib/quantx/types';
import {HerzigChat, useHerzig} from './HerzigChat';
import {AssetLogo, Delta, Disclaimer, Sheet} from './ui';

const STATUS:Record<StrategyStatus,string>={brouillon:'Brouillon',active:'En marche avec l’agent',pause:'En pause'};

export function Strategies({nav,state}:{nav:(p:string)=>void,state:QxState}){
  const chat=useHerzig('strategies');
  const [error,setError]=useState('');
  // Création : le nom d’abord (3 à 40 caractères, unique) ; offre Gratuit : 2 stratégies au plus (vérifié aussi par le serveur).
  const free=usePlan().id==='gratuit';
  const [naming,setNaming]=useState(false),[limit,setLimit]=useState(false);
  const [draftName,setDraftName]=useState<string|null>(null);
  const startCreate=()=>{if(free&&state.strategies.length>=2)setLimit(true);else setNaming(true)};
  const [removing,setRemoving]=useState<Strategy|null>(null);
  const list=[...state.strategies].sort((a,b)=>b.created-a.created);
  const setStatus=(s:Strategy,status:StrategyStatus)=>{setError('');void qx.saveStrategy(s.id,s,status,s.prompt).catch(e=>setError(e.message))};
  const signals=(s:Pick<Strategy,'id'|'assets'>)=>nav(`/quantx/graphiques/${encodeURIComponent(s.assets[0])}#strategie-${s.id}`);

  return <main className="qx-main narrow fit">
    <h1 className="qx-h1">Stratégies</h1>
    <div className="qx-cols" style={{marginTop:32}}>
      <section aria-label="Mes stratégies" className="qx-strat-list">
        <div className="qx-card-head"><h2 className="md">Mes stratégies</h2><span>{list.length}{free?' / 2':''} stratégie{list.length>1?'s':''}</span></div>
        <button className="qx-btn green qx-strat-new" onClick={startCreate}><Plus size={16} strokeWidth={2.6}/>Créer une stratégie</button>
        {error&&<p className="qx-error" role="alert">{error}</p>}
        {list.map(s=><article key={s.id} className="qx-strat">
          <div className="qx-strat-top">
            <div><b>{s.name}</b><small>{STATUS[s.status??'brouillon']}{s.status==='active'&&s.activatedAt?` depuis le ${fmtDay(s.activatedAt)}`:''}</small></div>
            <div>{s.test?<Delta value={s.test.returnPct} decimals={1}/>:<span className="qx-muted">—</span>}<small>test 6 mois</small></div>
          </div>
          <p>{s.summary||ruleLine(s)}</p>
          <div className="qx-strat-foot">
            <div className="qx-stack">{s.assets.map(t=><AssetLogo key={t} symbol={t} size={28}/>)}</div>
            <div className="qx-strat-btns">
              <button className="qx-btn small ghost" onClick={()=>signals(s)}>Signaux</button>
              {s.status==='active'?<button className="qx-btn small" onClick={()=>setStatus(s,'pause')}>Mettre en pause</button>
                :<button className="qx-btn small" onClick={()=>setStatus(s,'active')}>{s.status==='pause'?'Relancer':'Lancer'}</button>}
              {s.status!=='active'&&<button className="qx-btn small ghost" aria-label={`Supprimer ${s.name}`} onClick={()=>setRemoving(s)}><Trash2 size={15}/></button>}
            </div>
          </div>
        </article>)}
        {!list.length&&<div className="qx-strat"><p style={{margin:0}}>Aucune stratégie pour l’instant. Décris une idée à droite : Herzig la traduit en règles et la teste sur 6 mois.</p></div>}
        <p className="qx-note">Lancer une stratégie : l’agent l’applique sur le portefeuille démo, à chaque bougie d’une heure close, même QuantX fermé (rattrapage à l’ouverture, 30 jours au plus).</p>
      </section>

      <section aria-label="Créer une stratégie" className="qx-card tight qx-builder">
        <h2 style={{fontSize:20,letterSpacing:'-.01em'}}>{draftName?`« ${draftName} »`:'Créer une stratégie'}</h2>
        <p>{draftName?'Explique ton idée, même floue. On la précise ensemble, puis on la teste.':'Commence par lui donner un nom avec « Créer une stratégie », ou dis-le directement à Herzig.'}</p>
        <HerzigChat chat={chat} variant="medium" placeholder="Décris ton idée…" sendTone="light"
          intro={[{id:'intro-strat',role:'assistant',text:'Quelle idée veux-tu tester ? Dis-le simplement : quels actifs, quand acheter, quand sortir.'}]}
          suggestions={chat.messages.some(m=>m.role==='assistant'&&m.text.includes('"type":"strategy"'))?['Teste aussi sur Amazon','Stop à −6 % plutôt','Compare au buy & hold']:['Acheter la tech quand elle chute trop','Suivre la tendance sur la crypto','Les industrielles du CAC 40']}
          after={(m,actions,last)=>actions.filter(a=>a.type==='strategy').map((a,k)=><RulesCard key={k} rules={draftName&&last?{...a.data,name:draftName}:a.data} message={m} state={state} prompt={promptBefore(chat.messages,m)} onSignals={signals} onLimit={()=>setLimit(true)}/>)}/>
      </section>
    </div>
    <Disclaimer>Les performances passées ne préjugent pas des performances futures · version test</Disclaimer>

    {naming&&<NameSheet existing={state.strategies.map(x=>x.name)} onClose={()=>setNaming(false)} onDone={name=>{setNaming(false);setDraftName(name);void chat.send(`Je crée une stratégie qui s’appelle « ${name} ». Aide-moi à la définir.`)}}/>}
    {limit&&<Sheet title="Deux stratégies au maximum" onClose={()=>setLimit(false)}>
      <p className="qx-note" style={{fontSize:14,color:'var(--qx-soft)'}}>Avec l’offre Gratuit, tu peux garder 2 stratégies. Supprimes-en une pour libérer une place, ou passe à une offre payante pour en créer autant que tu veux.</p>
      <div className="qx-sheet-actions" style={{marginTop:18}}>
        <button className="qx-btn ghost" onClick={()=>setLimit(false)}>Plus tard</button>
        <button className="qx-btn green" onClick={()=>nav('/abonnement#rat')}>Voir les offres</button>
      </div>
    </Sheet>}
    {removing&&<Sheet title="Supprimer cette stratégie ?" onClose={()=>setRemoving(null)}>
      <p className="qx-note" style={{fontSize:14,color:'var(--qx-soft)'}}>« {removing.name} » sera supprimée. Les ordres déjà passés restent dans l’historique.</p>
      <div className="qx-sheet-actions" style={{marginTop:18}}>
        <button className="qx-btn ghost" onClick={()=>setRemoving(null)}>Annuler</button>
        <button className="qx-btn light" onClick={()=>{void qx.deleteStrategy(removing.id).then(()=>setRemoving(null),e=>{setError(e.message);setRemoving(null)})}}>Supprimer</button>
      </div>
    </Sheet>}
  </main>;
}

const ruleLine=(r:StrategyRules)=>`${r.entry.map(describeCondition).join(' et ')}. ${r.exit.length?`Sortie : ${r.exit.map(describeCondition).join(' et ')}`:'Sortie au stop ou à l’objectif'}${r.stopLoss?`, stop −${fmtNum(r.stopLoss,0)} %`:''}.`;
/** Idée de l’utilisateur à l’origine de la stratégie : son dernier message avant la réponse. */
function promptBefore(list:QxMessage[],m:QxMessage){const i=list.indexOf(m);for(let k=i-1;k>=0;k--)if(list[k].role==='user')return list[k].text;return ''}

/** Stratégie traduite par Herzig : règles lisibles, test sur 6 mois calculé ici (même moteur que l’agent), puis enregistrement. */
function RulesCard({rules,message,state,prompt,onSignals,onLimit}:{rules:StrategyRules,message:QxMessage,state:QxState,prompt:string,onSignals:(s:Pick<Strategy,'id'|'assets'>)=>void,onLimit:()=>void}){
  const [test,setTest]=useState<BacktestSummary|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const saved=state.strategies.find(s=>s.name===rules.name&&s.created>=(message.at??0)-1000);
  useEffect(()=>{
    // Six mois de bougies d’une heure : calcul lancé après l’affichage de la carte.
    const t=setTimeout(()=>{const {curve:_c,...r}=backtest(rules,Date.now());setTest(r)},30);
    return()=>clearTimeout(t);
  },[rules]);
  const save=async()=>{
    if(saved)return saved;
    setBusy(true);setError('');
    const id=crypto.randomUUID();
    try{await qx.saveStrategy(id,rules,'brouillon',prompt);return {id,assets:rules.assets}}
    catch(e){const msg=e instanceof Error?e.message:String(e);if(/offre Gratuit/.test(msg))onLimit();setError(msg);return null}
    finally{setBusy(false)}
  };
  const assets=rules.assets.map(t=>instrument(t).name).join(', ');
  return <div className="qx-rules">
    <b>{rules.name}</b>
    <div className="qx-rules-list">
      <div><span>Actifs</span><b>{assets}</b></div>
      <div><span>Achète si</span><b>{rules.entry.map(describeCondition).join(' ET ')}</b></div>
      <div><span>Revend si</span><b>{[...rules.exit.map(describeCondition),rules.takeProfit?`gain de +${fmtNum(rules.takeProfit,0)} %`:'',rules.stopLoss?`perte de −${fmtNum(rules.stopLoss,0)} %`:''].filter(Boolean).join(', ou ')||'aucune règle de sortie'}</b></div>
      <div><span>Mise</span><b>{fmtNum(rules.positionSize,0)} % du capital par position</b></div>
    </div>
    <div className="qx-rules-stats" aria-live="polite">
      <div><span>Test 6 mois</span><b className={test?(test.returnPct>=0?'up':'down'):''}>{test?fmtPct(test.returnPct,1):'…'}</b></div>
      <div><span>vs buy & hold</span><b>{test?`${test.returnPct-test.benchmarkPct>=0?'+':'−'}${fmtNum(Math.abs(test.returnPct-test.benchmarkPct),1)} pt`:'…'}</b></div>
      <div><span>Pire baisse</span><b className="down">{test?`−${fmtNum(test.maxDrawdown,1)} %`:'…'}</b></div>
      <div><span>Trades</span><b>{test?test.trades:'…'}</b></div>
    </div>
    {rules.notes&&<p className="qx-rules-notes">{rules.notes}</p>}
    {error&&<p className="qx-error" role="alert">{error}</p>}
    <div className="qx-rules-btns">
      <button className={`qx-btn ${saved?'done':'light'}`} disabled={busy} onClick={()=>void save()}>{saved?'Enregistrée':busy?'Enregistrement…':'Enregistrer'}</button>
      <button className="qx-btn" onClick={()=>void save().then(s=>{if(s)onSignals(s)})}>Voir les signaux sur le graphique</button>
    </div>
  </div>;
}

/** Première étape de « Créer une stratégie » : son nom, obligatoire, 3 à 40 caractères, différent des autres. */
function NameSheet({existing,onClose,onDone}:{existing:string[],onClose:()=>void,onDone:(name:string)=>void}){
  const [name,setName]=useState('');
  const clean=name.trim(),taken=existing.some(x=>x.trim().toLocaleLowerCase('fr')===clean.toLocaleLowerCase('fr'));
  const error=clean.length>0&&clean.length<3?'Au moins 3 caractères.':taken?'Tu as déjà une stratégie avec ce nom.':'';
  const submit=(e:FormEvent)=>{e.preventDefault();if(clean.length>=3&&!taken)onDone(clean)};
  return <Sheet title="Nouvelle stratégie" onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <label className="qx-field">Nom de la stratégie
        <input className="qx-input" value={name} onChange={e=>setName(e.target.value.slice(0,40))} maxLength={40} autoFocus placeholder="Ex. Rebond tech" aria-invalid={error!==''}/></label>
      <p className={error?'qx-error':'qx-note'}>{error||`${clean.length} / 40 caractères. Ensuite, décris ton idée à Herzig.`}</p>
      <div className="qx-sheet-actions"><button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button><button type="submit" className="qx-btn light" disabled={clean.length<3||taken}>Continuer</button></div>
    </form>
  </Sheet>;
}
