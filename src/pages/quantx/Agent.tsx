import {useEffect, useMemo, useRef, useState} from 'react';
import {Bot, Pause, Play, Square} from 'lucide-react';
import {ConfirmModal} from '../../components/Modal';
import {pauseAgent, resumeAgent, startAgent, stopAgent, useAgent, useStrategies} from '../../lib/quantx/aiAgent';
import {agentStats, snapshot} from '../../lib/quantx/agent-engine';
import {fmtDayTime, fmtDuration, fmtNum, fmtPct, fmtQty, fmtRelative, fmtSignedEur, fmtTimeSec} from '../../lib/quantx/format';
import {getInstrument, useQuotes} from '../../lib/quantx/marketData';
import {usePortfolio} from '../../lib/quantx/portfolio';
import {INDICATORS, LIBRARY} from '../../lib/quantx/strategies';
import type {AgentEvent, AgentStatus} from '../../lib/quantx/types';
import {fmtQuote} from './Markets';
import {RiskBadge} from './Strategies';
import {Delta, Empty, Kpi, Panel, Segmented, Skeleton, tone, useNow} from './ui';

type Nav=(path:string)=>void;
const STATUS:Record<AgentStatus,string>={actif:'Actif',pause:'En pause',arrêté:'Arrêté'};
const label=(t:string)=>getInstrument(t)?.label??t;

function StatusCard({nav}:{nav:Nav}){
  const agent=useAgent(),saved=useStrategies(),now=useNow(10_000);
  const options=[...saved,...LIBRARY];
  const [choice,setChoice]=useState(agent.strategy?.id??options[0]?.id??'');
  const [confirm,setConfirm]=useState(false);
  const chosen=options.find(s=>s.id===choice);
  const running=agent.status!=='arrêté'&&agent.strategy;
  return <Panel id="qx-agent-status" title={<><Bot size={16}/>Agent de trading</>} kicker="Exécute ta stratégie sur bougies de 5 min · argent fictif" className="qx-agent-status">
    <div className="qx-agent-state">
      <span className={`qx-state ${agent.status}`}><i aria-hidden="true"/>{STATUS[agent.status]}</span>
      {running?<div className="qx-agent-info">
        <strong>{agent.strategy!.name}</strong>
        <span>{agent.strategy!.assets.map(label).join(', ')} · lancé le {fmtDayTime(agent.startedAt)} ({fmtDuration(now-agent.startedAt)})</span>
        <span className="qx-muted small">{agent.status==='actif'?`Dernière analyse ${fmtRelative(agent.lastBar,now)}. Les bougies manquées pendant ton absence sont rattrapées à l’ouverture de QuantX (48 h au plus).`:'En pause : aucune bougie n’est analysée, la période ne sera pas rattrapée.'}</span>
      </div>:<div className="qx-agent-info">
        <strong>Aucune stratégie en cours</strong>
        <span className="qx-muted">Choisis une stratégie et lance l’agent : il passera des ordres fictifs dans ton portefeuille démo.</span>
      </div>}
    </div>
    <div className="qx-agent-controls">
      {!running&&<>
        <select value={choice} onChange={e=>setChoice(e.target.value)} aria-label="Stratégie à exécuter">
          {saved.length>0&&<optgroup label="Mes stratégies">{saved.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
          <optgroup label="Bibliothèque">{LIBRARY.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
        </select>
        <button className="qx-btn primary" disabled={!chosen} onClick={()=>chosen&&startAgent(chosen)}><Play size={14}/>Lancer</button>
        {chosen&&<RiskBadge risk={chosen.risk}/>}
      </>}
      {running&&agent.status==='actif'&&<button className="qx-btn" onClick={pauseAgent}><Pause size={14}/>Pause</button>}
      {running&&agent.status==='pause'&&<button className="qx-btn primary" onClick={resumeAgent}><Play size={14}/>Reprendre</button>}
      {running&&<button className="qx-btn danger" onClick={()=>setConfirm(true)}><Square size={13}/>Arrêter</button>}
      {!running&&<button className="qx-link" onClick={()=>nav('/quantx/strategies')}>Créer une stratégie</button>}
    </div>
    {confirm&&<ConfirmModal danger title="Arrêter l’agent ?" body="L’agent cesse d’analyser le marché. Les positions qu’il a ouvertes restent dans ton portefeuille démo : tu peux les vendre depuis l’onglet Portefeuille." confirm="Arrêter l’agent" onConfirm={stopAgent} onClose={()=>setConfirm(false)}/>}
  </Panel>;
}

function Stats(){
  const agent=useAgent(),pf=usePortfolio(),quotes=useQuotes();
  if(!agent.startedAt)return null;
  const s=agentStats(agent,pf,quotes,Date.now());
  return <div className="qx-kpis qx-agent-kpis">
    <Kpi label="Ordres passés" value={s.trades} sub={`${s.closed} position${s.closed>1?'s':''} clôturée${s.closed>1?'s':''}`}/>
    <Kpi label="Taux de réussite" value={s.winRate===null?'—':`${fmtNum(s.winRate,0)} %`} sub="Ventes gagnantes"/>
    <Kpi label="Performance depuis le lancement" value={<Delta value={s.pnlPct}>{fmtPct(s.pnlPct)}</Delta>} sub={<span className={tone(s.pnl)}>{fmtSignedEur(s.pnl)}</span>}/>
  </div>;
}

/** Valeurs actuelles des conditions, actif par actif : l’agent reste lisible même sans ordre. */
function Watch(){
  const agent=useAgent(),now=useNow(10_000);
  const rows=useMemo(()=>agent.status==='actif'?snapshot(agent,now):[],[agent,now]);
  if(agent.status!=='actif'||!agent.strategy)return null;
  return <Panel id="qx-agent-watch" title="Surveillance" kicker="Dernière bougie de 5 min close">
    {!rows.length?<Skeleton rows={4}/>:<div className="qx-table-wrap"><table className="qx-table qx-watch-table">
      <thead><tr><th>Actif</th><th>Conditions d’entrée</th><th>Conditions de sortie</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.ticker}>
        <td><b>{label(r.ticker)}</b>{r.at>0&&<small className="qx-muted"> {fmtRelative(r.at,now)}</small>}</td>
        {[r.entry,r.exit].map((list,k)=><td key={k}>{!list.length?<span className="qx-muted">—</span>:list.map((x,j)=><span key={j} className={`qx-cond-chip ${x.met?'met':''}`}>
          <span aria-hidden="true">{x.met?'●':'○'}</span>{INDICATORS[x.c.indicator].label} <b className="num">{x.v===null?'n.d.':fmtNum(x.v,1)}</b> {x.c.op} {fmtNum(x.c.value,1)}<span className="sr-only">{x.met?' (remplie)':' (non remplie)'}</span>
        </span>)}</td>)}
      </tr>)}</tbody>
    </table></div>}
  </Panel>;
}

function Journal(){
  const agent=useAgent();
  const [filter,setFilter]=useState<'tout'|'achat'|'vente'>('tout');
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
      <span className={`qx-side ${e.side}`}>{e.side==='achat'?'▲ Achat':'▼ Vente'}</span>
      <b>{i.label}</b>
      <span className="num">{fmtQty(e.qty)} × {fmtQuote(i,e.price)}</span>
      {e.pnlEur!==undefined&&<span className={`num qx-pnl ${tone(e.pnlEur)}`}>{fmtSignedEur(e.pnlEur)}</span>}
    </div>
    <p>{e.reason}</p>
  </li>};
  return <Panel id="qx-agent-log" title="Journal" kicker="En temps réel · raisons rédigées par l’agent" className="qx-journal"
    actions={<Segmented small label="Filtrer le journal" value={filter} onChange={setFilter} options={[{id:'tout',label:'Tout'},{id:'achat',label:'Achats'},{id:'vente',label:'Ventes'}]}/>}>
    {!list.length?<Empty icon={<Bot size={18}/>} title={agent.log.length?'Aucun ordre de ce type':'Aucun ordre pour l’instant'}
      text={agent.status==='actif'?'L’agent attend que les conditions de sa stratégie soient réunies. La surveillance ci-dessus montre où en sont les indicateurs.':'Lance l’agent : chaque ordre apparaîtra ici avec sa raison.'}/>
    :<ul className="qx-log-list" aria-live="polite">{list.slice(0,120).map(row)}</ul>}
  </Panel>;
}

export function AgentView({nav}:{nav:Nav}){
  return <div className="qx-grid agent">
    <div className="qx-col-full"><StatusCard nav={nav}/><Stats/></div>
    <div className="qx-col-full"><Watch/><Journal/></div>
  </div>;
}
