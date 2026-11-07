import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {AlignJustify, ArrowRight, ArrowUpRight, Bell, Brush, Check, ChevronDown, ChevronRight, Columns2, Crosshair, Equal, Eraser, LocateFixed, Maximize2, Minimize2, Minus, MoveDiagonal2, MoveUpRight,
  PenLine, Plus, Ruler, Search, SeparatorVertical, Square, Star, Trash2, Type, X} from 'lucide-react';
import {useAccount} from '../../lib/account';
import {simulate} from '../../lib/quantx/agent-engine';
import {SPAN} from '../../lib/quantx/backtest';
import {fresh} from '../../lib/quantx/ledger';
import type {StrategyRules} from '../../lib/quantx/types';
import {candlesFor, TIMEFRAMES, type Timeframe} from '../../lib/quantx/chart-math';
import {fmtNum, fmtQty} from '../../lib/quantx/format';
import {useQuotes} from '../../lib/quantx/marketData';
import {instrument, priceAt, toEur} from '../../lib/quantx/mock/sim';
import {INSTRUMENTS} from '../../lib/quantx/mock/instruments';
import type {AlertKind, Drawing, HerzigAction, QxIndicator, QxState} from '../../lib/quantx/model';
import {currentQx, qx} from '../../lib/quantx/qx-client';
import {isLive, liveVersion, loadLive, onLive, type Interval} from '../../lib/quantx/live';
import {priceOf} from '../../lib/quantx/display';
import {CATEGORIES, STUDIES, STUDY_COLORS, studyDef, studyName, type StudyInstance} from '../../lib/quantx/studies';
import {alertLabel} from './QuantX';
import {AssetSearch} from './QuantXHeader';
import {HerzigChat, useHerzig} from './HerzigChat';
import {TradingChart} from './TradingChart';
import {CHART_TYPES, type ChartType, type Signal, type Tool} from './chart-engine';
import {AssetLogo, Delta, Disclaimer, HerzigMark, HerzigName, Sheet} from './ui';
import {OrderSheet} from './OrderSheet';

const TOOLS:{id:Tool|'trash',label:string,icon:typeof Crosshair}[]=[
  {id:'cross',label:'Réticule',icon:Crosshair},{id:'trend',label:'Ligne de tendance',icon:PenLine},{id:'ray',label:'Demi-droite',icon:MoveUpRight},
  {id:'extended',label:'Droite prolongée',icon:MoveDiagonal2},{id:'arrow',label:'Flèche',icon:ArrowUpRight},{id:'hline',label:'Ligne horizontale',icon:Minus},
  {id:'hray',label:'Demi-droite horizontale',icon:ArrowRight},{id:'vline',label:'Ligne verticale',icon:SeparatorVertical},{id:'channel',label:'Canal parallèle (3 clics)',icon:Equal},
  {id:'rect',label:'Rectangle',icon:Square},{id:'fib',label:'Retracement de Fibonacci',icon:AlignJustify},{id:'brush',label:'Pinceau',icon:Brush},
  {id:'text',label:'Texte',icon:Type},{id:'ruler',label:'Mesure (prix, %, bougies)',icon:Ruler},{id:'erase',label:'Gomme : cliquer sur un tracé pour l’effacer',icon:Eraser},
  {id:'trash',label:'Supprimer tous les tracés',icon:Trash2},
];
const ALERT_KINDS:{id:AlertKind,label:string}[]=[{id:'rsi_below',label:'RSI 14 sous'},{id:'rsi_above',label:'RSI 14 au-dessus de'},{id:'price_below',label:'Cours sous'},{id:'price_above',label:'Cours au-dessus de'}];

/** Préférences d’affichage gardées dans ce navigateur (unité, type, onglets) : de simples conforts. */
function local<T>(key:string,fallback:T):T{try{const v=localStorage.getItem(`qx-${key}`);return v?JSON.parse(v) as T:fallback}catch{return fallback}}
function keep(key:string,value:unknown){try{localStorage.setItem(`qx-${key}`,JSON.stringify(value))}catch{}}
/** Série Binance de chaque unité (la semaine se construit depuis les jours). */
const INTERVAL_OF:Record<Timeframe,Interval>={'1m':'1m','5m':'5m','15m':'15m','30m':'30m','1H':'1h','2H':'2h','4H':'4h','1J':'1d','1S':'1d'};
const known=(t:string|null)=>!!t&&INSTRUMENTS.some(i=>i.ticker===t);

/** Indicateur de « Mes indicateurs » posé sur le graphique. */
const fromLibrary=(i:QxIndicator):Omit<StudyInstance,'id'>=>({type:i.kind,params:i.params??{period:i.period},color:i.color,name:i.name,ref:i.id});

export function Graphiques({nav,state,ticker:routeTicker}:{nav:(p:string)=>void,state:QxState,ticker:string|null,route:string}){
  const userId=useAccount().user?.id??'anonyme';
  const ticker=known(routeTicker)?routeTicker!:local('ticker','NVDA');
  const [tf,setTf]=useState<Timeframe>(()=>{const t=local<Timeframe>('tf','1J');return (TIMEFRAMES as readonly string[]).includes(t)?t:'1J'});
  const [type,setType]=useState<ChartType>(()=>{const t=local<ChartType>('type','candles');return CHART_TYPES.some(c=>c.id===t)?t:'candles'});
  const [big,setBig]=useState(false);
  const [tool,setTool]=useState<Tool>('cross');
  const [pop,setPop]=useState<'alert'|'asset'|'tab'|'type'|null>(null);
  const [dialog,setDialog]=useState<'studies'|'create'|null>(()=>location.hash==='#creer'?'create':null);
  const [editing,setEditing]=useState<string|null>(null);
  const [tick,setTick]=useState(0);
  const [fit,setFit]=useState(0);
  const [order,setOrder]=useState<'achat'|'vente'|null>(null);
  const [split,setSplit]=useState<string|null>(null);
  const [preview,setPreview]=useState<{which:'sl'|'tp',price:number}|null>(null);
  // Panneau d’Herzig : toujours fermé en arrivant, le graphique prend toute la largeur.
  // Le bouton qui l’ouvre pulse tant qu’il n’a jamais servi : retenu par le serveur pour ce compte, ce navigateur en secours.
  const [herzigOpen,setHerzigOpen]=useState(false);
  const [herzigSeen,setHerzigSeen]=useState(()=>state.seen?.includes('herzig-graphiques')||local(`herzig-seen-${userId}`,false));
  const openHerzig=()=>{
    setHerzigOpen(true);
    if(herzigSeen)return;
    setHerzigSeen(true);
    void qx.seen('herzig-graphiques').catch(()=>keep(`herzig-seen-${userId}`,true));
  };

  // Onglets de graphiques, comme des onglets de navigateur : l’actif ouvert y est toujours.
  const [tabs,setTabs]=useState<string[]>(()=>local<string[]>('tabs',[]).filter(known));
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
  useEffect(()=>{keep('type',type)},[type]);
  // « Voir en grand » : Échap revient à la taille normale.
  useEffect(()=>{if(!big)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setBig(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[big]);
  // Nouvelles bougies : toutes les 20 s en unités de minutes, toutes les 2 min sinon.
  useEffect(()=>{const t=setInterval(()=>setTick(x=>x+1),['1J','1S'].includes(tf)?120_000:20_000);return()=>clearInterval(t)},[tf]);
  // Cryptos : vraies bougies Binance de l’unité affichée, redessinées à chaque nouvelle série reçue.
  const [liveV,setLiveV]=useState(liveVersion());
  useEffect(()=>onLive(()=>setLiveV(liveVersion())),[]);
  useEffect(()=>{for(const t of [ticker,split])if(t&&isLive(t))void loadLive(t,INTERVAL_OF[tf]).catch(()=>{})},[ticker,split,tf,tick]);
  const candles=useMemo(()=>candlesFor(ticker,tf,Date.now()),[ticker,tf,tick,liveV]);
  const splitCandles=useMemo(()=>split?candlesFor(split,tf,Date.now()):[],[split,tf,tick,liveV]);
  const real=(t:string)=>isLive(t)&&quotes[t]!==undefined&&liveV>0;

  /* ───────── Graphique enregistré par actif (indicateurs et tracés), côté serveur ───────── */
  const [studies,setStudies]=useState<StudyInstance[]>(()=>state.layouts[ticker]?.studies??[]);
  const [drawings,setDrawings]=useState<Drawing[]>(()=>state.layouts[ticker]?.drawings??[]);
  const layoutRef=useRef({studies,drawings});layoutRef.current={studies,drawings};
  useEffect(()=>{const l=currentQx()?.layouts[ticker];setStudies(l?.studies??[]);setDrawings(l?.drawings??[])},[ticker]);
  const saveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const persist=(s:StudyInstance[],d:Drawing[])=>{
    clearTimeout(saveTimer.current);
    const t=ticker;
    saveTimer.current=setTimeout(()=>void qx.saveLayout(t,{studies:s,drawings:d}).catch(e=>setNotice(e.message)),700);
  };
  const saveStudies=(s:StudyInstance[])=>{setStudies(s);persist(s,layoutRef.current.drawings)};
  const saveDrawings=(d:Drawing[])=>{setDrawings(d);persist(layoutRef.current.studies,d)};
  const nextColor=(list:StudyInstance[])=>STUDY_COLORS.find(c=>!list.some(s=>s.color===c))??STUDY_COLORS[list.length%STUDY_COLORS.length];
  const addStudy=(s:Omit<StudyInstance,'id'|'color'>&{color?:string})=>{
    const list=layoutRef.current.studies;
    const def=studyDef(s.type);if(!def)return;
    const inst:StudyInstance={id:crypto.randomUUID(),...s,params:{...Object.fromEntries(def.params.map(p=>[p.key,p.def])),...s.params},color:s.color??nextColor(list)};
    saveStudies([...list,inst].slice(-20));
  };
  const removeStudy=(id:string)=>saveStudies(layoutRef.current.studies.filter(s=>s.id!==id));

  const held=state.portfolio.positions.find(p=>p.ticker===ticker&&p.source==='manuel');
  const bracket=state.brackets.find(b=>b.ticker===ticker);
  const inst=instrument(ticker);
  const now=Date.now();
  // Gain ou perte de la position au cours affiché, frais inclus.
  const heldPnl=held?(()=>{const v=toEur((quotes[ticker]?.price??priceAt(ticker,now))*held.qty,inst.currency,now);return {eur:v-held.costEur,pct:(v/held.costEur-1)*100}})():null;
  const position=held?{entry:held.avg,qty:held.qty,sl:bracket?.sl,tp:bracket?.tp,pnlAt:(p:number)=>toEur(p*held.qty,inst.currency,now)-held.costEur}:null;
  const setLevels=async(l:{sl:number|null,tp:number|null})=>{
    try{await qx.bracket(ticker,l.sl,l.tp);setNotice(l.sl===null&&l.tp===null?'Stop loss et take profit retirés.':`Enregistré · stop loss ${l.sl!==null?priceOf(ticker,l.sl):'—'} · take profit ${l.tp!==null?priceOf(ticker,l.tp):'—'}`)}
    catch(e){setNotice(e instanceof Error?e.message:String(e))}
  };
  const shownSl=preview?.which==='sl'?preview.price:bracket?.sl,shownTp=preview?.which==='tp'?preview.price:bracket?.tp;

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

  // Herzig reçoit à chaque message le graphique affiché : actif, unité, indicateurs, position.
  const chat=useHerzig('graphiques',{
    chart:()=>({ticker,tf,shown:layoutRef.current.studies.map(studyName),studies:layoutRef.current.studies.map(({id:_i,...s})=>s)}),
    onActions:(actions:HerzigAction[])=>{
      for(const a of actions){
        if(a.type==='study_add')addStudy(a.data);
        if(a.type==='study_remove')saveStudies(layoutRef.current.studies.filter(s=>s.type!==a.data.type));
        if(a.type==='indicator_create'){
          const lib={id:crypto.randomUUID(),created:Date.now(),...a.data};
          void qx.saveIndicator(lib).then(()=>addStudy(fromLibrary(lib)),e=>setNotice(e.message));
        }
        if(a.type==='alert')void qx.saveAlert({id:crypto.randomUUID(),created:Date.now(),timeframe:tf,...a.data}).then(()=>setNotice(`Alerte créée : ${alertLabel(a.data)}`),e=>setNotice(e.message));
        if(a.type==='bracket')void qx.bracket(a.data.ticker,a.data.sl,a.data.tp).then(()=>setNotice('Stop loss / take profit posés par Herzig.'),e=>setNotice(e.message));
      }
    },
  });

  const watch=state.profile?.watchlist??[];
  const watched=watch.includes(ticker);
  const popRef=useRef<HTMLDivElement>(null),tabsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!pop)return;
    const close=(e:MouseEvent)=>{const t=e.target as Node;if(popRef.current&&!popRef.current.contains(t)&&!tabsRef.current?.contains(t))setPop(null)};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setPop(null)};
    window.addEventListener('mousedown',close);window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('mousedown',close);window.removeEventListener('keydown',key)};
  },[pop]);
  const toggleSplit=()=>setSplit(s=>s?null:shownTabs.find(t=>t!==ticker)??(ticker==='BTC'?'NVDA':'BTC'));
  const editingStudy=studies.find(s=>s.id===editing);
  const TypeIcon=CHART_TYPES.find(c=>c.id===type)!;

  return <main className="qx-main wide full fit">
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
          <button className="qx-tb-btn" aria-expanded={pop==='type'} aria-label={`Type de graphique : ${TypeIcon.label}`} onClick={()=>setPop(pop==='type'?null:'type')}>{TypeIcon.label}<ChevronDown size={14}/></button>
          <button className="qx-tb-btn" onClick={()=>setDialog('studies')}><span className="qx-tb-fx">fx</span>Indicateurs{studies.length?` · ${studies.length}`:''}</button>
          <button className="qx-tb-btn" aria-label="Alertes" aria-expanded={pop==='alert'} onClick={()=>setPop(pop==='alert'?null:'alert')}><Bell size={17}/></button>
          <button className={`qx-tb-btn ${split?'on':''}`} aria-pressed={!!split} aria-label="Deux graphiques côte à côte" title="Deux graphiques côte à côte" onClick={toggleSplit}><Columns2 size={16}/></button>
          <button className="qx-tb-btn" aria-label="Recentrer le graphique" title="Recentrer" onClick={()=>setFit(x=>x+1)}><LocateFixed size={16}/></button>
          <button className="qx-tb-btn" aria-label={big?'Réduire le graphique':'Voir en grand'} aria-pressed={big} title={big?'Réduire (Échap)':'Voir en grand'} onClick={()=>setBig(b=>!b)}>{big?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
          <span className="qx-tb-trade">
            <button className="qx-tb-buy" onClick={()=>setOrder('achat')}>Acheter</button>
            <button className="qx-tb-sell" onClick={()=>setOrder('vente')}>Vendre</button>
          </span>
          <button className="qx-tb-create" onClick={()=>setDialog('create')}><Plus size={13} strokeWidth={2.8}/>Créer un indicateur</button>

          {pop==='asset'&&<div className="qx-pop" style={{left:8,width:300,padding:10}}>
            <AssetSearch nav={nav} placeholder="Nvidia, BTC, Airbus…" autoFocus className="qx-search-pop" onPick={t=>{setPop(null);nav(`/quantx/graphiques/${encodeURIComponent(t)}`)}}/>
          </div>}
          {pop==='type'&&<div className="qx-pop qx-menu" role="menu" style={{left:420}}>
            {CHART_TYPES.map(c=><button key={c.id} role="menuitemradio" aria-checked={c.id===type} className="qx-menu-item" onClick={()=>{setType(c.id);setPop(null)}}><span/><span>{c.label}</span>{c.id===type&&<Check size={15}/>}</button>)}
          </div>}
          {pop==='alert'&&<AlertPopover state={state} ticker={ticker} tf={tf} price={quotes[ticker]?.price}/>}
        </div>

        {held&&<div className="qx-position-bar" aria-live="polite">
          <span>Ta position : <b>{fmtQty(held.qty)} {inst.label}</b> à <b>{priceOf(ticker,held.avg)}</b></span>
          {heldPnl&&<span>Résultat <Delta value={heldPnl.pct} amount={heldPnl.eur}/></span>}
          <span>Stop loss <b className={preview?.which==='sl'?'down':''}>{shownSl!==undefined?priceOf(ticker,shownSl):'—'}</b></span>
          <span>Take profit <b className={preview?.which==='tp'?'up':''}>{shownTp!==undefined?priceOf(ticker,shownTp):'—'}</b></span>
          <span className="qx-pos-hint">Fais glisser SL et TP depuis la ligne de ta position</span>
        </div>}

        <div className="qx-chart-body">
          <div role="toolbar" aria-label="Outils de tracé" aria-orientation="vertical" className="qx-tools">
            {TOOLS.map(t=>{const Icon=t.icon,on=t.id===tool;return <button key={t.id} aria-label={t.label} title={t.label} aria-pressed={t.id==='trash'?undefined:on} className={on?'on':''}
              onClick={()=>t.id==='trash'?saveDrawings([]):setTool(on&&t.id!=='cross'?'cross':t.id)}><Icon size={17} strokeWidth={1.7}/></button>})}
          </div>
          <div className="qx-chart-area">
            <div className={split?'qx-split':'qx-single'}>
              <TradingChart key={`${ticker}-${tf}-${fit}-${real(ticker)?'r':'s'}`} candles={candles} quote={quotes[ticker]} live={real(ticker)} ticker={ticker} tf={tf} studies={studies} type={type}
                tool={tool} onToolDone={()=>setTool('cross')} drawings={drawings} onDrawings={saveDrawings} signals={strategySignals}
                onStudyEdit={setEditing} onStudyRemove={removeStudy} position={position} onLevels={l=>void setLevels(l)} onPreview={setPreview}/>
              {split&&<div className="qx-split-second">
                <select className="qx-split-pick" aria-label="Actif du second graphique" value={split} onChange={e=>setSplit(e.target.value)}>
                  {[...new Set([...shownTabs,split,'BTC','NVDA','CAC40','SPX','ETH'])].filter(t=>t!==ticker).map(t=><option key={t} value={t}>{instrument(t).name}</option>)}
                </select>
                <TradingChart key={`${split}-${tf}-${fit}-${real(split)?'r':'s'}`} candles={splitCandles} quote={quotes[split]} live={real(split)} ticker={split} tf={tf} type={type} studies={state.layouts[split]?.studies??[]}
                  tool="cross" onToolDone={()=>{}} drawings={state.layouts[split]?.drawings??[]} onDrawings={()=>{}} signals={[]} readOnly/>
              </div>}
            </div>
            {!herzigOpen&&<button className={`qx-hz-fab ${herzigSeen?'':'halo'}`} aria-label="Ouvrir Herzig : demande-lui d’analyser ce graphique" onClick={openHerzig}>
              <HerzigMark size={28}/><span>Herzig</span><span className="qx-hz-tip" role="tooltip">Demande à Herzig d’analyser ce graphique</span>
            </button>}
            <div className="qx-attrib">
              <span>{strategy?<span className="qx-signals-note">Signaux de « {strategy.name} » sur son test de 6 mois : flèche verte = achat, rouge = vente.</span>:`${inst.name} · cotation en ${inst.currency==='USD'?'dollars ($)':'euros (€)'} · ${real(ticker)?'vrais cours Binance (BTC/USDT…), positions en démo':'cours simulés de démonstration'}`}</span>
              <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charting by TradingView</a>
            </div>
          </div>
        </div>
      </section>

      <aside aria-label="Herzig" className={`qx-hz-panel ${herzigOpen?'open':''}`} inert={!herzigOpen} aria-hidden={!herzigOpen}>
        <div className="qx-hz-inner">
        <div className="qx-chat-head"><HerzigMark size={34}/><div><h2><HerzigName/></h2><small>Indicateurs, alertes, SL / TP</small></div>
          <button className="qx-hz-fold" aria-label="Fermer le panneau d’Herzig" title="Fermer" onClick={()=>setHerzigOpen(false)}><ChevronRight size={18}/></button></div>
        <HerzigChat chat={chat} placeholder={`Ex. crée un order block sur ${inst.label}`}
          intro={[{id:'intro-graph',role:'assistant',text:`Je lis le graphique de ${inst.name} (${tf}) avec toi. Je peux créer un indicateur sur mesure (order blocks, FVG, supports et résistances…), poser une alerte ou placer ton stop loss et ton take profit.`}]}
          suggestions={['Que dit le graphique ?','Crée un indicateur order block','Affiche les FVG',held?'Mets un stop à −3 %':'Alerte si le RSI passe sous 30']}/>
        </div>
      </aside>
    </div>
    {notice&&<p className="qx-note" role="status" style={{textAlign:'center',marginTop:10,color:'var(--qx-up)'}}>{notice}</p>}
    <Disclaimer/>
    {order&&<OrderSheet side={order} ticker={ticker} onClose={()=>setOrder(null)} onDone={setNotice}/>}
    {dialog==='studies'&&<StudyDialog state={state} studies={studies} onAdd={addStudy} onRemove={removeStudy} onClose={()=>setDialog(null)} onCreate={()=>setDialog('create')}/>}
    {dialog==='create'&&<CreateIndicator count={state.indicators.length} onClose={()=>setDialog(null)} onCreated={lib=>{addStudy(fromLibrary(lib));setNotice(`« ${lib.name} » ajouté au graphique et à tes indicateurs.`)}}/>}
    {editingStudy&&<StudySettings study={editingStudy} onClose={()=>setEditing(null)} onSave={s=>{saveStudies(studies.map(x=>x.id===s.id?s:x));setEditing(null)}}/>}
  </main>;
}

/** Signaux d’une stratégie sur un actif : ordres de son test sur 6 mois, rejoué par le moteur de l’agent. */
function signalsOf(rules:StrategyRules,ticker:string):Signal[]{
  const now=Date.now(),start=now-SPAN;
  const {pf}=simulate([{...rules,id:'signaux',source:'locale',created:0,active:true}],fresh(start),start,now);
  return pf.trades.filter(t=>t.ticker===ticker).map(t=>({t:t.at,side:t.side,label:t.side==='achat'?'Achat':'Vente'}));
}

/** Liste des indicateurs : recherche, catégories, « Mes indicateurs » (renommer, supprimer) et ceux affichés. */
function StudyDialog({state,studies,onAdd,onRemove,onClose,onCreate}:{state:QxState,studies:StudyInstance[],onAdd:(s:Omit<StudyInstance,'id'|'color'>&{color?:string})=>void,onRemove:(id:string)=>void,onClose:()=>void,onCreate:()=>void}){
  const [q,setQ]=useState(''),[cat,setCat]=useState<string>('Tous');
  const [renaming,setRenaming]=useState<{id:string,name:string}|null>(null);
  const norm=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  const list=STUDIES.filter(d=>(cat==='Tous'||d.cat===cat)&&(!q||norm(`${d.label} ${d.short} ${d.desc}`).includes(norm(q))));
  const mine=state.indicators.filter(i=>!q||norm(i.name).includes(norm(q)));
  return <Sheet title="Indicateurs" onClose={onClose}>
    <div className="qx-studies">
      <label className="qx-input-wrap"><Search size={15} color="var(--qx-muted)"/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={`Chercher parmi ${STUDIES.length} indicateurs…`} autoFocus aria-label="Chercher un indicateur"/></label>
      <div className="qx-chips">{['Tous','Mes indicateurs',...CATEGORIES].map(c=><button key={c} type="button" className={cat===c?'on':''} onClick={()=>setCat(c)}>{c}</button>)}</div>
      {studies.length>0&&cat==='Tous'&&!q&&<div className="qx-studies-group"><small>Sur le graphique</small>
        {studies.map(s=><div key={s.id} className="qx-menu-row"><span className="qx-menu-item"><i className="qx-swatch" style={{background:s.color}}/><span>{studyName(s)}</span></span>
          <button className="qx-menu-del" aria-label={`Retirer ${studyName(s)}`} onClick={()=>onRemove(s.id)}><X size={14}/></button></div>)}</div>}
      {(cat==='Tous'||cat==='Mes indicateurs')&&<div className="qx-studies-group"><small>Mes indicateurs</small>
        {mine.map(i=><div key={i.id} className="qx-menu-row">
          {renaming?.id===i.id
            ?<form className="qx-rename" onSubmit={e=>{e.preventDefault();const name=renaming.name.trim();if(name)void qx.saveIndicator({...i,name}).catch(()=>{});setRenaming(null)}}>
              <input className="qx-input" value={renaming.name} maxLength={40} autoFocus onChange={e=>setRenaming({id:i.id,name:e.target.value})} aria-label="Nouveau nom"/><button className="qx-btn small light">OK</button></form>
            :<button className="qx-menu-item" onClick={()=>onAdd(fromLibrary(i))}><i className="qx-swatch" style={{background:i.color}}/><span>{i.name}</span><small>{studyDef(i.kind)?.label}</small></button>}
          {renaming?.id!==i.id&&<button className="qx-menu-del" aria-label={`Renommer ${i.name}`} title="Renommer" onClick={()=>setRenaming({id:i.id,name:i.name})}><PenLine size={13}/></button>}
          <button className="qx-menu-del" aria-label={`Supprimer ${i.name}`} title="Supprimer" onClick={()=>void qx.deleteIndicator(i.id).catch(()=>{})}><Trash2 size={13}/></button>
        </div>)}
        {!mine.length&&<p className="qx-note">Aucun pour l’instant. <button className="qx-link" onClick={onCreate}>Crée le tien</button> ou demande à Herzig.</p>}</div>}
      {cat!=='Mes indicateurs'&&CATEGORIES.filter(c=>cat==='Tous'||c===cat).map(c=>{const items=list.filter(d=>d.cat===c);return items.length?<div key={c} className="qx-studies-group"><small>{c}</small>
        {items.map(d=><button key={d.type} className="qx-menu-item qx-study-item" onClick={()=>onAdd({type:d.type,params:{}})} title={d.desc}>
          <span className="qx-study-short">{d.short}</span><span>{d.label}<small>{d.desc}</small></span>{studies.some(s=>s.type===d.type)&&<em>affiché</em>}</button>)}</div>:null})}
    </div>
  </Sheet>;
}

/** Réglages d’un indicateur affiché : paramètres et couleur. */
function StudySettings({study,onSave,onClose}:{study:StudyInstance,onSave:(s:StudyInstance)=>void,onClose:()=>void}){
  const def=studyDef(study.type)!;
  const [params,setParams]=useState<Record<string,string>>(()=>Object.fromEntries(def.params.map(p=>[p.key,String(study.params[p.key]??p.def)])));
  const [color,setColor]=useState(study.color);
  const submit=(e:FormEvent)=>{
    e.preventDefault();
    const clean=Object.fromEntries(def.params.map(p=>{const n=Number(params[p.key].replace(',','.'));return [p.key,Number.isFinite(n)?Math.min(p.max,Math.max(p.min,n)):p.def]}));
    onSave({...study,params:clean,color});
  };
  return <Sheet title={studyName(study)} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <p className="qx-note">{def.desc}</p>
      {def.params.length>0&&<div className="qx-grid2">{def.params.map(p=><label key={p.key} className="qx-field">{p.label}
        <span className="qx-input-wrap"><input inputMode="decimal" value={params[p.key]} onChange={e=>setParams({...params,[p.key]:e.target.value.replace(/[^0-9.,]/g,'').slice(0,8)})}/></span></label>)}</div>}
      <div role="radiogroup" aria-label="Couleur" className="qx-swatches">
        {STUDY_COLORS.map(c=><button key={c} type="button" role="radio" aria-checked={c===color} aria-label={`Couleur ${c}`} className={c===color?'on':''} style={{background:c}} onClick={()=>setColor(c)}/>)}
      </div>
      <div className="qx-sheet-actions"><button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button><button type="submit" className="qx-btn light">Appliquer</button></div>
    </form>
  </Sheet>;
}

/** « Créer un indicateur » : un type de la bibliothèque, ses paramètres, un nom et une couleur ; enregistré dans « Mes indicateurs ». */
function CreateIndicator({onClose,onCreated,count}:{onClose:()=>void,onCreated:(i:QxIndicator)=>void,count:number}){
  const [kind,setKind]=useState('ema');
  const def=studyDef(kind)!;
  const [params,setParams]=useState<Record<string,string>>(()=>Object.fromEntries(def.params.map(p=>[p.key,String(p.def)])));
  const [name,setName]=useState('');
  const [color,setColor]=useState<string>(STUDY_COLORS[2]);
  const [error,setError]=useState('');
  const pick=(k:string)=>{const d=studyDef(k)!;setKind(k);setParams(Object.fromEntries(d.params.map(p=>[p.key,String(p.def)])))};
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('');
    const clean=Object.fromEntries(def.params.map(p=>{const n=Number((params[p.key]??'').replace(',','.'));return [p.key,Number.isFinite(n)?Math.min(p.max,Math.max(p.min,n)):p.def]}));
    const lib:QxIndicator={id:crypto.randomUUID(),name:name.trim()||studyName({type:kind,params:clean})||`Indicateur ${count+1}`,kind,period:Math.round(clean.period??14),params:clean,color,created:Date.now()};
    try{await qx.saveIndicator(lib);onCreated(lib);onClose()}catch(err){setError(err instanceof Error?err.message:String(err))}
  };
  return <Sheet title="Créer un indicateur" onClose={onClose}>
    <form className="qx-sheet-grid" aria-label="Créer un indicateur" onSubmit={submit}>
      <label className="qx-field">Calcul
        <select className="qx-select" value={kind} onChange={e=>pick(e.target.value)}>
          {CATEGORIES.map(c=><optgroup key={c} label={c}>{STUDIES.filter(d=>d.cat===c).map(d=><option key={d.type} value={d.type}>{d.label}</option>)}</optgroup>)}
        </select></label>
      <p className="qx-note">{def.desc}</p>
      {def.params.length>0&&<div className="qx-grid2">{def.params.map(p=><label key={p.key} className="qx-field">{p.label}
        <span className="qx-input-wrap"><input inputMode="decimal" value={params[p.key]??''} onChange={e=>setParams({...params,[p.key]:e.target.value.replace(/[^0-9.,]/g,'').slice(0,8)})}/></span></label>)}</div>}
      <label className="qx-field">Nom (facultatif)<input className="qx-input" value={name} onChange={e=>setName(e.target.value)} maxLength={40} placeholder={studyName({type:kind,params:{}})}/></label>
      <div role="radiogroup" aria-label="Couleur" className="qx-swatches">
        {STUDY_COLORS.map(c=><button key={c} type="button" role="radio" aria-checked={c===color} aria-label={`Couleur ${c}`} className={c===color?'on':''} style={{background:c}} onClick={()=>setColor(c)}/>)}
      </div>
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <div className="qx-sheet-actions"><button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button><button type="submit" className="qx-btn light">Créer et afficher</button></div>
      <p className="qx-note">Tu peux aussi demander à Herzig : « crée un indicateur order block ».</p>
    </form>
  </Sheet>;
}

/** Alertes : création sur l’actif ouvert, dans sa devise ; liste et suppression. Vérifiées toutes les 30 s tant que QuantX est ouvert. */
function AlertPopover({state,ticker,tf,price}:{state:QxState,ticker:string,tf:Timeframe,price?:number}){
  const [kind,setKind]=useState<AlertKind>('rsi_below');
  const [value,setValue]=useState('30');
  const [error,setError]=useState('');
  const rsiKind=kind.startsWith('rsi'),inst=instrument(ticker);
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('');
    try{await qx.saveAlert({id:crypto.randomUUID(),ticker,kind,value:Number(value.replace(/\s/g,'').replace(',','.')),timeframe:tf,created:Date.now()})}
    catch(err){setError(err instanceof Error?err.message:String(err))}
  };
  return <div className="qx-pop qx-pop-form" style={{right:150}}>
    <h3>Alerte sur {inst.name} · {tf}</h3>
    <form onSubmit={submit} style={{display:'flex',flexDirection:'column',gap:8}}>
      <select className="qx-select" value={kind} onChange={e=>{const k=e.target.value as AlertKind;setKind(k);setValue(k.startsWith('rsi')?(k==='rsi_below'?'30':'70'):price?fmtNum(price,inst.decimals).replace(/\s/g,''):'')}}>
        {ALERT_KINDS.map(k=><option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      <span className="qx-input-wrap"><input className="qx-input" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} aria-label={rsiKind?'Seuil du RSI':`Prix en ${inst.currency==='USD'?'dollars':'euros'}`}/>{!rsiKind&&<span className="qx-muted">{inst.currency==='USD'?'$':'€'}</span>}</span>
      {!rsiKind&&price&&<p className="qx-note">Cours actuel : {priceOf(ticker,price)}</p>}
      <button type="submit" className="qx-btn light small">Créer l’alerte</button>
      {error&&<p className="qx-error" role="alert">{error}</p>}
    </form>
    {state.alerts.length>0&&<div>{state.alerts.map(a=><div key={a.id} className="qx-alert-row"><span>{alertLabel(a)}{a.triggeredAt?<em> · déclenchée</em>:''}</span>
      <button className="qx-menu-del" aria-label="Supprimer l’alerte" onClick={()=>void qx.deleteAlert(a.id).catch(()=>{})}><X size={14}/></button></div>)}</div>}
  </div>;
}
