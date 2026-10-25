import {useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {AreaSeries, BarSeries, BaselineSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, TickMarkType, createChart, createSeriesMarkers,
  type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesType, type Time, type UTCTimestamp} from 'lightweight-charts';
import {Settings2, X as Close} from 'lucide-react';
import {fmtCompact, fmtEur, fmtNum, fmtPct, fmtQty} from '../../lib/quantx/format';
import {priceOf} from '../../lib/quantx/display';
import {instrument} from '../../lib/quantx/mock/sim';
import type {ChartPoint, Drawing} from '../../lib/quantx/model';
import {computeStudy, studyDef, studyName, UP, DOWN, type Out} from '../../lib/quantx/studies';
import type {Candle} from '../../lib/quantx/types';
import type {ChartEngineProps, ChartType} from './chart-engine';

/**
 * Moteur de graphique de QuantX (contrat ChartEngine) : TradingView Lightweight Charts, licence Apache 2.0,
 * attribution affichée sous le graphique. Sept types de graphique, indicateurs de la bibliothèque (studies.ts) sur le prix
 * ou dans leurs panneaux, zones et niveaux dessinés en SVG au-dessus du panneau principal, tracés à la main,
 * et la position manuelle avec son stop loss / take profit qu’on fait glisser à la souris.
 */
const C={bg:'#161618',grid:'rgba(255,255,255,0.04)',text:'#8A8A92',line:'rgba(255,255,255,0.06)',draw:'#5EC2F2',entry:'rgba(244,244,245,0.6)'};
const FIB=[0,.236,.382,.5,.618,.786,1];
const paris=(o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('fr-FR',{...o,timeZone:'Europe/Paris'});
const F={year:paris({year:'numeric'}),month:paris({month:'short'}),day:paris({day:'numeric'}),time:paris({hour:'2-digit',minute:'2-digit'}),full:paris({day:'numeric',month:'short',year:'numeric'}),fullTime:paris({day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})};
const sec=(ms:number)=>Math.floor(ms/1000) as UTCTimestamp;
const lineData=(c:Candle[],v:(number|null)[])=>c.flatMap((x,i)=>v[i]===null||v[i]===undefined?[]:[{time:sec(x.t),value:v[i]!}]);
const STYLE={solid:LineStyle.Solid,dashed:LineStyle.Dashed,dots:LineStyle.Solid};

/** Bougies Heikin Ashi : moyenne des prix, ouverture lissée. */
function heikin(c:Candle[]):Candle[]{
  const out:Candle[]=[];
  c.forEach((x,i)=>{const cl=(x.o+x.h+x.l+x.c)/4,o=i?(out[i-1].o+out[i-1].c)/2:(x.o+x.c)/2;out.push({t:x.t,o,c:cl,h:Math.max(x.h,o,cl),l:Math.min(x.l,o,cl),v:x.v})});
  return out;
}
const ohlc=(c:Candle)=>({time:sec(c.t),open:c.o,high:c.h,low:c.l,close:c.c});
function addMain(chart:IChartApi,type:ChartType):ISeriesApi<SeriesType>{
  switch(type){
    case 'candles':case 'heikin':return chart.addSeries(CandlestickSeries,{upColor:UP,downColor:DOWN,borderVisible:false,wickUpColor:UP,wickDownColor:DOWN,priceLineColor:UP});
    case 'hollow':return chart.addSeries(CandlestickSeries,{upColor:'rgba(0,0,0,0)',downColor:DOWN,borderVisible:true,borderUpColor:UP,borderDownColor:DOWN,wickUpColor:UP,wickDownColor:DOWN,priceLineColor:UP});
    case 'bars':return chart.addSeries(BarSeries,{upColor:UP,downColor:DOWN,thinBars:false,priceLineColor:UP});
    case 'line':return chart.addSeries(LineSeries,{color:'#F4F4F5',lineWidth:2,priceLineColor:UP});
    case 'area':return chart.addSeries(AreaSeries,{lineColor:'#F4F4F5',topColor:'rgba(244,244,245,0.16)',bottomColor:'rgba(244,244,245,0)',lineWidth:2,priceLineColor:UP});
    case 'baseline':return chart.addSeries(BaselineSeries,{topLineColor:UP,topFillColor1:'rgba(61,214,140,0.18)',topFillColor2:'rgba(61,214,140,0.02)',bottomLineColor:DOWN,bottomFillColor1:'rgba(255,122,122,0.02)',bottomFillColor2:'rgba(255,122,122,0.18)',lineWidth:2});
  }
}
const mainData=(c:Candle[],type:ChartType)=>type==='line'||type==='area'||type==='baseline'?c.map(x=>({time:sec(x.t),value:x.c})):(type==='heikin'?heikin(c):c).map(ohlc);

/** Distance (pixels) d’un point au segment [a, b]. */
function segDist(px:number,py:number,ax:number,ay:number,bx:number,by:number){
  const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l)):0;
  return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
}

type Drag={which:'sl'|'tp',price:number};

export function TradingChart({candles,ticker,tf,type,studies,signals,tool,onToolDone,drawings,onDrawings,onStudyEdit,onStudyRemove,position=null,onLevels,onPreview,quote=null,live=false,readOnly=false}:ChartEngineProps){
  const host=useRef<HTMLDivElement>(null),svgRef=useRef<SVGSVGElement>(null);
  type Bound={id:string,series:ISeriesApi<SeriesType>[],hist?:ISeriesApi<'Histogram'>};
  const api=useRef<{chart:IChartApi,main:ISeriesApi<SeriesType>,bound:Bound[],markers:ISeriesMarkersPluginApi<Time>}|null>(null);
  const [hover,setHover]=useState<number|null>(null);
  const [frame,setFrame]=useState(0);
  const inst=instrument(ticker),intraday=!['1J','1S'].includes(tf);
  const fmtP=(p:number)=>fmtNum(p,inst.decimals);
  const cur=inst.currency==='USD'?'$':'€';
  const index=useMemo(()=>new Map(candles.map((c,i)=>[sec(c.t),i])),[candles]);
  const indexRef=useRef(index);indexRef.current=index;
  const calc=useMemo(()=>studies.map(s=>({s,out:computeStudy(candles,s)})),[candles,studies]);
  const structure=`${ticker}|${tf}|${type}|${studies.map(s=>`${s.id}:${s.type}:${JSON.stringify(s.params)}:${s.color}`).join(',')}|${signals.length}`;

  // Création du graphique, de ses séries et de ses panneaux ; recréé quand la structure change (actif, unité, type, indicateurs).
  useEffect(()=>{
    const el=host.current;if(!el||!candles.length)return;
    const chart=createChart(el,{
      autoSize:true,
      layout:{background:{type:ColorType.Solid,color:C.bg},textColor:C.text,fontFamily:'Geist, system-ui, sans-serif',fontSize:11,attributionLogo:true,panes:{separatorColor:'rgba(255,255,255,0.08)',separatorHoverColor:'rgba(255,255,255,0.12)'}},
      grid:{vertLines:{color:C.grid},horzLines:{color:C.grid}},
      crosshair:{mode:CrosshairMode.Normal,vertLine:{color:'rgba(255,255,255,0.35)',labelBackgroundColor:'#3F3F46'},horzLine:{color:'rgba(255,255,255,0.35)',labelBackgroundColor:'#3F3F46'}},
      rightPriceScale:{borderColor:C.line},
      timeScale:{borderColor:C.line,timeVisible:intraday,secondsVisible:false,rightOffset:8,barSpacing:7,
        tickMarkFormatter:(t:Time,k:TickMarkType)=>{const d=Number(t)*1000;return k===TickMarkType.Year?F.year.format(d):k===TickMarkType.Month?F.month.format(d):k===TickMarkType.DayOfMonth?F.day.format(d):F.time.format(d)}},
      localization:{locale:'fr-FR',priceFormatter:fmtP,timeFormatter:(t:Time)=>(intraday?F.fullTime:F.full).format(Number(t)*1000)},
    });
    const main=addMain(chart,type);
    main.setData(mainData(candles,type));
    shape.current={first:candles[0].t,len:candles.length};
    if(type==='baseline')(main as ISeriesApi<'Baseline'>).applyOptions({baseValue:{type:'price',price:candles[Math.max(0,candles.length-130)].c}});
    const quiet={priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false};
    const bound:Bound[]=[];
    let pane=1;
    for(const s of studies){
      const def=studyDef(s.type);if(!def)continue;
      const out=computeStudy(candles,s),b:Bound={id:s.id,series:[]};
      const fmt=def.placement==='pane'?{priceFormat:{type:'custom' as const,formatter:(p:number)=>fmtNum(p,out.decimals??2)}}:{};
      const where=def.placement==='pane'?pane:0;
      if(def.placement==='volume'){
        b.hist=chart.addSeries(HistogramSeries,{priceFormat:{type:'volume'},priceScaleId:'',...quiet});
        b.hist.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});
      }else{
        if(out.hist)b.hist=chart.addSeries(HistogramSeries,{...quiet,...fmt},where);
        for(const l of out.lines)b.series.push(chart.addSeries(LineSeries,{color:l.color,lineWidth:l.width??(def.placement==='pane'?1:2),lineStyle:STYLE[l.style??'solid'],
          ...(l.style==='dots'?{lineVisible:false,pointMarkersVisible:true,pointMarkersRadius:1.6}:{}),...quiet,...fmt},where));
        const first=b.series[0]??b.hist;
        for(const g of out.guides??[])first?.createPriceLine({price:g,color:'rgba(255,255,255,0.18)',lineStyle:LineStyle.Dashed,lineWidth:1,axisLabelVisible:true,title:''});
        if(def.placement==='pane')pane++;
      }
      bound.push(b);
    }
    const panes=chart.panes();
    for(let i=1;i<panes.length;i++)panes[i].setHeight(100);
    const markers=createSeriesMarkers(main,[]);
    chart.timeScale().setVisibleLogicalRange({from:Math.max(0,candles.length-130),to:candles.length+8});
    let raf=0;
    const redraw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>setFrame(f=>f+1))};
    chart.timeScale().subscribeVisibleLogicalRangeChange(redraw);
    chart.timeScale().subscribeSizeChange(redraw);
    chart.subscribeCrosshairMove(p=>{setHover(p.time!==undefined?indexRef.current.get(p.time as UTCTimestamp)??null:null);redraw()});
    api.current={chart,main,bound,markers};
    setFrame(f=>f+1);
    return()=>{cancelAnimationFrame(raf);api.current=null;chart.remove()};
  // Dépend seulement de la structure : les nouvelles bougies passent par les effets suivants, sans tout recréer.
  },[structure]);

  // Valeurs des indicateurs, signaux et niveaux : recalculés à chaque nouvelle bougie.
  useEffect(()=>{
    const a=api.current;if(!a)return;
    const levels:IPriceLine[]=[];
    for(const {s,out} of calc){
      const b=a.bound.find(x=>x.id===s.id);if(!b)continue;
      out.lines.forEach((l,k)=>b.series[k]?.setData(lineData(candles,l.values)));
      if(b.hist&&out.hist)b.hist.setData(candles.flatMap((x,i)=>out.hist!.values[i]==null?[]:[{time:sec(x.t),value:out.hist!.values[i]!,color:out.hist!.colors[i]}]));
      for(const l of out.levels??[])levels.push(a.main.createPriceLine({price:l.price,color:l.color,lineStyle:LineStyle.Dotted,lineWidth:1,axisLabelVisible:true,title:l.label.split(' ·')[0]}));
    }
    const times=candles.map(c=>c.t);
    const snap=(t:number)=>{let lo=0,hi=times.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(times[m]<=t)lo=m;else hi=m-1}return sec(times[lo])};
    const marks=[
      ...calc.flatMap(({out})=>(out.marks??[]).map(m=>({time:sec(candles[m.i].t),position:m.side==='up'?'belowBar' as const:'aboveBar' as const,color:m.side==='up'?UP:DOWN,shape:m.side==='up'?'arrowUp' as const:'arrowDown' as const,text:m.text}))),
      ...signals.filter(s=>s.t>=times[0]).map(s=>({time:snap(s.t),position:s.side==='achat'?'belowBar' as const:'aboveBar' as const,color:s.side==='achat'?UP:DOWN,shape:s.side==='achat'?'arrowUp' as const:'arrowDown' as const,text:s.label})),
    ].sort((x,y)=>x.time-y.time);
    a.markers.setMarkers(marks);
    return()=>{for(const l of levels)try{a.main.removePriceLine(l)}catch{}};
  },[calc,structure]);

  // Cotation en direct : la dernière bougie suit le prix sans tout redessiner ; si la série a changé (vrais cours arrivés), tout est rechargé.
  const shape=useRef({first:candles[0]?.t,len:candles.length});
  useEffect(()=>{
    const a=api.current;if(!a||!candles.length)return;
    const prev=shape.current;shape.current={first:candles[0].t,len:candles.length};
    try{
      if(prev.first!==candles[0].t||Math.abs(prev.len-candles.length)>1)a.main.setData(mainData(candles,type));
      else{const d=mainData(candles.slice(-2),type);a.main.update(d[d.length-1] as never)}
    }catch{a.main.setData(mainData(candles,type))}
  },[candles,type]);

  /* ───────── Coordonnées ───────── */
  const barMs=candles.length>2?(candles[candles.length-1].t-candles[0].t)/(candles.length-1):60_000;
  const toL=(t:number)=>{const n=candles.length;if(!n)return 0;if(t>=candles[n-1].t)return n-1+(t-candles[n-1].t)/barMs;if(t<=candles[0].t)return (t-candles[0].t)/barMs;let lo=0,hi=n-1;while(lo<hi){const m=(lo+hi+1)>>1;if(candles[m].t<=t)lo=m;else hi=m-1}const span=(candles[lo+1]?.t??candles[lo].t+barMs)-candles[lo].t;return lo+(t-candles[lo].t)/span};
  const toT=(l:number)=>{const n=candles.length;if(l>=n-1)return candles[n-1].t+(l-(n-1))*barMs;if(l<0)return candles[0].t+l*barMs;const k=Math.floor(l),span=(candles[k+1]?.t??candles[k].t+barMs)-candles[k].t;return candles[k].t+(l-k)*span};
  const a=api.current;
  void frame;
  const W=a?Math.max(0,(host.current?.clientWidth??0)-a.chart.priceScale('right').width()):0;
  const H=a?a.chart.panes()[0]?.getHeight()??0:0;
  const XL=(l:number)=>a?.chart.timeScale().logicalToCoordinate(l as never)??-9999;
  const X=(t:number)=>XL(toL(t));
  const Y=(p:number)=>a?.main.priceToCoordinate(p)??-9999;
  const local=(e:{clientX:number,clientY:number})=>{const r=svgRef.current?.getBoundingClientRect();return r?{x:e.clientX-r.left,y:e.clientY-r.top}:{x:0,y:0}};
  const at=(e:{clientX:number,clientY:number}):ChartPoint|null=>{
    if(!a)return null;const {x,y}=local(e);
    const l=a.chart.timeScale().coordinateToLogical(x),p=a.main.coordinateToPrice(y);
    return l===null||p===null||p<=0?null:{t:toT(l),p};
  };

  /* ───────── Tracés ───────── */
  const [draft,setDraft]=useState<Drawing|null>(null);
  const [typing,setTyping]=useState<{pt:ChartPoint,x:number,y:number}|null>(null);
  const id=()=>crypto.randomUUID();
  const two=['trend','ray','extended','arrow','fib','ruler','rect','channel'] as const;
  /** Tracé le plus proche du clic (8 px au plus), pour la gomme. */
  function nearest(px:number,py:number){
    let best:{d:number,id:string}|null=null;
    for(const d of drawings){
      let dist=Infinity;
      switch(d.kind){
        case 'hline':dist=Math.abs(py-Y(d.a.p));break;
        case 'hray':dist=px>=X(d.a.t)-4?Math.abs(py-Y(d.a.p)):Infinity;break;
        case 'vline':dist=Math.abs(px-X(d.a.t));break;
        case 'text':dist=px>=X(d.a.t)-4&&px<=X(d.a.t)+d.text.length*7.5&&Math.abs(py-(Y(d.a.p)-5))<10?0:Infinity;break;
        case 'brush':for(let k=1;k<d.pts.length;k++)dist=Math.min(dist,segDist(px,py,X(d.pts[k-1].t),Y(d.pts[k-1].p),X(d.pts[k].t),Y(d.pts[k].p)));break;
        case 'rect':case 'ruler':{const x1=Math.min(X(d.a.t),X(d.b.t)),x2=Math.max(X(d.a.t),X(d.b.t)),y1=Math.min(Y(d.a.p),Y(d.b.p)),y2=Math.max(Y(d.a.p),Y(d.b.p));dist=px>=x1-4&&px<=x2+4&&py>=y1-4&&py<=y2+4?0:Infinity;break}
        case 'fib':{const x1=Math.min(X(d.a.t),X(d.b.t));if(px>=x1-4)for(const f of FIB)dist=Math.min(dist,Math.abs(py-Y(d.b.p+(d.a.p-d.b.p)*f)));break}
        case 'channel':{const off=d.c.p-(d.a.p+(d.b.p-d.a.p)*((toL(d.c.t)-toL(d.a.t))/((toL(d.b.t)-toL(d.a.t))||1)));
          dist=Math.min(segDist(px,py,X(d.a.t),Y(d.a.p),X(d.b.t),Y(d.b.p)),segDist(px,py,X(d.a.t),Y(d.a.p+off),X(d.b.t),Y(d.b.p+off)));break}
        default:{const [ax,ay,bx,by]=ends(d);dist=segDist(px,py,ax,ay,bx,by)}
      }
      if(dist<=8&&(!best||dist<best.d))best={d:dist,id:d.id};
    }
    return best?.id??null;
  }
  /** Extrémités affichées d’une ligne : prolongée à droite (demi-droite) ou des deux côtés (droite). */
  function ends(d:Extract<Drawing,{b:ChartPoint}>):[number,number,number,number]{
    const x1=X(d.a.t),y1=Y(d.a.p),x2=X(d.b.t),y2=Y(d.b.p);
    if(d.kind!=='ray'&&d.kind!=='extended')return [x1,y1,x2,y2];
    const k=x2===x1?0:(y2-y1)/(x2-x1),right=x2>=x1?W:0,left=x2>=x1?0:W;
    return d.kind==='ray'?[x1,y1,right,y1+k*(right-x1)]:[left,y1+k*(left-x1),right,y1+k*(right-x1)];
  }
  const stage=useRef(0);
  const down=(e:ReactPointerEvent<SVGSVGElement>)=>{
    if(readOnly)return;
    if(tool==='erase'){const {x,y}=local(e),hit=nearest(x,y);if(hit)onDrawings(drawings.filter(d=>d.id!==hit));return}
    const pt=at(e);if(!pt)return;
    if(tool==='hline'||tool==='hray'||tool==='vline'){onDrawings([...drawings,{id:id(),kind:tool,a:pt}]);onToolDone();return}
    if(tool==='text'){const {x,y}=local(e);setTyping({pt,x,y});return}
    if(tool==='brush'){e.currentTarget.setPointerCapture(e.pointerId);setDraft({id:id(),kind:'brush',pts:[pt]});return}
    if(draft&&draft.kind==='channel'&&stage.current===1){setDraft({...draft,b:pt,c:pt});stage.current=2;return}
    if(draft&&draft.kind==='channel'&&stage.current===2){onDrawings([...drawings,{...draft,c:pt}]);setDraft(null);stage.current=0;onToolDone();return}
    if(draft&&'b' in draft){onDrawings([...drawings,{...draft,b:pt}]);setDraft(null);onToolDone();return}
    if(tool==='channel'){setDraft({id:id(),kind:'channel',a:pt,b:pt,c:pt});stage.current=1;return}
    if((two as readonly string[]).includes(tool))setDraft({id:id(),kind:tool as 'trend',a:pt,b:pt});
  };
  const move=(e:ReactPointerEvent<SVGSVGElement>)=>{
    if(!draft)return;const pt=at(e);if(!pt)return;
    if(draft.kind==='brush'){const last=draft.pts[draft.pts.length-1],{x,y}=local(e);if(Math.hypot(X(last.t)-x,Y(last.p)-y)>3)setDraft({...draft,pts:[...draft.pts,pt].slice(0,300)});}
    else if(draft.kind==='channel')setDraft(stage.current===1?{...draft,b:pt,c:pt}:{...draft,c:pt});
    else if('b' in draft)setDraft({...draft,b:pt});
  };
  const up=()=>{if(draft?.kind==='brush'){if(draft.pts.length>1)onDrawings([...drawings,draft]);setDraft(null);onToolDone()}};
  useEffect(()=>{setDraft(null);setTyping(null);stage.current=0},[tool,ticker,tf]);

  const renderDrawing=(d:Drawing,preview=false)=>{
    const s={stroke:C.draw,strokeWidth:1.5,fill:'none',opacity:preview?.7:1};
    switch(d.kind){
      case 'hline':{const y=Y(d.a.p);return <g key={d.id}><line x1={0} x2={W} y1={y} y2={y} {...s}/><text x={6} y={y-5} fill={C.draw}>{fmtP(d.a.p)}</text></g>}
      case 'hray':{const y=Y(d.a.p),x=X(d.a.t);return <g key={d.id}><line x1={x} x2={W} y1={y} y2={y} {...s}/><text x={x+4} y={y-5} fill={C.draw}>{fmtP(d.a.p)}</text></g>}
      case 'vline':{const x=X(d.a.t);return <line key={d.id} x1={x} x2={x} y1={0} y2={H} {...s}/>}
      case 'trend':case 'ray':case 'extended':{const [x1,y1,x2,y2]=ends(d);return <line key={d.id} x1={x1} y1={y1} x2={x2} y2={y2} {...s}/>}
      case 'arrow':return <line key={d.id} x1={X(d.a.t)} y1={Y(d.a.p)} x2={X(d.b.t)} y2={Y(d.b.p)} {...s} markerEnd="url(#qx-arrow)"/>;
      case 'rect':{const x1=X(d.a.t),x2=X(d.b.t),y1=Y(d.a.p),y2=Y(d.b.p);return <rect key={d.id} x={Math.min(x1,x2)} y={Math.min(y1,y2)} width={Math.abs(x2-x1)} height={Math.abs(y2-y1)} {...s} fill={C.draw} fillOpacity={.08}/>}
      case 'channel':{
        const la=toL(d.a.t),lb=toL(d.b.t),slope=(d.b.p-d.a.p)/((lb-la)||1),off=d.c.p-(d.a.p+slope*(toL(d.c.t)-la));
        const p=(dp:number)=>`${X(d.a.t)},${Y(d.a.p+dp)} ${X(d.b.t)},${Y(d.b.p+dp)}`;
        return <g key={d.id}><polygon points={`${p(0)} ${X(d.b.t)},${Y(d.b.p+off)} ${X(d.a.t)},${Y(d.a.p+off)}`} fill={C.draw} fillOpacity={.06} stroke="none"/>
          <polyline points={p(0)} {...s}/><polyline points={p(off)} {...s}/><polyline points={p(off/2)} {...s} strokeDasharray="4 4" strokeWidth={1}/></g>;
      }
      case 'fib':{const x1=Math.min(X(d.a.t),X(d.b.t));return <g key={d.id}>{FIB.map(f=>{const p=d.b.p+(d.a.p-d.b.p)*f,y=Y(p);return <g key={f}><line x1={x1} x2={W} y1={y} y2={y} {...s} strokeWidth={1} strokeDasharray={f===0||f===1?undefined:'4 4'}/><text x={x1+4} y={y-4} fill={C.draw}>{fmtNum(f,3)} · {fmtP(p)}</text></g>})}</g>}
      case 'brush':return <path key={d.id} d={d.pts.map((p,k)=>`${k?'L':'M'}${X(p.t)} ${Y(p.p)}`).join(' ')} {...s} strokeLinecap="round" strokeLinejoin="round"/>;
      case 'text':return <text key={d.id} x={X(d.a.t)} y={Y(d.a.p)} fill="#F4F4F5" fontSize={13}>{d.text}</text>;
      case 'ruler':{const x1=X(d.a.t),x2=X(d.b.t),y1=Y(d.a.p),y2=Y(d.b.p),pct=(d.b.p/d.a.p-1)*100,bars=Math.round(toL(d.b.t)-toL(d.a.t)),col=pct>=0?UP:DOWN;
        return <g key={d.id}><rect x={Math.min(x1,x2)} y={Math.min(y1,y2)} width={Math.abs(x2-x1)} height={Math.abs(y2-y1)} fill={col} fillOpacity={.15} stroke={col} strokeWidth={1}/>
          <text x={x2+6} y={y2} fill={col}>{fmtPct(pct)} · {fmtP(d.b.p-d.a.p)} · {bars} bougie{Math.abs(bars)>1?'s':''}</text></g>}
    }
  };

  /** Zones, segments, nuage d’Ichimoku : dessinés au-dessus du panneau principal. */
  const renderStudy=(out:Out,key:string)=><g key={key}>
    {out.cloud&&(()=>{
      const pts=candles.map((_,i)=>({i,a:out.cloud!.a[i],b:out.cloud!.b[i]})).filter(p=>p.a!=null&&p.b!=null) as {i:number,a:number,b:number}[];
      const runs:typeof pts[]=[];for(const p of pts){const r=runs[runs.length-1],up=p.a>=p.b;if(r&&r[r.length-1].i===p.i-1&&(r[0].a>=r[0].b)===up)r.push(p);else runs.push([p])}
      return runs.map((r,k)=><polygon key={k} points={[...r.map(p=>`${XL(p.i)},${Y(p.a)}`),...[...r].reverse().map(p=>`${XL(p.i)},${Y(p.b)}`)].join(' ')} fill={r[0].a>=r[0].b?UP:DOWN} fillOpacity={.1}/>);
    })()}
    {out.zones?.map((z,k)=>{const x1=XL(z.from),x2=z.open?W:XL(z.to),y1=Y(z.top),y2=Y(z.bottom),col=z.side==='up'?UP:DOWN;
      return <g key={k}><rect x={x1} y={Math.min(y1,y2)} width={Math.max(1,x2-x1)} height={Math.max(1,Math.abs(y2-y1))} fill={col} fillOpacity={z.open?.14:.06} stroke={col} strokeOpacity={z.open?.6:.25} strokeWidth={1}/>
        {z.open&&<text x={x1+4} y={Math.min(y1,y2)+11} fill={col} fontSize={10}>{z.label}</text>}</g>})}
    {out.segments?.map((g,k)=>{const y=Y(g.price),x1=XL(g.from),x2=XL(g.to);return <g key={`s${k}`}><line x1={x1} x2={x2} y1={y} y2={y} stroke={g.color} strokeWidth={1} strokeDasharray="4 3"/><text x={(x1+x2)/2} y={y-4} fill={g.color} fontSize={10} textAnchor="middle">{g.label}</text></g>})}
  </g>;

  /* ───────── Position, stop loss et take profit à la souris ───────── */
  const [drag,setDrag]=useState<Drag|null>(null);
  const dragRef=useRef<Drag|null>(null);dragRef.current=drag;
  const previewRef=useRef(onPreview);previewRef.current=onPreview;
  useEffect(()=>{previewRef.current?.(drag)},[drag]);
  const last=candles[candles.length-1]?.c??0;
  /** Le stop reste sous le cours actuel, l’objectif au-dessus (même règle que le serveur). */
  const clampLevel=(which:'sl'|'tp',p:number)=>which==='sl'?Math.min(p,last*(1-1e-4)):Math.max(p,last*(1+1e-4));
  const startDrag=(which:'sl'|'tp',e:ReactPointerEvent)=>{
    if(!position||readOnly)return;
    e.stopPropagation();e.preventDefault();
    const from=position[which]??position.entry;
    setDrag({which,price:clampLevel(which,from)});
    const onMove=(ev:PointerEvent)=>{const p=api.current?.main.coordinateToPrice(local(ev).y);if(p&&p>0)setDrag(d=>d&&{...d,price:clampLevel(d.which,p)})};
    const onUp=()=>{
      window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);
      const d=dragRef.current;setDrag(null);
      if(d&&position)onLevels?.({sl:d.which==='sl'?Number(d.price.toPrecision(8)):position.sl??null,tp:d.which==='tp'?Number(d.price.toPrecision(8)):position.tp??null});
    };
    window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);
  };
  const levelTag=(which:'sl'|'tp',price:number)=>{
    if(!position)return '';
    const pct=(price/position.entry-1)*100,eur=position.pnlAt(price);
    return `${which==='sl'?'SL':'TP'} ${fmtP(price)} ${cur} · ${fmtPct(pct)} · ${eur>=0?'+':'−'}${fmtEur(Math.abs(eur))}`;
  };
  const renderPosition=()=>{
    if(!position)return null;
    // Étiquettes gardées dans le graphique (collées au bord) quand le niveau est hors champ : les poignées restent atteignables.
    const pin=(y:number)=>Math.min(Math.max(y,12),H-12);
    const yE=Y(position.entry),pnl=position.pnlAt(last),col=pnl>=0?UP:DOWN;
    const lines=(['sl','tp'] as const).map(w=>{const price=drag?.which===w?drag.price:position[w];return price===undefined?null:{w,price}}).filter(Boolean) as {w:'sl'|'tp',price:number}[];
    const tag=`Position · ${fmtQty(position.qty)} · ${pnl>=0?'+':'−'}${fmtEur(Math.abs(pnl))}`,tw=tag.length*6.2+16;
    return <g className="qx-pos-lines">
      <line x1={0} x2={W} y1={yE} y2={yE} stroke={C.entry} strokeWidth={1} strokeDasharray="2 3"/>
      <g transform={`translate(${Math.round(Math.max(8,W*.36))},${pin(yE)-11})`}>
        <rect width={tw} height={22} rx={11} fill="#1E1E21" stroke={col} strokeOpacity={.7}/>
        <text x={10} y={15} fill={col} fontSize={11} fontWeight={600}>{tag}</text>
        {!readOnly&&position.sl===undefined&&!(drag?.which==='sl')&&<g className="qx-handle" transform={`translate(${tw+6},0)`} onPointerDown={e=>startDrag('sl',e)}>
          <title>Faire glisser vers le bas pour poser un stop loss</title><rect width={30} height={22} rx={11} fill="rgba(255,122,122,0.16)" stroke={DOWN}/><text x={15} y={15} textAnchor="middle" fill={DOWN} fontSize={11} fontWeight={700}>SL</text></g>}
        {!readOnly&&position.tp===undefined&&!(drag?.which==='tp')&&<g className="qx-handle" transform={`translate(${tw+(position.sl===undefined&&!(drag?.which==='sl')?42:6)},0)`} onPointerDown={e=>startDrag('tp',e)}>
          <title>Faire glisser vers le haut pour poser un take profit</title><rect width={30} height={22} rx={11} fill="rgba(61,214,140,0.16)" stroke={UP}/><text x={15} y={15} textAnchor="middle" fill={UP} fontSize={11} fontWeight={700}>TP</text></g>}
      </g>
      {lines.map(({w,price})=>{const y=Y(price),c=w==='sl'?DOWN:UP,t=levelTag(w,price),tw2=t.length*6.2+16,dragging=drag?.which===w;
        return <g key={w}>
          <line x1={0} x2={W} y1={y} y2={y} stroke={c} strokeWidth={dragging?2:1.5} strokeDasharray="6 4"/>
          {!readOnly&&<line className="qx-handle-line" x1={0} x2={W} y1={y} y2={y} stroke="transparent" strokeWidth={12} onPointerDown={e=>startDrag(w,e)}/>}
          <g transform={`translate(${Math.max(8,W-tw2-46)},${pin(y)-11})`}>
            <rect className={readOnly?'':'qx-handle'} width={tw2} height={22} rx={11} fill="#1E1E21" stroke={c} onPointerDown={e=>startDrag(w,e)}/>
            <text x={10} y={15} fill={c} fontSize={11} fontWeight={600} style={{pointerEvents:'none'}}>{t}</text>
            {!readOnly&&!dragging&&<g className="qx-handle" transform={`translate(${tw2+6},0)`} onPointerDown={e=>{e.stopPropagation();onLevels?.({sl:w==='sl'?null:position.sl??null,tp:w==='tp'?null:position.tp??null})}}>
              <title>{w==='sl'?'Retirer le stop loss':'Retirer le take profit'}</title><rect width={22} height={22} rx={11} fill="#1E1E21" stroke={c}/><path d="M7 7 L15 15 M15 7 L7 15" stroke={c} strokeWidth={1.6}/></g>}
          </g>
        </g>})}
    </g>;
  };

  /* ───────── Légende ───────── */
  const i=hover??candles.length-1,x=candles[i],prev=candles[i-1]??x;
  const chg=x?x.c-prev.c:0,dir=x&&x.c>=x.o?'up':'down';
  const legend=calc.filter(({s})=>studyDef(s.type)?.placement!=='volume').map(({s,out})=>{
    const def=studyDef(s.type)!;
    const vals=out.lines.map(l=>l.values[i]).filter((v):v is number=>v!==null&&v!==undefined).slice(0,3);
    const fmtV=(v:number)=>def.placement==='pane'?fmtNum(v,out.decimals??2):fmtP(v);
    const extra=out.zones?`${out.zones.filter(z=>z.open).length} zone${out.zones.filter(z=>z.open).length>1?'s':''} active${out.zones.filter(z=>z.open).length>1?'s':''}`:out.levels?`${out.levels.length} niveau${out.levels.length>1?'x':''}`:out.marks&&!vals.length?`${out.marks.length} signal${out.marks.length>1?'s':''}`:'';
    return {id:s.id,label:studyName(s),color:s.color,text:vals.length?vals.map(fmtV).join(' · '):extra||'—'};
  });

  return <div className="qx-chart-host">
    <div className="qx-watermark" aria-hidden="true">{inst.label} · {tf}</div>
    <div ref={host} className="qx-chart-canvas" role="img" aria-label={`Graphique ${inst.name}, unité ${tf}`}/>
    {x&&<div className="qx-ohlc" aria-live="off">
      {(()=>{const q=quote??{price:candles[candles.length-1].c,change:0,changePct:0};const up=q.change>=0;
        return <div className="qx-chart-quote"><strong>{priceOf(ticker,q.price)}</strong>
          {quote&&<span className={up?'up':'down'}>{up?'+':'−'}{fmtP(Math.abs(q.change))} ({fmtPct(q.changePct)}) aujourd’hui</span>}
          <small className={live?'live':''}>{live?'Temps réel · Binance':'Cours simulé'}</small></div>})()}
      <div><b>{inst.name} · {tf} · {cur}</b>
        <span>O <span className={dir}>{fmtP(x.o)}</span></span><span>H <span className={dir}>{fmtP(x.h)}</span></span>
        <span>B <span className={dir}>{fmtP(x.l)}</span></span><span>C <span className={dir}>{fmtP(x.c)}</span></span>
        <span className={chg>=0?'up':'down'}>{chg>=0?'+':'−'}{fmtP(Math.abs(chg))} ({fmtPct(prev.c?chg/prev.c*100:0)})</span></div>
      <p>Vol <span style={{color:'#E4E4E7'}}>{fmtCompact(x.v)}</span> · {(intraday?F.fullTime:F.full).format(x.t)}</p>
      {legend.map(l=><p key={l.id} className="qx-leg"><i style={{background:l.color}}/>{l.label} <span style={{color:l.color}}>{l.text}</span>
        {!readOnly&&onStudyEdit&&<button className="qx-leg-btn" aria-label={`Réglages de ${l.label}`} onClick={()=>onStudyEdit(l.id)}><Settings2 size={12}/></button>}
        {!readOnly&&onStudyRemove&&<button className="qx-leg-btn" aria-label={`Retirer ${l.label}`} onClick={()=>onStudyRemove(l.id)}><Close size={12}/></button>}</p>)}
    </div>}
    {a&&W>0&&<svg ref={svgRef} className={`qx-draw ${tool!=='cross'?'active':''} ${tool==='erase'?'erase':''}`} width={W} height={H} style={{pointerEvents:tool==='cross'||readOnly?'none':'auto'}}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} aria-hidden="true">
      <defs><marker id="qx-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill={C.draw}/></marker></defs>
      {calc.map(({s,out})=>renderStudy(out,s.id))}
      {drawings.map(d=>renderDrawing(d))}
      {draft&&renderDrawing(draft,true)}
      {renderPosition()}
    </svg>}
    {typing&&<input className="qx-text-input" autoFocus style={{left:typing.x,top:typing.y-15}} placeholder="Texte, puis Entrée" maxLength={60}
      onKeyDown={e=>{if(e.key==='Enter'&&e.currentTarget.value.trim()){onDrawings([...drawings,{id:id(),kind:'text',a:typing.pt,text:e.currentTarget.value.trim()}]);setTyping(null);onToolDone()}else if(e.key==='Escape')setTyping(null)}}
      onBlur={()=>setTyping(null)}/>}
  </div>;
}
