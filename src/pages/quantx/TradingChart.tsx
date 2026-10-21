import {useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, TickMarkType, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type SeriesType, type Time, type UTCTimestamp} from 'lightweight-charts';
import {bollinger, customSeries, macd, type Timeframe} from '../../lib/quantx/chart-math';
import {rsi, sma} from '../../lib/quantx/indicators';
import {fmtCompact, fmtNum, fmtPct} from '../../lib/quantx/format';
import {instrument} from '../../lib/quantx/mock/sim';
import type {QxIndicator, StandardIndicator} from '../../lib/quantx/model';
import type {Candle} from '../../lib/quantx/types';

/**
 * Graphique de QuantX : TradingView Lightweight Charts (licence Apache 2.0, attribution affichée sous le graphique).
 * Bougies ou ligne, volume, moyennes mobiles, Bollinger, RSI et MACD dans leurs panneaux, indicateurs personnels,
 * légende OHLC qui suit le réticule, tracés à la main (SVG au-dessus du panneau principal) et signaux d’une stratégie.
 */
export type Tool='cross'|'trend'|'hline'|'ray'|'fib'|'brush'|'text'|'ruler';
type Pt={t:number,p:number};
export type Drawing={id:string,kind:'trend'|'ray'|'fib'|'ruler',a:Pt,b:Pt}|{id:string,kind:'hline',a:Pt}|{id:string,kind:'brush',pts:Pt[]}|{id:string,kind:'text',a:Pt,text:string};
export type Signal={t:number,side:'achat'|'vente',label:string};

const C={bg:'#131316',grid:'rgba(255,255,255,0.045)',text:'#8A8A92',line:'rgba(255,255,255,0.06)',up:'#089981',down:'#F23645',
  ma50:'#F7B955',ma200:'#5EC2F2',bb:'#2962FF',bbMid:'#FF6D00',rsi:'#B39DDB',macd:'#26A69A',signal:'#FF6D00',draw:'#5EC2F2'};
export const STANDARD:{key:StandardIndicator,label:string,color:string}[]=[
  {key:'ma50',label:'Moyenne mobile 50',color:C.ma50},{key:'ma200',label:'Moyenne mobile 200',color:C.ma200},{key:'bb',label:'Bandes de Bollinger',color:C.bb},
  {key:'rsi',label:'RSI 14',color:C.rsi},{key:'macd',label:'MACD',color:C.macd},{key:'vol',label:'Volume',color:'#71717A'},
];
const FIB=[0,.236,.382,.5,.618,.786,1];
const paris=(o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('fr-FR',{...o,timeZone:'Europe/Paris'});
const F={year:paris({year:'numeric'}),month:paris({month:'short'}),day:paris({day:'numeric'}),time:paris({hour:'2-digit',minute:'2-digit'}),full:paris({day:'numeric',month:'short',year:'numeric'}),fullTime:paris({day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})};
const sec=(ms:number)=>Math.floor(ms/1000) as UTCTimestamp;
const line=(c:Candle[],v:(number|null)[])=>c.flatMap((x,i)=>v[i]===null||v[i]===undefined?[]:[{time:sec(x.t),value:v[i]!}]);

/** Niveaux de la position manuelle : prix d’achat moyen, stop loss, take profit (devise de l’actif). */
export type Levels={entry?:number,sl?:number,tp?:number};

export function TradingChart({candles,ticker,tf,shown,customs,type,tool,onToolDone,drawings,onDrawings,signals,levels={}}:{
  candles:Candle[],ticker:string,tf:Timeframe,shown:Set<StandardIndicator>,customs:QxIndicator[],type:'candles'|'line',
  tool:Tool,onToolDone:()=>void,drawings:Drawing[],onDrawings:(d:Drawing[])=>void,signals:Signal[],levels?:Levels}){
  const host=useRef<HTMLDivElement>(null);
  const api=useRef<{chart:IChartApi,main:ISeriesApi<SeriesType>,volume:ISeriesApi<'Histogram'>|null}|null>(null);
  const [hover,setHover]=useState<number|null>(null);
  const [frame,setFrame]=useState(0);
  const inst=instrument(ticker),intraday=!['1J','1S'].includes(tf);
  const fmtP=(p:number)=>fmtNum(p,inst.decimals);
  const index=useMemo(()=>new Map(candles.map((c,i)=>[sec(c.t),i])),[candles]);
  const indexRef=useRef(index);indexRef.current=index;
  const calc=useMemo(()=>{
    const close=candles.map(c=>c.c);
    return {ma50:sma(close,50),ma200:sma(close,200),bb:bollinger(close),rsi:rsi(close),macd:macd(close),customs:customs.map(c=>({c,v:customSeries(candles,c.kind,c.period)}))};
  },[candles,customs]);
  const structure=`${ticker}|${tf}|${type}|${[...shown].sort().join(',')}|${customs.map(c=>c.id+c.period+c.kind+c.color).join(',')}|${signals.length}`;

  // Création du graphique et de ses séries ; recréé quand la structure change (actif, unité, indicateurs affichés).
  useEffect(()=>{
    const el=host.current;if(!el||!candles.length)return;
    const chart=createChart(el,{
      autoSize:true,
      layout:{background:{type:ColorType.Solid,color:C.bg},textColor:C.text,fontFamily:'Geist, system-ui, sans-serif',fontSize:11,attributionLogo:true,panes:{separatorColor:'rgba(255,255,255,0.08)',separatorHoverColor:'rgba(255,255,255,0.12)'}},
      grid:{vertLines:{color:C.grid},horzLines:{color:C.grid}},
      crosshair:{mode:CrosshairMode.Normal,vertLine:{color:'rgba(255,255,255,0.35)',labelBackgroundColor:'#3F3F46'},horzLine:{color:'rgba(255,255,255,0.35)',labelBackgroundColor:'#3F3F46'}},
      rightPriceScale:{borderColor:C.line},
      timeScale:{borderColor:C.line,timeVisible:intraday,secondsVisible:false,rightOffset:6,barSpacing:7,
        tickMarkFormatter:(t:Time,k:TickMarkType)=>{const d=Number(t)*1000;return k===TickMarkType.Year?F.year.format(d):k===TickMarkType.Month?F.month.format(d):k===TickMarkType.DayOfMonth?F.day.format(d):F.time.format(d)}},
      localization:{locale:'fr-FR',priceFormatter:fmtP,timeFormatter:(t:Time)=>(intraday?F.fullTime:F.full).format(Number(t)*1000)},
    });
    const main:ISeriesApi<SeriesType>=type==='candles'
      ?chart.addSeries(CandlestickSeries,{upColor:C.up,downColor:C.down,borderVisible:false,wickUpColor:C.up,wickDownColor:C.down,priceLineColor:C.up})
      :chart.addSeries(LineSeries,{color:'#F4F4F5',lineWidth:2,priceLineColor:C.up});
    main.setData(type==='candles'?candles.map(c=>({time:sec(c.t),open:c.o,high:c.h,low:c.l,close:c.c})):candles.map(c=>({time:sec(c.t),value:c.c})));
    const quiet={priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false};
    let volume:ISeriesApi<'Histogram'>|null=null;
    if(shown.has('vol')){
      volume=chart.addSeries(HistogramSeries,{priceFormat:{type:'volume'},priceScaleId:'',...quiet});
      volume.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});
      volume.setData(candles.map(c=>({time:sec(c.t),value:c.v,color:c.c>=c.o?'rgba(8,153,129,0.35)':'rgba(242,54,69,0.35)'})));
    }
    const addLine=(v:(number|null)[],color:string,width:1|2=2,pane=0,style=LineStyle.Solid)=>chart.addSeries(LineSeries,{color,lineWidth:width,lineStyle:style,...quiet},pane).setData(line(candles,v));
    if(shown.has('ma50'))addLine(calc.ma50,C.ma50);
    if(shown.has('ma200'))addLine(calc.ma200,C.ma200);
    if(shown.has('bb')){addLine(calc.bb.up,C.bb,1);addLine(calc.bb.mid,C.bbMid,1);addLine(calc.bb.down,C.bb,1)}
    for(const {c,v} of calc.customs)addLine(v,c.color);
    let pane=1;
    if(shown.has('rsi')){
      const s=chart.addSeries(LineSeries,{color:C.rsi,lineWidth:1,...quiet,priceFormat:{type:'custom',formatter:(p:number)=>fmtNum(p,0)}},pane);
      s.setData(line(candles,calc.rsi));
      s.createPriceLine({price:70,color:'rgba(255,255,255,0.18)',lineStyle:LineStyle.Dashed,lineWidth:1,axisLabelVisible:true,title:''});
      s.createPriceLine({price:30,color:'rgba(255,255,255,0.18)',lineStyle:LineStyle.Dashed,lineWidth:1,axisLabelVisible:true,title:''});
      pane++;
    }
    if(shown.has('macd')){
      const h=chart.addSeries(HistogramSeries,{...quiet,priceFormat:{type:'custom',formatter:(p:number)=>fmtNum(p,2)}},pane);
      h.setData(candles.flatMap((x,i)=>{const v=calc.macd.hist[i];if(v===null)return [];const prev=calc.macd.hist[i-1]??0,rising=Math.abs(v)>Math.abs(prev);
        return [{time:sec(x.t),value:v,color:v>=0?(rising?'#26A69A':'#B2DFDB'):(rising?'#FF5252':'#FFCDD2')}]}));
      addLine(calc.macd.line,'#2962FF',1,pane);addLine(calc.macd.signal,C.signal,1,pane);
      pane++;
    }
    const panes=chart.panes();
    for(let i=1;i<panes.length;i++)panes[i].setHeight(shown.has('rsi')&&i===1?110:100);
    if(signals.length){
      const times=candles.map(c=>c.t);
      const snap=(t:number)=>{let lo=0,hi=times.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(times[m]<=t)lo=m;else hi=m-1}return sec(times[lo])};
      createSeriesMarkers(main,signals.filter(s=>s.t>=times[0]).map(s=>({time:snap(s.t),position:s.side==='achat'?'belowBar' as const:'aboveBar' as const,
        color:s.side==='achat'?C.up:C.down,shape:s.side==='achat'?'arrowUp' as const:'arrowDown' as const,text:s.label})).sort((a,b)=>a.time-b.time));
    }
    chart.timeScale().setVisibleLogicalRange({from:Math.max(0,candles.length-130),to:candles.length+6});
    let raf=0;
    const redraw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>setFrame(f=>f+1))};
    chart.timeScale().subscribeVisibleLogicalRangeChange(redraw);
    chart.timeScale().subscribeSizeChange(redraw);
    chart.subscribeCrosshairMove(p=>setHover(p.time!==undefined?indexRef.current.get(p.time as UTCTimestamp)??null:null));
    api.current={chart,main,volume};
    redraw();
    return()=>{cancelAnimationFrame(raf);api.current=null;chart.remove()};
  // Dépend seulement de la structure : les nouvelles bougies passent par l’effet suivant, sans tout redessiner.
  },[structure]);

  // Lignes de la position : recréées quand un niveau change ou quand le graphique est reconstruit.
  useEffect(()=>{
    const main=api.current?.main;if(!main)return;
    const lines=([['entry','Achat','rgba(244,244,245,0.55)',LineStyle.Dotted],['sl','Stop loss',C.down,LineStyle.Dashed],['tp','Take profit',C.up,LineStyle.Dashed]] as const)
      .flatMap(([k,title,color,lineStyle])=>levels[k]!==undefined?[main.createPriceLine({price:levels[k]!,color,lineStyle,lineWidth:k==='entry'?1:2,axisLabelVisible:true,title})]:[]);
    return()=>{for(const l of lines)try{main.removePriceLine(l)}catch{}};
  },[structure,levels.entry,levels.sl,levels.tp]);

  // Cotation en direct : la dernière bougie suit le prix sans redessiner tout le graphique.
  useEffect(()=>{
    const a=api.current,last=candles[candles.length-1];
    if(!a||!last)return;
    try{
      a.main.update(type==='candles'?{time:sec(last.t),open:last.o,high:last.h,low:last.l,close:last.c}:{time:sec(last.t),value:last.c});
      a.volume?.update({time:sec(last.t),value:last.v,color:last.c>=last.o?'rgba(8,153,129,0.35)':'rgba(242,54,69,0.35)'});
    }catch{}
  },[candles,type]);

  /* ───────── Légende ───────── */
  const i=hover??candles.length-1,x=candles[i],prev=candles[i-1]??x;
  const chg=x?x.c-prev.c:0,dir=x&&x.c>=x.o?'up':'down';
  const legend=[
    ...(shown.has('ma50')?[{label:'MM 50',v:calc.ma50[i],color:C.ma50}]:[]),
    ...(shown.has('ma200')?[{label:'MM 200',v:calc.ma200[i],color:C.ma200}]:[]),
    ...(shown.has('bb')?[{label:'BB 20 2',v:calc.bb.up[i],v2:calc.bb.down[i],color:C.bb}]:[]),
    ...calc.customs.map(({c,v})=>({label:c.name,v:v[i],color:c.color})),
    ...(shown.has('rsi')?[{label:'RSI 14',v:calc.rsi[i],color:C.rsi,dec:1}]:[]),
  ];

  /* ───────── Tracés ───────── */
  const barMs=candles.length>2?(candles[candles.length-1].t-candles[0].t)/(candles.length-1):60_000;
  const toL=(t:number)=>{const n=candles.length;if(!n)return 0;if(t>=candles[n-1].t)return n-1+(t-candles[n-1].t)/barMs;let lo=0,hi=n-1;while(lo<hi){const m=(lo+hi+1)>>1;if(candles[m].t<=t)lo=m;else hi=m-1}const span=(candles[lo+1]?.t??candles[lo].t+barMs)-candles[lo].t;return lo+(t-candles[lo].t)/span};
  const toT=(l:number)=>{const n=candles.length;if(l>=n-1)return candles[n-1].t+(l-(n-1))*barMs;const k=Math.max(0,Math.floor(l)),span=(candles[k+1]?.t??candles[k].t+barMs)-candles[k].t;return candles[k].t+(l-k)*span};
  const a=api.current;
  void frame;
  const W=a?Math.max(0,(host.current?.clientWidth??0)-a.chart.priceScale('right').width()):0;
  const H=a?a.chart.panes()[0]?.getHeight()??0:0;
  const X=(t:number)=>a?.chart.timeScale().logicalToCoordinate(toL(t) as never)??-9999;
  const Y=(p:number)=>a?.main.priceToCoordinate(p)??-9999;
  const at=(e:ReactPointerEvent<SVGSVGElement>):Pt|null=>{
    if(!a)return null;const r=e.currentTarget.getBoundingClientRect(),lx=e.clientX-r.left,ly=e.clientY-r.top;
    const l=a.chart.timeScale().coordinateToLogical(lx),p=a.main.coordinateToPrice(ly);
    return l===null||p===null?null:{t:toT(l),p};
  };
  const [draft,setDraft]=useState<Drawing|null>(null);
  const [typing,setTyping]=useState<{pt:Pt,x:number,y:number}|null>(null);
  const id=()=>crypto.randomUUID();
  const down=(e:ReactPointerEvent<SVGSVGElement>)=>{
    const pt=at(e);if(!pt)return;
    if(tool==='hline'){onDrawings([...drawings,{id:id(),kind:'hline',a:pt}]);onToolDone();return}
    if(tool==='text'){const r=e.currentTarget.getBoundingClientRect();setTyping({pt,x:e.clientX-r.left,y:e.clientY-r.top});return}
    if(tool==='brush'){e.currentTarget.setPointerCapture(e.pointerId);setDraft({id:id(),kind:'brush',pts:[pt]});return}
    if(draft&&'b' in draft){onDrawings([...drawings,{...draft,b:pt}]);setDraft(null);onToolDone();return}
    if(tool==='trend'||tool==='ray'||tool==='fib'||tool==='ruler')setDraft({id:id(),kind:tool,a:pt,b:pt});
  };
  const move=(e:ReactPointerEvent<SVGSVGElement>)=>{
    if(!draft)return;const pt=at(e);if(!pt)return;
    if(draft.kind==='brush')setDraft({...draft,pts:[...draft.pts,pt]});
    else if('b' in draft)setDraft({...draft,b:pt});
  };
  const up=()=>{if(draft?.kind==='brush'){if(draft.pts.length>1)onDrawings([...drawings,draft]);setDraft(null);onToolDone()}};
  useEffect(()=>{setDraft(null);setTyping(null)},[tool,ticker,tf]);

  const render=(d:Drawing,preview=false)=>{
    const s={stroke:C.draw,strokeWidth:1.5,fill:'none',opacity:preview?.7:1};
    switch(d.kind){
      case 'hline':{const y=Y(d.a.p);return <g key={d.id}><line x1={0} x2={W} y1={y} y2={y} {...s}/><text x={6} y={y-5} fill={C.draw}>{fmtP(d.a.p)}</text></g>}
      case 'trend':return <line key={d.id} x1={X(d.a.t)} y1={Y(d.a.p)} x2={X(d.b.t)} y2={Y(d.b.p)} {...s}/>;
      case 'ray':{const x1=X(d.a.t),y1=Y(d.a.p),x2=X(d.b.t),y2=Y(d.b.p),k=x2===x1?0:(y2-y1)/(x2-x1),xe=x2>=x1?W:0;return <line key={d.id} x1={x1} y1={y1} x2={xe} y2={x2===x1?y2:y1+k*(xe-x1)} {...s}/>}
      case 'fib':{const x1=Math.min(X(d.a.t),X(d.b.t));return <g key={d.id}>{FIB.map(f=>{const p=d.b.p+(d.a.p-d.b.p)*f,y=Y(p);return <g key={f}><line x1={x1} x2={W} y1={y} y2={y} {...s} strokeWidth={1} strokeDasharray={f===0||f===1?undefined:'4 4'}/><text x={x1+4} y={y-4} fill={C.draw}>{fmtNum(f,3)} · {fmtP(p)}</text></g>})}</g>}
      case 'brush':return <path key={d.id} d={d.pts.map((p,k)=>`${k?'L':'M'}${X(p.t)} ${Y(p.p)}`).join(' ')} {...s} strokeLinecap="round" strokeLinejoin="round"/>;
      case 'text':return <text key={d.id} x={X(d.a.t)} y={Y(d.a.p)} fill="#F4F4F5" fontSize={13}>{d.text}</text>;
      case 'ruler':{const x1=X(d.a.t),x2=X(d.b.t),y1=Y(d.a.p),y2=Y(d.b.p),pct=(d.b.p/d.a.p-1)*100,bars=Math.round(toL(d.b.t)-toL(d.a.t)),col=pct>=0?C.up:C.down;
        return <g key={d.id}><rect x={Math.min(x1,x2)} y={Math.min(y1,y2)} width={Math.abs(x2-x1)} height={Math.abs(y2-y1)} fill={col} fillOpacity={.15} stroke={col} strokeWidth={1}/>
          <text x={x2+6} y={y2} fill={col}>{fmtPct(pct)} · {bars} bougie{Math.abs(bars)>1?'s':''}</text></g>}
    }
  };

  return <div className="qx-chart-host">
    <div className="qx-watermark" aria-hidden="true">{inst.label} · {tf}</div>
    <div ref={host} className="qx-chart-canvas" role="img" aria-label={`Graphique ${inst.name}, unité ${tf}`}/>
    {x&&<div className="qx-ohlc" aria-live="off">
      <div><b>{inst.name} · {tf}</b>
        <span>O <span className={dir}>{fmtP(x.o)}</span></span><span>H <span className={dir}>{fmtP(x.h)}</span></span>
        <span>B <span className={dir}>{fmtP(x.l)}</span></span><span>C <span className={dir}>{fmtP(x.c)}</span></span>
        <span className={chg>=0?'up':'down'}>{chg>=0?'+':'−'}{fmtP(Math.abs(chg))} ({fmtPct(prev.c?chg/prev.c*100:0)})</span></div>
      <p>Vol <span style={{color:'#E4E4E7'}}>{fmtCompact(x.v)}</span> · {(intraday?F.fullTime:F.full).format(x.t)}</p>
      {legend.map(l=><p key={l.label}><i style={{background:l.color}}/>{l.label} <span style={{color:l.color}}>{l.v===null||l.v===undefined?'—':l.dec?fmtNum(l.v,l.dec):fmtP(l.v)}{'v2' in l&&l.v2!=null?` · ${fmtP(l.v2)}`:''}</span></p>)}
    </div>}
    {a&&W>0&&<svg className={`qx-draw ${tool!=='cross'?'active':''}`} width={W} height={H} style={{pointerEvents:tool==='cross'?'none':'auto'}}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} aria-hidden="true">
      {drawings.map(d=>render(d))}
      {draft&&render(draft,true)}
    </svg>}
    {typing&&<input className="qx-text-input" autoFocus style={{left:typing.x,top:typing.y-15}} placeholder="Texte, puis Entrée" maxLength={60}
      onKeyDown={e=>{if(e.key==='Enter'&&e.currentTarget.value.trim()){onDrawings([...drawings,{id:id(),kind:'text',a:typing.pt,text:e.currentTarget.value.trim()}]);setTyping(null);onToolDone()}else if(e.key==='Escape')setTyping(null)}}
      onBlur={()=>setTyping(null)}/>}
  </div>;
}
