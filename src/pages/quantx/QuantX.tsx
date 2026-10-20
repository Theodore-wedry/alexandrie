import {useEffect, useRef, type KeyboardEvent} from 'react';
import {Bot, FlaskConical, LineChart, Wallet} from 'lucide-react';
import {tickAgent, useAgent} from '../../lib/quantx/aiAgent';
import {marketStatuses, startLive} from '../../lib/quantx/marketData';
import {AgentView} from './Agent';
import {MarketsView, TickerTape} from './Markets';
import {PortfolioView} from './Portfolio';
import {nextLabel, phaseLabel} from './QuantXHeader';
import {StrategiesView} from './Strategies';
import {useNow} from './ui';
import './quantx.css';

type Section='marches'|'strategies'|'agent'|'portefeuille';
const SECTIONS:{id:Section,label:string,path:string,icon:typeof LineChart}[]=[
  {id:'marches',label:'Marchés',path:'/quantx',icon:LineChart},
  {id:'strategies',label:'Stratégies',path:'/quantx/strategies',icon:FlaskConical},
  {id:'agent',label:'Agent',path:'/quantx/agent',icon:Bot},
  {id:'portefeuille',label:'Portefeuille',path:'/quantx/portefeuille',icon:Wallet},
];

/** `/quantx`, `/quantx/actif/NVDA`, `/quantx/strategies`, `/quantx/strategies/NVDA` (nouvelle stratégie sur cet actif), `/quantx/agent`, `/quantx/portefeuille`. */
function parse(route:string):{section:Section,ticker:string|null}{
  const [,,part,arg]=route.split('/');
  if(part==='actif'&&arg)return {section:'marches',ticker:decodeURIComponent(arg)};
  if(part==='strategies'&&arg)return {section:'strategies',ticker:decodeURIComponent(arg)};
  const s=SECTIONS.find(x=>x.id===part);
  return {section:s?.id??'marches',ticker:null};
}

export function QuantXPage({route,nav}:{route:string,nav:(path:string)=>void}){
  const {section,ticker}=parse(route);
  const agent=useAgent(),now=useNow(30_000);
  const scroller=useRef<HTMLDivElement>(null);
  useEffect(()=>startLive(),[]);
  // Chaque section (ou fiche d’actif) s’ouvre en haut de page.
  useEffect(()=>{scroller.current?.scrollTo({top:0})},[section,ticker]);
  // L’agent tourne tant que QuantX est ouvert ; au retour, il rattrape les bougies manquées.
  useEffect(()=>{tickAgent();const id=setInterval(tickAgent,5000);return()=>clearInterval(id)},[]);
  const statuses=marketStatuses(now);
  const keys=(e:KeyboardEvent<HTMLDivElement>)=>{
    const i=SECTIONS.findIndex(s=>s.id===section),d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
    if(!d)return;
    e.preventDefault();
    const next=SECTIONS[(i+d+SECTIONS.length)%SECTIONS.length];
    nav(next.path);
    requestAnimationFrame(()=>document.getElementById(`qx-tab-${next.id}`)?.focus());
  };
  return <div className="quantx">
    <div className="qx-scroll" ref={scroller}>
      {section==='marches'&&<TickerTape nav={nav}/>}
      <div className="qx-bar">
        <div className="qx-tabs" role="tablist" aria-label="Sections de QuantX" onKeyDown={keys}>
          {SECTIONS.map(s=>{const Icon=s.icon,on=s.id===section;return <button key={s.id} id={`qx-tab-${s.id}`} role="tab" aria-selected={on} aria-controls="qx-view" tabIndex={on?0:-1} className={on?'active':''} onClick={()=>nav(s.path)}>
            <Icon size={14}/>{s.label}{s.id==='agent'&&agent.status==='actif'&&<i className="qx-tab-live" aria-label="(actif)"/>}
          </button>})}
        </div>
        <div className="qx-markets" aria-label="État des marchés">
          {statuses.map(s=><span key={s.market} className={`qx-market-chip ${s.phase==='ouvert'?'open':s.phase==='fermé'?'closed':'partial'}`} title={nextLabel(s,now)}><i/>{s.label} · {phaseLabel(s)}</span>)}
        </div>
      </div>
      <div id="qx-view" role="tabpanel" aria-labelledby={`qx-tab-${section}`} className="qx-view" key={section+(ticker??'')}>
        {section==='marches'&&<MarketsView nav={nav} ticker={ticker}/>}
        {section==='strategies'&&<StrategiesView nav={nav} asset={ticker}/>}
        {section==='agent'&&<AgentView nav={nav}/>}
        {section==='portefeuille'&&<PortfolioView nav={nav}/>}
      </div>
    </div>
    {/* Hors de la zone qui défile : le rappel reste visible quelle que soit la section. */}
    <footer className="qx-foot">QuantX est un outil de simulation à but éducatif. Les données, les actualités et les positions sont fictives. Ceci n’est pas un conseil en investissement.</footer>
  </div>;
}
