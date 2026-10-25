import {useEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {ArrowDownLeft, ArrowUpRight, Clock3, LineChart, PiggyBank} from 'lucide-react';
import {agentStats} from '../../lib/quantx/agent-engine';
import {autoValueAt, freshBoost, seedOf} from '../../lib/quantx/boost';
import {fmtDayTime, fmtDuration, fmtEur, fmtNum, fmtPct, fmtQty, fmtSignedEur, fmtTime} from '../../lib/quantx/format';
import {capitalAt, valuation, valueAt} from '../../lib/quantx/ledger';
import {classOf, useQuotes} from '../../lib/quantx/marketData';
import {DAY, instrument} from '../../lib/quantx/mock/sim';
import {holdingLine, priceOf, shortName} from '../../lib/quantx/display';
import {qx} from '../../lib/quantx/qx-client';
import type {QxState} from '../../lib/quantx/model';
import type {Trade} from '../../lib/quantx/types';
import {CashSheet, payLogo} from './OrderSheet';
import {AssetLogo, Delta, Disclaimer, Pills, Sheet, useNow} from './ui';

type Period='1J'|'1S'|'1M'|'3M'|'1A'|'Tout';
const SPAN:Record<Exclude<Period,'Tout'>,number>={'1J':DAY,'1S':7*DAY,'1M':30*DAY,'3M':91*DAY,'1A':365*DAY};
const SOURCE:Record<Trade['source'],string>={agent:'par Herzig',manuel:'manuel',herzig:'par Herzig'};

export function Portefeuille({nav,state}:{nav:(p:string)=>void,state:QxState}){
  // Rafraîchi chaque seconde juste après un achat d’Herzig en données fictives (passage du rouge au vert à 10 s).
  const quotes=useQuotes(),now=useNow(freshBoost(state.portfolio,Date.now())?1_000:20_000);
  const [period,setPeriod]=useState<Period>('Tout');
  const [cashSheet,setCashSheet]=useState<'ajout'|'retrait'|null>(null);
  const [allHistory,setAllHistory]=useState(false);
  const [confirmReset,setConfirmReset]=useState(false);
  const [notice,setNotice]=useState('');
  const pf=state.portfolio;
  const v=valuation(pf,now,Object.keys(quotes).length?quotes:undefined);
  const [whole,cents]=fmtEur(v.value).split(',');
  const open=(t:string)=>nav(`/quantx/graphiques/${encodeURIComponent(t)}`);

  // Répartition : actions US, actions européennes, ETF, crypto, liquidités.
  const groups=new Map<string,number>();
  for(const r of v.rows){const i=instrument(r.ticker),g=i.kind==='crypto'?'Crypto':classOf(r.ticker)==='ETF Monde'?'ETF Monde':i.market==='us'?'Actions US':'Actions EU';groups.set(g,(groups.get(g)??0)+r.valueEur)}
  const COLORS:Record<string,string>={'Actions US':'var(--qx-c1)','Crypto':'var(--qx-c2)','Actions EU':'var(--qx-c3)','ETF Monde':'var(--qx-c4)','Liquidités':'var(--qx-cash)'};
  const alloc=[...[...groups].sort((a,b)=>b[1]-a[1]),['Liquidités',v.cash] as [string,number]].map(([name,val])=>({name,pct:v.value?val/v.value*100:0,color:COLORS[name]}));

  const history=[
    ...pf.trades.map(t=>({kind:'trade' as const,at:t.at,t})),
    ...(pf.deposits??[]).map(d=>({kind:'deposit' as const,at:d.at,d})),
    ...(pf.auto?.closed??[]).map(o=>({kind:'auto' as const,at:o.closeAt,o})),
  ].sort((a,b)=>b.at-a.at);
  const seed=seedOf(pf),autoOpen=[...(pf.auto?.open??[])].sort((a,b)=>a.closeAt-b.closeAt);
  const active=state.strategies.filter(s=>s.status==='active');
  const plan=state.plans.find(p=>p.status==='actif');

  return <main className="qx-main narrow">
    {/* Valeur, actions rapides et courbe dans une seule carte compacte : positions et répartition restent visibles dès l’arrivée. */}
    <section aria-label="Valeur du portefeuille" className="qx-card qx-pf-top">
      <div className="qx-pf-head">
        <div className="qx-hero">
          <span>Portefeuille démo · EUR{pf.boost?' · données fictives':''}</span>
          <strong>{whole}<small>,{cents}</small></strong>
          <p className={v.dayPnl>=0?'qx-delta up':'qx-delta down'}>{fmtSignedEur(v.dayPnl)} ({fmtPct(v.dayPct)}) <em>aujourd’hui</em></p>
          <p className={v.pnl>=0?'qx-delta up':'qx-delta down'}>{fmtSignedEur(v.pnl)} ({fmtPct(v.pnlPct)}) <em>depuis le début</em></p>
        </div>
        <div className="qx-actions" aria-label="Actions rapides" role="group">
          <button onClick={()=>setCashSheet('ajout')}><span><ArrowDownLeft size={20}/></span>Ajouter</button>
          <button onClick={()=>setCashSheet('retrait')}><span><ArrowUpRight size={20}/></span>Retirer</button>
          <button onClick={()=>nav('/quantx/strategies')}><span><LineChart size={20}/></span>Stratégie</button>
          <button onClick={()=>nav('/quantx/herzig')}><span><Clock3 size={20}/></span>Agent</button>
        </div>
      </div>
      <Curve state={state} period={period} now={now} value={v.value}/>
      <div className="qx-periods"><Pills label="Période" options={['1J','1S','1M','3M','1A','Tout'] as const} value={period} onChange={setPeriod} tone="none" size="sm"/></div>
    </section>
    {notice&&<p className="qx-note" role="status" style={{textAlign:'center',marginTop:16}}>{notice}</p>}

    <div className="qx-cols">
      <section aria-label="Positions" className="qx-card qx-col-main" style={{gap:0}}>
        <div className="qx-card-head" style={{marginBottom:12}}><h2 className="md">Positions</h2><span>{v.rows.length+autoOpen.length} position{v.rows.length+autoOpen.length>1?'s':''} · liquidités {fmtEur(v.cash)}</span></div>
        {v.rows.map(r=><button key={r.ticker} className="qx-pos" onClick={()=>open(r.ticker)}>
          <AssetLogo symbol={r.ticker} size={44}/>
          <div><b>{instrument(r.ticker).name}</b><small>{holdingLine(r.ticker,r.qty)}</small>{r.reason&&<small className="reason">Herzig : {r.reason}</small>}</div>
          <div><b>{fmtEur(r.valueEur)}</b><Delta value={r.pnlPct} amount={r.pnlEur}/></div>
        </button>)}
        {autoOpen.length>0&&<div className="qx-auto">
          <div className="qx-auto-head"><b>Positions automatiques</b><span className="qx-badge">Données fictives</span><small>une par heure, revendue 6 h après</small></div>
          {autoOpen.map(o=>{const val=autoValueAt(seed,o,now),pnl=val-o.sizeEur;return <button key={o.n} className="qx-pos" onClick={()=>open(o.ticker)}>
            <AssetLogo symbol={o.ticker} size={44}/>
            <div><b>{instrument(o.ticker).name}</b><small>Ouverte à {fmtTime(o.openAt)} · revente dans {fmtDuration(o.closeAt-now)}</small></div>
            <div><b>{fmtEur(val)}</b><Delta value={pnl/o.sizeEur*100} amount={pnl}/></div>
          </button>})}
        </div>}
        {!v.rows.length&&!autoOpen.length&&<p className="qx-empty">Aucune position pour l’instant. Achète un actif depuis son graphique, lance une stratégie ou laisse Herzig te proposer un plan.</p>}
      </section>

      <div className="qx-col-side">
        {active.length?<StrategyCard state={state} nav={nav} now={now}/>
        :plan?<button className="qx-card qx-hz" onClick={()=>nav('/quantx/herzig')}>
          <span>Herzig · plan en marche</span><h3>{plan.title}</h3>
          <p>{plan.slices.map(s=>`${s.pct} % ${s.label}`).join(' · ')}</p>
          <div className="qx-stats"><div><span>Versement</span><b>{fmtEur(plan.monthlyEur,0)}</b></div><div><span>Garde-fou</span><b>−{plan.guardrailPct} %</b></div><div><span>Horizon</span><b>{plan.horizonYears} ans</b></div></div>
          {plan.nextContribution>0&&<footer>Prochain versement le {new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',timeZone:'Europe/Paris'}).format(plan.nextContribution)}</footer>}
        </button>
        :<button className="qx-card qx-hz" onClick={()=>nav('/quantx/herzig')}>
          <span>Herzig</span><h3>Laisse Herzig construire ton plan</h3>
          <p>Trois questions sur ton budget et ta façon d’investir, puis une proposition claire que tu valides ou non.</p>
        </button>}

        <section aria-label="Répartition" className="qx-card">
          <h2 style={{fontSize:20,letterSpacing:'-.01em',marginBottom:18}}>Répartition</h2>
          <div className="qx-alloc-bar" aria-hidden="true">{alloc.filter(a=>a.pct>0).map(a=><span key={a.name} style={{width:`${a.pct}%`,background:a.color}}/>)}</div>
          <div className="qx-alloc-list">{alloc.map(a=><div key={a.name}><span><i className="qx-swatch" style={{background:a.color}}/>{a.name}</span><span>{fmtNum(a.pct,0)} %</span></div>)}</div>
        </section>
      </div>
    </div>

    <section aria-label="Historique des ordres" className="qx-card" style={{marginTop:24}}>
      <div className="qx-card-head"><h2 className="md">Historique</h2>{history.length>6&&<button className="qx-link" onClick={()=>setAllHistory(x=>!x)}>{allHistory?'Voir moins':`Tout voir (${history.length})`}</button>}</div>
      {(allHistory?history:history.slice(0,6)).map(h=>h.kind==='auto'?<div key={`a${h.o.n}`} className="qx-order">
        <AssetLogo symbol={h.o.ticker} size={40}/>
        <div><b>Trade automatique · {shortName(h.o.ticker)}</b><small>{when(h.o.openAt,now)} → {fmtTime(h.o.closeAt)} · {priceOf(h.o.ticker,h.o.entry)} → {priceOf(h.o.ticker,h.o.exit)} · données fictives</small></div>
        <strong className={h.o.pnlEur>=0?'qx-delta up':'qx-delta down'}>{fmtSignedEur(h.o.pnlEur)}</strong>
      </div>:h.kind==='trade'?<div key={h.t.id} className="qx-order">
        <AssetLogo symbol={h.t.ticker} size={40}/>
        <div><b>{h.t.side==='achat'?'Achat':'Vente'} · {fmtQty(h.t.qty)} {shortName(h.t.ticker)}</b><small>{when(h.at,now)} · {SOURCE[h.t.source]}{h.t.pnlEur!==undefined?` · ${fmtSignedEur(h.t.pnlEur)} réalisé`:''}</small></div>
        <strong>{h.t.side==='achat'?'−':'+'}{fmtEur(h.t.side==='achat'?h.t.valueEur+h.t.feeEur:h.t.valueEur-h.t.feeEur)}</strong>
      </div>:<div key={`d${h.at}`} className="qx-order">
        {h.d.label.startsWith('Versement programmé')
          ?<><span className="qx-deposit" aria-hidden="true"><PiggyBank size={18}/></span>
            <div><b>Versement programmé</b><small>{when(h.at,now)} · {h.d.label.replace('Versement programmé · ','')}</small></div></>
          :<>{methodOf(h.d.label)?<img className="qx-pay-logo" src={payLogo(methodOf(h.d.label)!)} width={40} height={26} alt=""/>:<span className="qx-deposit" aria-hidden="true">{h.d.amount<0?<ArrowUpRight size={18}/>:<ArrowDownLeft size={18}/>}</span>}
            <div><b>{h.d.amount<0?'Retrait':'Ajout d’argent'}</b><small>{when(h.at,now)} · {h.d.label.replace(/^(Ajout|Retrait) · /,'').replace(/^(Ajout depuis|Retrait vers) la carte/,'Visa').replace(/^(Ajout|Retrait) d’argent démo$/,'Argent démo')}</small></div></>}
        <strong>{h.d.amount<0?'−':'+'}{fmtEur(Math.abs(h.d.amount))}</strong>
      </div>)}
      {!history.length&&<p className="qx-empty">Aucun ordre pour l’instant.</p>}
    </section>

    <div className="qx-reset"><button className="qx-link" onClick={()=>setConfirmReset(true)}>Repartir de {fmtEur(state.profile?.startCapital??10_000,0)} (portefeuille démo)</button></div>
    <Disclaimer>{pf.boost?'Version test · données fictives · pas un conseil en investissement':undefined}</Disclaimer>

    {cashSheet&&<CashSheet direction={cashSheet} onClose={()=>setCashSheet(null)} onDone={setNotice}/>}
    {confirmReset&&<Sheet title="Repartir de zéro ?" onClose={()=>setConfirmReset(false)}>
      <p className="qx-note" style={{fontSize:14,color:'var(--qx-soft)'}}>Le portefeuille démo revient à {fmtEur(state.profile?.startCapital??10_000,0)} de liquidités. Les positions, l’historique et les comptes rendus sont effacés ; les stratégies actives et le plan sont mis en pause. Ton profil est conservé.</p>
      <div className="qx-sheet-actions" style={{marginTop:18}}>
        <button className="qx-btn ghost" onClick={()=>setConfirmReset(false)}>Annuler</button>
        <button className="qx-btn light" onClick={()=>{void qx.reset().then(()=>{setConfirmReset(false);setNotice(`Portefeuille démo remis à ${fmtEur(state.profile?.startCapital??10_000,0)}.`)},e=>setNotice(e.message))}}>Repartir de zéro</button>
      </div>
    </Sheet>}
  </main>;
}

/** Moyen de paiement d’un ajout ou d’un retrait, d’après son libellé (anciens libellés : carte Visa). */
const methodOf=(label:string)=>/argent démo/.test(label)?null:/Mastercard/.test(label)?'mastercard':/Apple Pay/.test(label)?'applepay':/Google Pay/.test(label)?'googlepay':'visa';

const dayFmt=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});
function when(t:number,now:number){
  const d=Math.floor(now/DAY)-Math.floor(t/DAY);
  return d===0?`Aujourd’hui ${fmtTime(t)}`:d===1?`Hier ${fmtTime(t)}`:dayFmt.format(t);
}

/** Pas des points selon la période : 5 min sur un jour, une heure sur une semaine, un jour au-delà (aucun lissage). */
const stepFor=(span:number)=>span<=DAY*1.01?300_000:span<=7*DAY*1.01?3_600_000:DAY;
type Mark={t:number,v:number,text:string,up:boolean};

/**
 * Courbe de la valeur du portefeuille (versements retirés : elle montre la performance, pas les apports), au-dessus (vert)
 * ou au-dessous (rouge) du capital de départ, avec réticule précis et marqueurs des ordres.
 */
function Curve({state,period,now,value}:{state:QxState,period:Period,now:number,value:number}){
  const pf=state.portfolio;
  const slot=Math.floor(now/60_000);
  const perf=(t:number)=>valueAt(pf,t)-(capitalAt(pf,t)-pf.initial);
  const {points,marks}=useMemo(()=>{
    const from=Math.max(pf.startedAt,period==='Tout'?pf.startedAt:now-SPAN[period]),span=Math.max(now-from,60_000),step=stepFor(span);
    const ts:number[]=[];for(let t=Math.ceil(from/step)*step;t<now;t+=step)ts.push(t);
    if(!ts.length||ts[0]>from)ts.unshift(from);
    const points=ts.map(t=>({t,v:perf(t)}));
    // Ordres sur la période ; trades automatiques seulement sur un jour ou une semaine (sinon trop nombreux).
    const fine=span<=7*DAY*1.01,marks:Mark[]=[
      ...pf.trades.filter(t=>t.at>=from).map(t=>({t:t.at,text:`${t.side==='achat'?'Achat':'Vente'} · ${fmtQty(t.qty)} ${shortName(t.ticker)}${t.pnlEur!==undefined?` · ${fmtSignedEur(t.pnlEur)}`:''}`,up:t.side==='achat'||(t.pnlEur??0)>=0})),
      ...(fine?(pf.auto?.closed??[]).concat(pf.auto?.open??[]).flatMap(o=>[
        ...(o.openAt>=from?[{t:o.openAt,text:`Ouverture auto · ${shortName(o.ticker)} · ${fmtEur(o.sizeEur,0)}`,up:true}]:[]),
        ...(o.closeAt>=from&&o.closeAt<=now?[{t:o.closeAt,text:`Clôture auto · ${shortName(o.ticker)} · ${fmtSignedEur(o.pnlEur)}`,up:o.pnlEur>=0}]:[]),
      ]):[]),
    ].map(m=>({...m,v:perf(m.t)}));
    return {points,marks};
  },[pf,period,slot]);
  const all=[...points,{t:now,v:value-(capitalAt(pf,now)-pf.initial)}];
  const box=useRef<HTMLDivElement>(null);
  const [W,setW]=useState(1000);
  useEffect(()=>{const el=box.current;if(!el)return;const ro=new ResizeObserver(([e])=>setW(Math.max(200,e.contentRect.width)));ro.observe(el);return()=>ro.disconnect()},[]);
  const [hover,setHover]=useState<number|null>(null);
  const H=170,t0=all[0].t,t1=all[all.length-1].t,base=pf.initial;
  const vals=all.map(p=>p.v),lo=Math.min(base,...vals),hi=Math.max(base,...vals),pad=(hi-lo)*.12||Math.max(1,hi*.002);
  const x=(t:number)=>(t-t0)/Math.max(1,t1-t0)*W,y=(v:number)=>H-((v-lo+pad)/(hi-lo+2*pad))*H,yb=y(base);
  const line=all.map((p,i)=>`${i?'L':'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const area=`${line} L${x(t1).toFixed(1)} ${yb.toFixed(1)} L${x(t0).toFixed(1)} ${yb.toFixed(1)} Z`;
  const move=(e:PointerEvent<HTMLDivElement>)=>{
    const r=box.current!.getBoundingClientRect(),t=t0+(e.clientX-r.left)/r.width*(t1-t0);
    let best=0;for(let i=1;i<all.length;i++)if(Math.abs(all[i].t-t)<Math.abs(all[best].t-t))best=i;
    setHover(best);
  };
  const h=hover!==null?all[hover]:null,first=all[0].v;
  const mark=h?marks.find(m=>Math.abs(x(m.t)-x(h.t))<8):null;
  const id=`qx-c${period}`;
  const label=`Valeur du portefeuille, ${period==='Tout'?'depuis le début':`sur ${period}`} : ${fmtPct((all[all.length-1].v/first-1)*100)}`;
  return <section aria-label="Évolution" className="qx-curve">
    <div ref={box} className="qx-curve-box" onPointerMove={move} onPointerLeave={()=>setHover(null)}>
      <svg role="img" aria-label={label} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <clipPath id={`${id}-up`}><rect x={0} y={-10} width={W} height={Math.max(0,yb+10)}/></clipPath>
          <clipPath id={`${id}-down`}><rect x={0} y={yb} width={W} height={Math.max(0,H-yb+10)}/></clipPath>
        </defs>
        <line x1={0} x2={W} y1={yb} y2={yb} stroke="rgba(255,255,255,0.22)" strokeDasharray="4 5"/>
        <text x={W-4} y={yb-6} textAnchor="end" className="qx-curve-base">Capital de départ · {fmtEur(base,0)}</text>
        {(['up','down'] as const).map(side=><g key={side} clipPath={`url(#${id}-${side})`}>
          <path d={area} fill={side==='up'?'var(--qx-up)':'var(--qx-down)'} fillOpacity={.1}/>
          <path d={line} fill="none" stroke={side==='up'?'var(--qx-up)':'var(--qx-down)'} strokeWidth={2} strokeLinejoin="round"/>
        </g>)}
        {marks.map((m,k)=><circle key={k} cx={x(m.t)} cy={y(m.v)} r={3.2} fill="var(--qx-card)" stroke={m.up?'var(--qx-up)':'var(--qx-down)'} strokeWidth={1.6}/>)}
        {h&&<><line x1={x(h.t)} x2={x(h.t)} y1={0} y2={H} stroke="rgba(255,255,255,0.3)" strokeDasharray="3 4"/>
          <line x1={0} x2={W} y1={y(h.v)} y2={y(h.v)} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 4"/>
          <circle cx={x(h.t)} cy={y(h.v)} r={4.5} fill={h.v>=base?'var(--qx-up)':'var(--qx-down)'} stroke="var(--qx-card)" strokeWidth={2}/></>}
      </svg>
      {h&&<div className="qx-curve-tip" style={{left:Math.min(Math.max(x(h.t),90),W-90)}}>
        <b>{fmtEur(h.v)}</b>
        <span>{fmtDayTime(h.t)}</span>
        <span className={h.v-first>=0?'qx-delta up':'qx-delta down'}>{fmtSignedEur(h.v-first)} ({fmtPct((h.v/first-1)*100)}) sur la période</span>
        {mark&&<em>{mark.text}</em>}
      </div>}
    </div>
  </section>;
}

/** Carte de la stratégie en marche avec l’agent : rendement, nombre d’ordres, réussite, dernière décision. */
function StrategyCard({state,nav,now}:{state:QxState,nav:(p:string)=>void,now:number}){
  const quotes=useQuotes();
  const active=state.strategies.filter(s=>s.status==='active');
  const s=agentStats(state.agent,state.portfolio,quotes,now);
  const last=[...state.agent.log].reverse().find(e=>e.side!=='attente');
  return <button className="qx-card qx-hz" onClick={()=>nav('/quantx/strategies')}>
    <span>Agent · {active.length>1?`${active.length} stratégies en marche`:'stratégie en marche'}</span>
    <h3>{active.map(a=>a.name).join(', ')}</h3>
    <p>{active[0].summary||active[0].notes}</p>
    <div className="qx-stats">
      <div><span>Rendement</span><b className={s.pnlPct>=0?'qx-delta up':'qx-delta down'}>{fmtSignedEur(s.pnl)} ({fmtPct(s.pnlPct,1)})</b></div>
      <div><span>Ordres</span><b>{s.trades}</b></div>
      <div><span>Réussite</span><b>{s.winRate===null?'—':`${fmtNum(s.winRate,0)} %`}</b></div>
    </div>
    <footer>{last?`${fmtDayTime(last.at)} · ${last.side==='achat'?'achat':'vente'} de ${fmtQty(last.qty)} ${shortName(last.ticker)}`:'Aucune décision pour l’instant : l’agent attend un signal.'}</footer>
  </button>;
}
