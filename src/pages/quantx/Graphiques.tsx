import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {Bell, Check, CandlestickChart, Crosshair, Eraser, LineChart, LocateFixed, Maximize2, Minimize2, Minus as HLine, MoveUpRight, PenLine, Plus, Ruler, Search, Star, Trash2, Type, X} from 'lucide-react';
import {simulate} from '../../lib/quantx/agent-engine';
import {SPAN} from '../../lib/quantx/backtest';
import {fresh} from '../../lib/quantx/ledger';
import type {StrategyRules} from '../../lib/quantx/types';
import {candlesFor, TIMEFRAMES, type Timeframe} from '../../lib/quantx/chart-math';
import {fmtNum, fmtQty} from '../../lib/quantx/format';
import {useQuotes} from '../../lib/quantx/marketData';
import {instrument, priceAt, toEur} from '../../lib/quantx/mock/sim';
import {INSTRUMENTS} from '../../lib/quantx/mock/instruments';
import {INDICATOR_COLORS, type AlertKind, type HerzigAction, type IndicatorKind, type QxState, type StandardIndicator} from '../../lib/quantx/model';
import {qx} from '../../lib/quantx/qx-client';
import {priceOf} from '../../lib/quantx/display';
import {alertLabel} from './QuantX';
import {AssetSearch} from './QuantXHeader';
import {HerzigChat, useHerzig} from './HerzigChat';
import {STANDARD, TradingChart, type Drawing, type Signal, type Tool} from './TradingChart';
import {AssetLogo, Delta, Disclaimer, HerzigMark, HerzigName} from './ui';
import {BracketSheet, OrderSheet} from './OrderSheet';

const TOOLS:{id:Tool|'trash',label:string,icon:typeof Crosshair}[]=[
  {id:'cross',label:'Réticule',icon:Crosshair},{id:'trend',label:'Ligne de tendance',icon:PenLine},{id:'hline',label:'Ligne horizontale',icon:HLine},
  {id:'ray',label:'Demi-droite',icon:MoveUpRight},{id:'fib',label:'Retracement de Fibonacci',icon:LineChart},{id:'brush',label:'Pinceau',icon:Eraser},
  {id:'text',label:'Texte',icon:Type},{id:'ruler',label:'Mesure',icon:Ruler},{id:'trash',label:'Supprimer les tracés',icon:Trash2},
];
const KINDS:{id:IndicatorKind,label:string}[]=[{id:'ema',label:'Moyenne exponentielle'},{id:'sma',label:'Moyenne simple'},{id:'high',label:'Plus haut sur N bougies'},{id:'low',label:'Plus bas sur N bougies'}];
const COLOR_NAMES=['Rose','Orange','Bleu','Violet','Blanc'];
const ALERT_KINDS:{id:AlertKind,label:string}[]=[{id:'rsi_below',label:'RSI 14 sous'},{id:'rsi_above',label:'RSI 14 au-dessus de'},{id:'price_below',label:'Cours sous'},{id:'price_above',label:'Cours au-dessus de'}];

/** Préférences d’affichage gardées dans ce navigateur (unité, indicateurs, tracés) : de simples confort, pas des données. */
function local<T>(key:string,fallback:T):T{try{const v=localStorage.getItem(`qx-${key}`);return v?JSON.parse(v) as T:fallback}catch{return fallback}}
function keep(key:string,value:unknown){try{localStorage.setItem(`qx-${key}`,JSON.stringify(value))}catch{}}

export function Graphiques({nav,state,ticker:routeTicker}:{nav:(p:string)=>void,state:QxState,ticker:string|null,route:string}){
  const known=routeTicker&&INSTRUMENTS.some(i=>i.ticker===routeTicker)?routeTicker:null;
  const ticker=known??local('ticker','NVDA');
  const [tf,setTf]=useState<Timeframe>(()=>local('tf','1J'));
  const [type,setType]=useState<'candles'|'line'>('candles');
  // À l’arrivée, graphique propre : aucun indicateur affiché (on les ajoute au besoin, rien n’est gardé d’une visite à l’autre).
  const [shown,setShown]=useState<Set<StandardIndicator>>(()=>new Set());
  const [hidden,setHidden]=useState<Set<string>>(()=>new Set(state.indicators.map(i=>i.id)));
  const [big,setBig]=useState(false);
  const [tool,setTool]=useState<Tool>('cross');
  const [pop,setPop]=useState<'menu'|'alert'|'asset'|'tab'|null>(null);
  const [create,setCreate]=useState(()=>location.hash==='#creer');
  const [drawings,setDrawings]=useState<Drawing[]>([]);
  const [tick,setTick]=useState(0);
  const [fit,setFit]=useState(0);
  const [order,setOrder]=useState<'achat'|'vente'|null>(null);
  const [protect,setProtect]=useState(false);
  // Onglets de graphiques, comme des onglets de navigateur : l’actif ouvert y est toujours.
  const [tabs,setTabs]=useState<string[]>(()=>local<string[]>('tabs',[]).filter(t=>INSTRUMENTS.some(i=>i.ticker===t)));
  const shownTabs=tabs.includes(ticker)?tabs:[...tabs,ticker];
  useEffect(()=>{if(!tabs.includes(ticker))setTabs(t=>[...t,ticker].slice(-8))},[ticker,tabs]);
  useEffect(()=>{keep('tabs',tabs)},[tabs]);
  const openTab=(t:string)=>nav(`/quantx/graphiques/${encodeURIComponent(t)}`);
  const closeTab=(t:string)=>{
    const rest=shownTabs.filter(x=>x!==t);
    if(!rest.length)return;
    setTabs(rest);
    if(t===ticker)openTab(rest[Math.max(0,shownTabs.indexOf(t)-1)]);
  };
  const [notice,setNotice]=useState('');
  useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t)}},[notice]);
  const quotes=useQuotes();
  useEffect(()=>{keep('ticker',ticker)},[ticker]);
  useEffect(()=>{keep('tf',tf)},[tf]);
  // « Voir en grand » : Échap revient à la taille normale.
  useEffect(()=>{if(!big)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setBig(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[big]);
  useEffect(()=>{setDrawings(local(`draw-${ticker}-${tf}`,[]))},[ticker,tf]);
  const saveDrawings=(d:Drawing[])=>{setDrawings(d);keep(`draw-${ticker}-${tf}`,d)};
  // Nouvelles bougies : toutes les 20 s en unités de minutes, toutes les 2 min sinon.
  useEffect(()=>{const t=setInterval(()=>setTick(x=>x+1),['1J','1S'].includes(tf)?120_000:20_000);return()=>clearInterval(t)},[tf]);
  const candles=useMemo(()=>candlesFor(ticker,tf,Date.now()),[ticker,tf,tick]);
  const customs=state.indicators.filter(i=>!hidden.has(i.id));
  const held=state.portfolio.positions.find(p=>p.ticker===ticker&&p.source==='manuel');
  const bracket=state.brackets.find(b=>b.ticker===ticker);
  // Gain ou perte de la position au cours affiché, frais inclus.
  const heldPnl=held?(()=>{const v=toEur((quotes[ticker]?.price??priceAt(ticker,Date.now()))*held.qty,instrument(ticker).currency,Date.now());return {eur:v-held.costEur,pct:(v/held.costEur-1)*100}})():null;

  // Signaux d’une stratégie (lien « Voir les signaux sur le graphique ») : ordres de son test sur 6 mois, pour cet actif.
  const strategyId=/#strategie-([0-9a-f-]{36})/i.exec(location.hash)?.[1]??null;
  const strategy=state.strategies.find(s=>s.id===strategyId&&s.assets.includes(ticker));
  const [strategySignals,setStrategySignals]=useState<Signal[]>([]);
  useEffect(()=>{
    if(!strategy){setStrategySignals([]);return}
    // Calcul un peu long (6 mois de bougies d’une heure) : lancé après l’affichage.
    const t=setTimeout(()=>setStrategySignals(signalsOf(strategy,ticker)),50);
    return()=>clearTimeout(t);
  },[strategy,ticker]);

  const chat=useHerzig('graphiques',{
    chart:()=>({ticker,tf,shown:[...STANDARD.filter(s=>shown.has(s.key)).map(s=>s.label),...customs.map(c=>c.name)]}),
    onActions:(actions:HerzigAction[])=>{
      for(const a of actions){
        if(a.type==='indicator_toggle')setShown(s=>{const n=new Set(s);if(a.data.visible)n.add(a.data.key);else n.delete(a.data.key);return n});
        if(a.type==='indicator_create')void qx.saveIndicator({id:crypto.randomUUID(),created:Date.now(),...a.data}).catch(()=>{});
        if(a.type==='alert')void qx.saveAlert({id:crypto.randomUUID(),created:Date.now(),timeframe:tf,...a.data}).catch(()=>{});
      }
    },
  });

  const watch=state.profile?.watchlist??[];
  const watched=watch.includes(ticker);
  const inst=instrument(ticker);
  const toggle=(k:StandardIndicator)=>setShown(s=>{const n=new Set(s);if(n.has(k))n.delete(k);else n.add(k);return n});
  const popRef=useRef<HTMLDivElement>(null),tabsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!pop)return;
    const close=(e:MouseEvent)=>{const t=e.target as Node;if(popRef.current&&!popRef.current.contains(t)&&!tabsRef.current?.contains(t))setPop(null)};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setPop(null)};
    window.addEventListener('mousedown',close);window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('mousedown',close);window.removeEventListener('keydown',key)};
  },[pop]);

  return <main className="qx-main wide fit">
    <div className="qx-chart-layout">
      <section aria-label={`Graphique ${inst.name}`} className={`qx-chart-card ${big?'big':''}`}>
        <div ref={tabsRef}>
        <div role="tablist" aria-label="Graphiques ouverts" className="qx-chart-tabs">
          {shownTabs.map(t=><div key={t} role="presentation" className={`qx-chart-tab ${t===ticker?'on':''}`}>
            <button role="tab" aria-selected={t===ticker} onClick={()=>openTab(t)}><AssetLogo symbol={t} size={18}/>{instrument(t).label}</button>
            {shownTabs.length>1&&<button className="qx-chart-tab-x" aria-label={`Fermer ${instrument(t).name}`} onClick={()=>closeTab(t)}><X size={12}/></button>}
          </div>)}
          <button className="qx-chart-tab-add" aria-label="Ouvrir un autre graphique" aria-expanded={pop==='tab'} onClick={()=>setPop(pop==='tab'?null:'tab')}><Plus size={15}/></button>
        </div>
        {pop==='tab'&&<div className="qx-pop" style={{left:8,top:40,width:300,padding:10}}>
          <AssetSearch nav={nav} placeholder="Ouvrir : Tesla, ETH, LVMH…" autoFocus className="qx-search-pop" onPick={t=>{setPop(null);setTabs(x=>x.includes(t)?x:[...x,t].slice(-8));openTab(t)}}/>
        </div>}
        </div>
        <div role="toolbar" aria-label="Barre du graphique" className="qx-toolbar" ref={popRef}>
          <button className="qx-tb-btn qx-tb-asset" aria-expanded={pop==='asset'} onClick={()=>setPop(pop==='asset'?null:'asset')}>
            <AssetLogo symbol={ticker} size={22}/>{inst.label}<Search size={14} color="var(--qx-muted)"/>
          </button>
          <button className={`qx-tb-btn star ${watched?'on':''}`} aria-pressed={watched} aria-label={watched?'Retirer de ma watchlist':'Ajouter à ma watchlist'} title={watched?'Dans ta watchlist':'Ajouter à ta watchlist'}
            onClick={()=>void qx.setWatchlist(watched?watch.filter(t=>t!==ticker):[...watch,ticker]).catch(()=>{})}><Star size={16} fill={watched?'currentColor':'none'}/></button>
          <span className="qx-tb-sep" aria-hidden="true"/>
          {TIMEFRAMES.map(t=><button key={t} className={`qx-tb-btn tf ${t===tf?'on':''}`} aria-pressed={t===tf} onClick={()=>setTf(t)}>{t}</button>)}
          <span className="qx-tb-sep" aria-hidden="true"/>
          <button className="qx-tb-btn" aria-label={type==='candles'?'Afficher en ligne':'Afficher en bougies'} title={type==='candles'?'Bougies (cliquer pour une ligne)':'Ligne (cliquer pour des bougies)'}
            onClick={()=>setType(type==='candles'?'line':'candles')}>{type==='candles'?<CandlestickChart size={18}/>:<LineChart size={18}/>}</button>
          <button className="qx-tb-btn" aria-expanded={pop==='menu'} onClick={()=>setPop(pop==='menu'?null:'menu')}><span className="qx-tb-fx">fx</span>Indicateurs</button>
          <button className="qx-tb-btn" aria-label="Alertes" aria-expanded={pop==='alert'} onClick={()=>setPop(pop==='alert'?null:'alert')}><Bell size={17}/></button>
          <button className="qx-tb-btn" aria-label="Recentrer le graphique" title="Recentrer" onClick={()=>setFit(x=>x+1)}><LocateFixed size={16}/></button>
          <button className="qx-tb-btn" aria-label={big?'Réduire le graphique':'Voir en grand'} aria-pressed={big} title={big?'Réduire (Échap)':'Voir en grand'} onClick={()=>setBig(b=>!b)}>{big?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
          <span className="qx-tb-trade">
            <button className="qx-tb-buy" onClick={()=>setOrder('achat')}>Acheter</button>
            <button className="qx-tb-sell" onClick={()=>setOrder('vente')}>Vendre</button>
          </span>
          <button className="qx-tb-create" aria-expanded={create} onClick={()=>setCreate(c=>!c)}><Plus size={13} strokeWidth={2.8}/>Créer un indicateur</button>

          {pop==='asset'&&<div className="qx-pop" style={{left:8,width:300,padding:10}}>
            <AssetSearch nav={nav} placeholder="Nvidia, BTC, Airbus…" autoFocus className="qx-search-pop" onPick={t=>{setPop(null);nav(`/quantx/graphiques/${encodeURIComponent(t)}`)}}/>
          </div>}
          {pop==='menu'&&<div className="qx-pop qx-menu" role="menu" style={{left:230}}>
            {STANDARD.map(s=><button key={s.key} role="menuitemcheckbox" aria-checked={shown.has(s.key)} className="qx-menu-item" onClick={()=>toggle(s.key)}>
              <i className="qx-swatch" style={{background:s.color}}/><span>{s.label}</span>{shown.has(s.key)&&<Check size={15}/>}
            </button>)}
            {state.indicators.length>0&&<small>Mes indicateurs</small>}
            {state.indicators.map(c=><div key={c.id} className="qx-menu-row">
              <button role="menuitemcheckbox" aria-checked={!hidden.has(c.id)} className="qx-menu-item" onClick={()=>setHidden(h=>{const n=new Set(h);if(n.has(c.id))n.delete(c.id);else n.add(c.id);return n})}>
                <i className="qx-swatch" style={{background:c.color}}/><span>{c.name}</span>{!hidden.has(c.id)&&<Check size={15}/>}
              </button>
              <button className="qx-menu-del" aria-label={`Supprimer ${c.name}`} onClick={()=>void qx.deleteIndicator(c.id).catch(()=>{})}><X size={14}/></button>
            </div>)}
          </div>}
          {pop==='alert'&&<AlertPopover state={state} ticker={ticker} tf={tf} price={quotes[ticker]?.price}/>}
        </div>

        {held&&<div className="qx-position-bar">
          <span>Ta position : <b>{fmtQty(held.qty)} {inst.label}</b></span>
          {heldPnl&&<span>Résultat <Delta value={heldPnl.pct} amount={heldPnl.eur}/></span>}
          <span>Stop loss <b>{bracket?.sl!==undefined?priceOf(ticker,bracket.sl):'—'}</b></span>
          <span>Take profit <b>{bracket?.tp!==undefined?priceOf(ticker,bracket.tp):'—'}</b></span>
          <button className="qx-link" onClick={()=>setProtect(true)}>{bracket?'Modifier':'Ajouter un SL / TP'}</button>
        </div>}
        {create&&<CreateIndicator onClose={()=>setCreate(false)} count={state.indicators.length}/>}

        <div className="qx-chart-body">
          <div role="toolbar" aria-label="Outils de tracé" aria-orientation="vertical" className="qx-tools">
            {TOOLS.map(t=>{const Icon=t.icon,on=t.id===tool;return <button key={t.id} aria-label={t.label} title={t.label} aria-pressed={t.id==='trash'?undefined:on} className={on?'on':''}
              onClick={()=>t.id==='trash'?saveDrawings([]):setTool(t.id)}><Icon size={18} strokeWidth={1.7}/></button>})}
          </div>
          <div className="qx-chart-area">
            <TradingChart key={`${ticker}-${tf}-${fit}`} candles={candles} ticker={ticker} tf={tf} shown={shown} customs={customs} type={type}
              tool={tool} onToolDone={()=>setTool('cross')} drawings={drawings} onDrawings={saveDrawings} signals={strategySignals}
              levels={held?{entry:held.avg,sl:bracket?.sl,tp:bracket?.tp}:{}}/>
            <div className="qx-attrib">
              <span>{strategy?<span className="qx-signals-note">Signaux de « {strategy.name} » sur son test de 6 mois : flèche verte = achat, rouge = vente.</span>:`${inst.name} · cours simulés de démonstration`}</span>
              <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charting by TradingView</a>
            </div>
          </div>
        </div>
      </section>

      <aside aria-label="Herzig" className="qx-chat-aside">
        <div className="qx-chat-head"><HerzigMark size={34}/><div><h2><HerzigName/></h2><small>Indicateurs, alertes, lecture du graphique</small></div></div>
        <HerzigChat chat={chat} placeholder="Ex. ajoute les bandes de Bollinger"
          intro={[{id:'intro-graph',role:'assistant',text:`Je lis le graphique de ${inst.name} avec toi. Demande-moi d’ajouter un indicateur, d’en créer un, de poser une alerte ou d’expliquer ce que montre le cours.`}]}
          suggestions={['Que dit le graphique ?','Ajoute les bandes de Bollinger','Crée un plus haut 20 bougies',`Alerte si le RSI passe sous 30`]}/>
      </aside>
    </div>
    {notice&&<p className="qx-note" role="status" style={{textAlign:'center',marginTop:10,color:'var(--qx-up)'}}>{notice}</p>}
    <Disclaimer/>
    {order&&<OrderSheet side={order} ticker={ticker} onClose={()=>setOrder(null)} onDone={setNotice}/>}
    {protect&&<BracketSheet ticker={ticker} onClose={()=>setProtect(false)} onDone={setNotice}/>}
  </main>;
}

/** Signaux d’une stratégie sur un actif : ordres de son test sur 6 mois, rejoué par le moteur de l’agent. */
function signalsOf(rules:StrategyRules,ticker:string):Signal[]{
  const now=Date.now(),start=now-SPAN;
  const {pf}=simulate([{...rules,id:'signaux',source:'locale',created:0,active:true}],fresh(start),start,now);
  return pf.trades.filter(t=>t.ticker===ticker).map(t=>({t:t.at,side:t.side,label:t.side==='achat'?'Achat':'Vente'}));
}

/** Formulaire « Créer un indicateur » : nom, calcul, période, couleur ; enregistré par le serveur, ajouté au menu. */
function CreateIndicator({onClose,count}:{onClose:()=>void,count:number}){
  const [name,setName]=useState('EMA 21'),[kind,setKind]=useState<IndicatorKind>('ema'),[period,setPeriod]=useState('21'),[color,setColor]=useState<string>(INDICATOR_COLORS[0]);
  const [error,setError]=useState('');
  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    const n=Math.min(200,Math.max(2,Math.round(Number(period))||21));
    try{await qx.saveIndicator({id:crypto.randomUUID(),name:name.trim()||`Indicateur ${count+1}`,kind,period:n,color,created:Date.now()});onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err))}
  };
  return <form className="qx-create" aria-label="Créer un indicateur" onSubmit={submit}>
    <label style={{flex:'1 1 140px'}}>Nom<input className="qx-input" value={name} onChange={e=>setName(e.target.value)} maxLength={40}/></label>
    <label style={{flex:'1 1 180px'}}>Calcul<select className="qx-select" value={kind} onChange={e=>{const k=e.target.value as IndicatorKind;setKind(k);setName(`${k==='ema'?'EMA':k==='sma'?'MM':k==='high'?'Plus haut':'Plus bas'} ${period}`)}}>
      {KINDS.map(k=><option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
    <label style={{flex:'0 1 100px'}}>Période<input className="qx-input" type="number" min={2} max={200} value={period} onChange={e=>setPeriod(e.target.value)}/></label>
    <div role="radiogroup" aria-label="Couleur" className="qx-swatches">
      {INDICATOR_COLORS.map((c,i)=><button key={c} type="button" role="radio" aria-checked={c===color} aria-label={COLOR_NAMES[i]} className={c===color?'on':''} style={{background:c}} onClick={()=>setColor(c)}/>)}
    </div>
    <button type="submit" className="qx-btn light">Ajouter</button>
    <button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button>
    {error&&<p className="qx-error" role="alert" style={{flexBasis:'100%'}}>{error}</p>}
  </form>;
}

/** Alertes : création sur l’actif ouvert, liste et suppression. Vérifiées toutes les 30 s tant que QuantX est ouvert. */
function AlertPopover({state,ticker,tf,price}:{state:QxState,ticker:string,tf:Timeframe,price?:number}){
  const [kind,setKind]=useState<AlertKind>('rsi_below');
  const [value,setValue]=useState('30');
  const [error,setError]=useState('');
  const rsiKind=kind.startsWith('rsi');
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('');
    try{await qx.saveAlert({id:crypto.randomUUID(),ticker,kind,value:Number(value.replace(',','.')),timeframe:tf,created:Date.now()})}
    catch(err){setError(err instanceof Error?err.message:String(err))}
  };
  return <div className="qx-pop qx-pop-form" style={{right:150}}>
    <h3>Alerte sur {instrument(ticker).name} · {tf}</h3>
    <form onSubmit={submit} style={{display:'flex',flexDirection:'column',gap:8}}>
      <select className="qx-select" value={kind} onChange={e=>{const k=e.target.value as AlertKind;setKind(k);setValue(k.startsWith('rsi')?(k==='rsi_below'?'30':'70'):price?fmtNum(price,instrument(ticker).decimals).replace(/\s/g,''):'')}}>
        {ALERT_KINDS.map(k=><option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      <input className="qx-input" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} aria-label={rsiKind?'Seuil du RSI':'Prix'}/>
      {!rsiKind&&price&&<p className="qx-note">Cours actuel : {priceOf(ticker,price)}</p>}
      <button type="submit" className="qx-btn light small">Créer l’alerte</button>
      {error&&<p className="qx-error" role="alert">{error}</p>}
    </form>
    {state.alerts.length>0&&<div>{state.alerts.map(a=><div key={a.id} className="qx-alert-row"><span>{alertLabel(a)}{a.triggeredAt?<em> · déclenchée</em>:''}</span>
      <button className="qx-menu-del" aria-label="Supprimer l’alerte" onClick={()=>void qx.deleteAlert(a.id).catch(()=>{})}><X size={14}/></button></div>)}</div>}
  </div>;
}
