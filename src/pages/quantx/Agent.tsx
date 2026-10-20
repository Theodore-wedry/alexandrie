import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowUp, Bot, MessageCircleQuestion, Play, Square} from 'lucide-react';
import {MessageMarkdown} from '../../components/MessageMarkdown';
import {ConfirmModal} from '../../components/Modal';
import {askDecision, setStrategyActive, startAgent, stopAgent, useAgent, useStrategies} from '../../lib/quantx/aiAgent';
import {MAX_CATCHUP, agentStats, snapshot} from '../../lib/quantx/agent-engine';
import {fmtDayTime, fmtDuration, fmtNum, fmtPct, fmtQty, fmtRelative, fmtSignedEur, fmtTimeSec} from '../../lib/quantx/format';
import {getInstrument, useQuotes} from '../../lib/quantx/marketData';
import {usePortfolio} from '../../lib/quantx/portfolio';
import {INDICATORS, LIBRARY, OPERATORS} from '../../lib/quantx/strategies';
import type {AgentEvent} from '../../lib/quantx/types';
import {fmtQuote} from './Markets';
import {RiskBadge} from './Strategies';
import {Delta, Empty, Kpi, Panel, Segmented, Skeleton, tone, useNow} from './ui';

type Nav=(path:string)=>void;
const label=(t:string)=>getInstrument(t)?.label??t;
const CATCHUP_DAYS=MAX_CATCHUP/86_400_000;

function StatusCard({nav}:{nav:Nav}){
  const agent=useAgent(),saved=useStrategies(),now=useNow(10_000);
  const active=saved.filter(s=>s.active),paused=saved.filter(s=>!s.active);
  const options=[...paused,...LIBRARY];
  const [choice,setChoice]=useState('');
  const [confirm,setConfirm]=useState(false);
  const chosen=options.find(s=>s.id===(choice||options[0]?.id));
  const on=agent.status==='actif';
  return <Panel id="qx-agent-status" title={<><Bot size={16}/>Agent démo</>} kicker="Bougies d’une heure · argent fictif · aucun ordre réel" className="qx-agent-status"
    actions={on?<button className="qx-btn danger" onClick={()=>setConfirm(true)}><Square size={13}/>Arrêter</button>
      :<button className="qx-btn primary" disabled={!active.length} title={active.length?undefined:'Active d’abord au moins une stratégie'} onClick={startAgent}><Play size={14}/>Démarrer</button>}>
    <div className="qx-agent-state">
      <span className={`qx-state ${agent.status}`}><i aria-hidden="true"/>{on?'Actif':'En pause'}</span>
      <div className="qx-agent-info">
        <strong>{active.length?`${active.length} stratégie${active.length>1?'s':''} active${active.length>1?'s':''}`:'Aucune stratégie active'}</strong>
        <span className="qx-muted small">{on
          ?`Dernière analyse ${fmtRelative(agent.lastBar,now)}${agent.startedAt?` · premier démarrage le ${fmtDayTime(agent.startedAt)} (${fmtDuration(now-agent.startedAt)})`:''}. L’agent ne tourne pas en tâche de fond : à chaque ouverture de QuantX, il rejoue les bougies closes pendant ton absence (${CATCHUP_DAYS} jours au plus).`
          :active.length?'Démarre l’agent : il appliquera les stratégies actives à partir de maintenant, dans ton portefeuille démo.':'Active une stratégie ci-dessous ou depuis l’onglet Stratégies, puis démarre l’agent.'}</span>
      </div>
    </div>
    {active.length>0&&<ul className="qx-agent-strats">{active.map(s=><li key={s.id}>
      <div><b>{s.name}</b><span>{s.assets.map(label).join(', ')}</span></div>
      <RiskBadge risk={s.risk}/>
      <button className="qx-state-toggle on" aria-pressed="true" title="Mettre en pause : plus de nouvelle entrée, ses positions restent gérées" onClick={()=>setStrategyActive(s,false)}><i/>Active</button>
    </li>)}</ul>}
    <div className="qx-agent-controls">
      {options.length>0&&<>
        <select value={chosen?.id??''} onChange={e=>setChoice(e.target.value)} aria-label="Stratégie à activer">
          {paused.length>0&&<optgroup label="Mes stratégies en pause">{paused.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
          <optgroup label="Bibliothèque">{LIBRARY.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
        </select>
        <button className="qx-btn" disabled={!chosen} onClick={()=>{if(chosen){setStrategyActive(chosen,true);setChoice('')}}}>Activer</button>
      </>}
      <button className="qx-link" onClick={()=>nav('/quantx/strategies')}>Créer une stratégie</button>
    </div>
    {confirm&&<ConfirmModal danger title="Arrêter l’agent ?" body="L’agent cesse d’analyser le marché et la période d’arrêt ne sera pas rejouée. Les positions qu’il a ouvertes restent dans ton portefeuille démo : tu peux les vendre depuis l’onglet Portefeuille." confirm="Arrêter l’agent" onConfirm={stopAgent} onClose={()=>setConfirm(false)}/>}
  </Panel>;
}

function Stats(){
  const agent=useAgent(),pf=usePortfolio(),quotes=useQuotes();
  if(!agent.startedAt)return null;
  const s=agentStats(agent,pf,quotes,Date.now());
  return <div className="qx-kpis qx-agent-kpis">
    <Kpi label="Ordres passés" value={s.trades} sub={`${s.closed} position${s.closed>1?'s':''} clôturée${s.closed>1?'s':''}`}/>
    <Kpi label="Taux de réussite" value={s.winRate===null?'—':`${fmtNum(s.winRate,0)} %`} sub="Ventes gagnantes"/>
    <Kpi label="Résultat depuis le premier démarrage" value={<Delta value={s.pnlPct}>{fmtPct(s.pnlPct)}</Delta>} sub={<span className={tone(s.pnl)}>{fmtSignedEur(s.pnl)}</span>}/>
  </div>;
}

/** Valeurs actuelles des conditions, stratégie par stratégie : l’agent reste lisible même sans ordre. */
function Watch(){
  const agent=useAgent(),saved=useStrategies(),now=useNow(60_000);
  // Recalcul à chaque demi-heure : les bougies d’une heure closent à l’heure pile ou à la demie (New York).
  const slot=Math.floor(now/1_800_000);
  const rows=useMemo(()=>agent.status==='actif'?snapshot(saved,now):[],[agent.status,saved,slot]);
  if(agent.status!=='actif'||!saved.some(s=>s.active))return null;
  return <Panel id="qx-agent-watch" title="Surveillance" kicker="Dernière bougie d’une heure close">
    {!rows.length?<Skeleton rows={4}/>:<div className="qx-table-wrap"><table className="qx-table qx-watch-table">
      <thead><tr><th>Actif</th><th>Conditions d’entrée</th><th>Conditions de sortie</th></tr></thead>
      <tbody>{rows.map(r=><tr key={`${r.strategy.id}-${r.ticker}`}>
        <td><b>{label(r.ticker)}</b><small className="qx-muted"> {r.strategy.name}{r.at>0?` · ${fmtRelative(r.at,now)}`:''}</small></td>
        {[r.entry,r.exit].map((list,k)=><td key={k}>{!list.length?<span className="qx-muted">—</span>:list.map((x,j)=><span key={j} className={`qx-cond-chip ${x.met?'met':''}`}>
          <span aria-hidden="true">{x.met?'●':'○'}</span>{INDICATORS[x.c.indicator].label} <b className="num">{x.v===null?'n.d.':fmtNum(x.v,1)}</b> {OPERATORS[x.c.op].short} {fmtNum(x.c.value,1)}<span className="sr-only">{x.met?' (remplie)':' (non remplie)'}</span>
        </span>)}</td>)}
      </tr>)}</tbody>
    </table></div>}
  </Panel>;
}

/** Question sur une décision : l’IA reçoit les valeurs exactes enregistrées et les explique. */
function DecisionQuestion({e}:{e:AgentEvent}){
  const l=label(e.ticker);
  const suggestion=e.side==='achat'?`Pourquoi as-tu acheté ${l} ?`:e.side==='vente'?`Pourquoi as-tu vendu ${l} ?`:`Pourquoi n’as-tu pas acheté ${l} ?`;
  const [question,setQuestion]=useState('');
  const [answer,setAnswer]=useState<{q:string,text:string,busy:boolean,error?:string}|null>(null);
  const abort=useRef<AbortController|null>(null);
  useEffect(()=>()=>abort.current?.abort(),[]);
  const ask=async(q:string)=>{
    if(!q.trim()||answer?.busy)return;
    abort.current?.abort();
    const ctrl=new AbortController();abort.current=ctrl;
    setAnswer({q,text:'',busy:true});setQuestion('');
    try{
      let text='';
      for await(const chunk of askDecision(q,e,ctrl.signal)){text+=chunk;setAnswer({q,text,busy:true})}
      setAnswer({q,text,busy:false});
    }catch(err){
      if((err as Error).name==='AbortError'){setAnswer(a=>a&&{...a,busy:false});return}
      setAnswer({q,text:'',busy:false,error:(err as Error).message});
    }
  };
  return <div className="qx-decision-qa">
    {answer&&<div className="qx-answer" aria-live="polite">
      <p className="qx-answer-q">{answer.q}</p>
      {answer.error?<div className="qx-answer-error" role="alert"><span>{answer.error}</span><button className="qx-btn" onClick={()=>ask(answer.q)}>Réessayer</button></div>
      :answer.text?<div className="qx-answer-text"><MessageMarkdown text={answer.text} streaming={answer.busy}/></div>
      :<p className="qx-thinking">Explication en cours…</p>}
    </div>}
    {!answer&&<div className="qx-suggest"><button onClick={()=>ask(suggestion)}>{suggestion}</button></div>}
    <form className="qx-ask-form" onSubmit={ev=>{ev.preventDefault();ask(question)}}>
      <input value={question} onChange={ev=>setQuestion(ev.target.value)} placeholder="Pose une question sur cette décision…" aria-label="Question sur cette décision" maxLength={400}/>
      <button type="submit" className="qx-send" disabled={!question.trim()||answer?.busy} aria-label="Envoyer la question"><ArrowUp size={16}/></button>
    </form>
  </div>;
}

const SIDE_LABEL={achat:'▲ Achat',vente:'▼ Vente',attente:'◦ Signal ignoré'};
function Journal(){
  const agent=useAgent();
  const [filter,setFilter]=useState<'tout'|AgentEvent['side']>('tout');
  const [open,setOpen]=useState<string|null>(null);
  const seen=useRef<Set<string>|null>(null);
  const [fresh,setFresh]=useState<Set<string>>(new Set());
  useEffect(()=>{
    if(seen.current)setFresh(new Set(agent.log.filter(e=>!seen.current!.has(e.id)).map(e=>e.id)));
    seen.current=new Set(agent.log.map(e=>e.id));
  },[agent.log]);
  const list=[...agent.log].reverse().filter(e=>filter==='tout'||e.side===filter);
  const row=(e:AgentEvent)=>{const i=getInstrument(e.ticker)!;return <li key={e.id} className={`qx-log ${fresh.has(e.id)?'is-new':''}`}>
    <div className="qx-log-head">
      <time className="num" dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toDateString()===new Date().toDateString()?fmtTimeSec(e.at):fmtDayTime(e.at)}</time>
      <span className={`qx-side ${e.side}`}>{SIDE_LABEL[e.side]}</span>
      <b>{i.label}</b>
      {e.side==='attente'?<span className="num qx-muted">à {fmtQuote(i,e.price)}</span>:<span className="num">{fmtQty(e.qty)} × {fmtQuote(i,e.price)}</span>}
      {e.pnlEur!==undefined&&<span className={`num qx-pnl ${tone(e.pnlEur)}`}>{fmtSignedEur(e.pnlEur)}</span>}
      <span className="qx-log-strat">{e.strategyName}</span>
    </div>
    <p>{e.reason}</p>
    <button className="qx-explain-toggle" aria-expanded={open===e.id} onClick={()=>setOpen(o=>o===e.id?null:e.id)}><MessageCircleQuestion size={13}/>Pourquoi ?</button>
    {open===e.id&&<DecisionQuestion e={e}/>}
  </li>};
  return <Panel id="qx-agent-log" title="Journal" kicker="Raisons calculées à partir des indicateurs" className="qx-journal"
    actions={<Segmented small label="Filtrer le journal" value={filter} onChange={setFilter} options={[{id:'tout',label:'Tout'},{id:'achat',label:'Achats'},{id:'vente',label:'Ventes'},{id:'attente',label:'Signaux ignorés'}]}/>}>
    {!list.length?<Empty icon={<Bot size={18}/>} title={agent.log.length?'Aucune décision de ce type':'Aucune décision pour l’instant'}
      text={agent.status==='actif'?'L’agent attend que les conditions d’une stratégie active soient réunies. La surveillance montre où en sont les indicateurs.':'Démarre l’agent : chaque décision apparaîtra ici avec sa raison.'}/>
    :<ul className="qx-log-list" aria-live="polite">{list.slice(0,120).map(row)}</ul>}
  </Panel>;
}

export function AgentView({nav}:{nav:Nav}){
  return <div className="qx-grid agent">
    <div className="qx-col-full"><StatusCard nav={nav}/><Stats/></div>
    <div className="qx-col-full"><Watch/><Journal/></div>
  </div>;
}
