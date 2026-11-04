import {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {Bell, Menu, PanelLeftOpen} from 'lucide-react';
import '@fontsource/geist/700.css';
import {candlesFor, readings, type Timeframe} from '../../lib/quantx/chart-math';
import {startLive} from '../../lib/quantx/marketData';
import {instrument} from '../../lib/quantx/mock/sim';
import {loadQx, qx, useQx, useQxLoad} from '../../lib/quantx/qx-client';
import type {QxAlert} from '../../lib/quantx/model';
import {fmtNum} from '../../lib/quantx/format';
import {priceOf} from '../../lib/quantx/display';
import {QuantXHeader, type Chrome, type Section} from './QuantXHeader';
import {Accueil} from './Accueil';
import {Portefeuille} from './Portefeuille';
import {Strategies} from './Strategies';
import {Inscription} from './Inscription';
import {Herzig} from './Herzig';
import {News} from './News';
import './quantx.css';

/** Le graphique (Lightweight Charts) n’est chargé qu’à l’ouverture de l’écran Graphiques. */
const Graphiques=lazy(()=>import('./Graphiques').then(m=>({default:m.Graphiques})));

/** `/quantx`, `/quantx/portefeuille`, `/quantx/graphiques/NVDA`, `/quantx/strategies`, `/quantx/news`, `/quantx/herzig`, `/quantx/inscription` (ancien : `/quantx/actif/NVDA`). */
function parse(route:string):{section:Section,ticker:string|null}{
  const [,,part,arg]=route.split('/');
  const ticker=arg?decodeURIComponent(arg):null;
  if(part==='actif'||part==='graphiques')return {section:'graphiques',ticker};
  if(part==='portefeuille'||part==='strategies'||part==='news'||part==='herzig'||part==='inscription')return {section:part,ticker:null};
  return {section:'accueil',ticker:null};
}

const ALERT_TEXT:Record<QxAlert['kind'],string>={rsi_below:'RSI sous',rsi_above:'RSI au-dessus de',price_below:'cours sous',price_above:'cours au-dessus de'};
export const alertLabel=(a:Pick<QxAlert,'ticker'|'kind'|'value'>)=>`${instrument(a.ticker).name} : ${ALERT_TEXT[a.kind]} ${a.kind.startsWith('rsi')?fmtNum(a.value,0):priceOf(a.ticker,a.value)}`;

export function QuantXPage({route,nav,chrome,userId}:{route:string,nav:(path:string)=>void,chrome:Chrome,userId:string}){
  const parsed=parse(route),state=useQx(),load=useQxLoad();
  const [toast,setToast]=useState('');
  const scroller=useRef<HTMLDivElement>(null);
  useEffect(()=>startLive(),[]);
  useEffect(()=>{void loadQx(userId)},[userId]);
  // Premier passage : tant que le profil n’existe pas, QuantX ouvre l’inscription.
  const section:Section=state&&!state.profile?'inscription':parsed.section==='inscription'&&state?.profile?'accueil':parsed.section;
  useEffect(()=>{scroller.current?.scrollTo({top:0})},[section,parsed.ticker]);
  useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(''),5000);return()=>clearTimeout(t)}},[toast]);

  // Alertes : vérifiées toutes les 30 s tant que QuantX est ouvert, sur l’unité de temps choisie.
  const alerts=state?.alerts;
  useEffect(()=>{
    if(!alerts?.some(a=>!a.triggeredAt))return;
    const check=()=>{
      for(const a of alerts.filter(x=>!x.triggeredAt)){
        const r=readings(candlesFor(a.ticker,a.timeframe as Timeframe,Date.now()));
        const v=a.kind.startsWith('rsi')?r.rsi:r.close;
        if(v===null)continue;
        if(a.kind.endsWith('below')?v<a.value:v>a.value){setToast(`Alerte : ${alertLabel(a)}`);void qx.saveAlert({...a,triggeredAt:Date.now()}).catch(()=>{})}
      }
    };
    check();
    const t=setInterval(check,30_000);
    return()=>clearInterval(t);
  },[alerts]);

  let body;
  if(!state)body=load.status==='error'
    ?<div className="qx-state" role="alert"><p>{load.error}</p><button className="qx-btn" onClick={()=>void loadQx(userId)}>Réessayer</button></div>
    :<div className="qx-state" role="status">Chargement de QuantX…</div>;
  else if(section==='inscription')body=<Inscription nav={nav}/>;
  else if(section==='portefeuille')body=<Portefeuille nav={nav} state={state}/>;
  else if(section==='graphiques')body=<Suspense fallback={<div className="qx-state" role="status">Chargement du graphique…</div>}><Graphiques nav={nav} state={state} ticker={parsed.ticker} route={route}/></Suspense>;
  else if(section==='strategies')body=<Strategies nav={nav} state={state}/>;
  else if(section==='news')body=<News nav={nav} state={state}/>;
  else if(section==='herzig')body=<Herzig nav={nav} state={state}/>;
  else body=<Accueil nav={nav} state={state}/>;

  return <div className="quantx">
    {section==='inscription'||!state
      ?<div className="qx-topbar">
        {!chrome.sidebarOpen&&<button className="qx-icon desktop-only" aria-label="Ouvrir la navigation d’Alexandrie" onClick={chrome.openSidebar}><PanelLeftOpen size={18}/></button>}
        <button className="qx-icon mobile-only" aria-label="Ouvrir le menu d’Alexandrie" onClick={chrome.openMobile}><Menu size={20}/></button>
      </div>
      :<QuantXHeader section={section} nav={nav} chrome={chrome}/>}
    <div className="qx-scroll" ref={scroller}>{body}</div>
    {toast&&<div className="qx-toast" role="status"><Bell size={16}/>{toast}</div>}
  </div>;
}
