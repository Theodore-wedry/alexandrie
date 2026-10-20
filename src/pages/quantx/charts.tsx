import {useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode} from 'react';
import {rsi, sma} from '../../lib/quantx/indicators';
import {fmtCompact, fmtDay, fmtDayTime, fmtNum, fmtTime} from '../../lib/quantx/format';
import type {Candle} from '../../lib/quantx/types';

/**
 * Graphiques SVG de QuantX, sans dépendance (comme ceux de l’espace Analyse) :
 * cours en ligne ou en bougies avec moyennes mobiles, volume et RSI ; courbes comparées ; anneau de répartition.
 * Couleurs portées par les variables CSS de quantx.css (clair et sombre). Réticule à la souris, au doigt et au clavier (flèches).
 */
function useWidth<T extends HTMLElement>(){
  const ref=useRef<T>(null);
  const [width,setWidth]=useState(0);
  useLayoutEffect(()=>{
    const el=ref.current;if(!el)return;
    const ro=new ResizeObserver(([e])=>setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);setWidth(Math.floor(el.getBoundingClientRect().width));
    return()=>ro.disconnect();
  },[]);
  return [ref,width] as const;
}
const linePath=(pts:[number,number][])=>pts.map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
/** Graduations lisibles entre min et max. */
function ticks(min:number,max:number,n=4){
  const step0=(max-min)/n||1,pow=10**Math.floor(Math.log10(step0)),s=[1,2,2.5,5,10].map(k=>k*pow).find(k=>k>=step0)!;
  const out:number[]=[];for(let v=Math.ceil(min/s)*s;v<=max+1e-9;v+=s)out.push(v);return out;
}
/** Index sous le pointeur ou déplacé au clavier. */
function useCursor(n:number,x0:number,step:number){
  const [i,setI]=useState<number|null>(null);
  return {i,
    move:(e:PointerEvent<SVGElement>)=>{const r=(e.currentTarget as SVGElement).getBoundingClientRect();const k=Math.round((e.clientX-r.left-x0)/step-.5);setI(Math.max(0,Math.min(n-1,k)))},
    leave:()=>setI(null),
    key:(e:KeyboardEvent)=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setI(c=>Math.max(0,Math.min(n-1,(c??n-1)+(e.key==='ArrowLeft'?-1:1))))}else if(e.key==='Escape')setI(null)},
  };
}

export function Sparkline({values,tone,width=96,height=28}:{values:number[],tone:'up'|'down'|'flat',width?:number,height?:number}){
  if(values.length<2)return <svg width={width} height={height} aria-hidden="true"/>;
  const min=Math.min(...values),max=Math.max(...values),span=max-min||1;
  const pts=values.map((v,i)=>[i/(values.length-1)*width,2+(1-(v-min)/span)*(height-4)] as [number,number]);
  return <svg className={`qx-spark ${tone}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true"><path d={linePath(pts)}/></svg>;
}

type PriceProps={candles:Candle[],lookback:number,intraday:boolean,mode:'ligne'|'bougies',showMA:boolean,reference?:number,format:(n:number)=>string,label:string};
const PAD={l:8,r:64,t:12,b:24};
export function PriceChart({candles,lookback,intraday,mode,showMA,reference,format,label}:PriceProps){
  const [ref,width]=useWidth<HTMLDivElement>();
  const gid=useId();
  const data=useMemo(()=>{
    const close=candles.map(c=>c.c),ma50=sma(close,50),ma200=sma(close,200),r=rsi(close);
    return {list:candles.slice(lookback),ma50:ma50.slice(lookback),ma200:ma200.slice(lookback),rsi:r.slice(lookback)};
  },[candles,lookback]);
  const n=data.list.length;
  const hasVol=data.list.some(c=>c.v>0);
  const priceH=250,volH=hasVol?54:0,rsiH=78,gap=14;
  const H=PAD.t+priceH+(hasVol?gap+volH:0)+gap+rsiH+PAD.b;
  const plotW=Math.max(10,width-PAD.l-PAD.r),step=plotW/Math.max(n,1);
  const cur=useCursor(n,PAD.l,step);
  if(!n)return <div ref={ref} className="qx-chart-empty">Aucune cotation sur cette période.</div>;
  const x=(i:number)=>PAD.l+(i+.5)*step;
  const vals=[...data.list.flatMap(c=>mode==='bougies'?[c.h,c.l]:[c.c]),...(showMA?[...data.ma50,...data.ma200].filter((v):v is number=>v!==null):[]),...(reference?[reference]:[])];
  let min=Math.min(...vals),max=Math.max(...vals);const padY=(max-min)*.08||max*.01;min-=padY;max+=padY;
  const y=(v:number)=>PAD.t+(1-(v-min)/(max-min))*priceH;
  const volTop=PAD.t+priceH+gap,vmax=Math.max(...data.list.map(c=>c.v))||1;
  const rsiTop=volTop+(hasVol?volH+gap:0),ry=(v:number)=>rsiTop+(1-v/100)*rsiH;
  const first=data.list[0],last=data.list[n-1],t=last.c>=(reference??first.o)?'up':'down';
  const close:[number,number][]=data.list.map((c,i)=>[x(i),y(c.c)]);
  const ma=(arr:(number|null)[])=>linePath(arr.flatMap((v,i)=>v===null?[]:[[x(i),y(v)] as [number,number]]));
  const multiDay=intraday&&new Date(last.t).toDateString()!==new Date(first.t).toDateString();
  const xFmt=(ts:number)=>intraday?(multiDay?fmtDayTime(ts):fmtTime(ts)):fmtDay(ts);
  const xTicks=Array.from({length:Math.min(5,n)},(_,k)=>Math.round(k*(n-1)/Math.max(1,Math.min(5,n)-1)));
  const sel=cur.i===null?null:data.list[cur.i];
  const rsiPath=linePath(data.rsi.flatMap((v,i)=>v===null?[]:[[x(i),ry(v)] as [number,number]]));
  const lastRsi=[...data.rsi].reverse().find(v=>v!==null);
  return <div ref={ref} className="qx-chart">
    <svg width={width} height={H} role="img" aria-label={`${label} : de ${format(first.o)} à ${format(last.c)}. Utilise les flèches pour parcourir les cotations.`} tabIndex={0}
      onPointerMove={cur.move} onPointerLeave={cur.leave} onKeyDown={cur.key} onBlur={cur.leave}>
      <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className={`qx-stop ${t}`} stopOpacity=".22"/><stop offset="1" className={`qx-stop ${t}`} stopOpacity="0"/></linearGradient></defs>
      {/* Graduation masquée quand l’étiquette du dernier cours la recouvrirait. */}
      {ticks(min,max).map(v=><g key={v} className="qx-gridline"><line x1={PAD.l} x2={PAD.l+plotW} y1={y(v)} y2={y(v)}/>{Math.abs(y(v)-y(last.c))>14&&<text x={PAD.l+plotW+8} y={y(v)+4}>{format(v)}</text>}</g>)}
      {reference!==undefined&&<g className="qx-ref"><line x1={PAD.l} x2={PAD.l+plotW} y1={y(reference)} y2={y(reference)}/><text x={PAD.l+4} y={y(reference)-5}>Clôture veille</text></g>}
      {mode==='ligne'?<>
        <path className="qx-area" d={`${linePath(close)}L${x(n-1)},${PAD.t+priceH}L${x(0)},${PAD.t+priceH}Z`} fill={`url(#${CSS.escape(gid)})`}/>
        <path className={`qx-line ${t}`} d={linePath(close)}/>
      </>:data.list.map((c,i)=>{const up=c.c>=c.o,bw=Math.max(1,step*.62);return <g key={c.t} className={`qx-candle ${up?'up':'down'}`}>
        <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)}/>
        <rect x={x(i)-bw/2} width={bw} y={y(Math.max(c.o,c.c))} height={Math.max(1,Math.abs(y(c.o)-y(c.c)))}/>
      </g>})}
      {showMA&&<><path className="qx-ma ma50" d={ma(data.ma50)}/><path className="qx-ma ma200" d={ma(data.ma200)}/></>}
      <g className="qx-last"><line x1={PAD.l} x2={PAD.l+plotW} y1={y(last.c)} y2={y(last.c)}/><rect x={PAD.l+plotW+2} y={y(last.c)-9} width={PAD.r-4} height={18} rx={4} className={t}/><text x={PAD.l+plotW+8} y={y(last.c)+4}>{format(last.c)}</text></g>
      {hasVol&&<g className="qx-vol">
        <text className="qx-axis-title" x={PAD.l} y={volTop-3}>Volume</text>
        {data.list.map((c,i)=><rect key={c.t} className={c.c>=c.o?'up':'down'} x={x(i)-Math.max(1,step*.62)/2} width={Math.max(1,step*.62)} y={volTop+volH-c.v/vmax*volH} height={c.v/vmax*volH}/>)}
      </g>}
      <g className="qx-rsi">
        <text className="qx-axis-title" x={PAD.l} y={rsiTop-3}>RSI (14){lastRsi!=null?` · ${fmtNum(lastRsi,1)}`:''}</text>
        <rect x={PAD.l} width={plotW} y={ry(70)} height={ry(30)-ry(70)} className="qx-rsi-band"/>
        {[30,70].map(v=><g key={v} className="qx-gridline"><line x1={PAD.l} x2={PAD.l+plotW} y1={ry(v)} y2={ry(v)} strokeDasharray="3 4"/><text x={PAD.l+plotW+8} y={ry(v)+4}>{v}</text></g>)}
        <path className="qx-rsi-line" d={rsiPath}/>
      </g>
      {xTicks.map(i=><text key={i} className="qx-xlabel" x={x(i)} y={H-6} textAnchor={i===0?'start':i===n-1?'end':'middle'}>{xFmt(data.list[i].t)}</text>)}
      {sel&&<g className="qx-cross"><line x1={x(cur.i!)} x2={x(cur.i!)} y1={PAD.t} y2={H-PAD.b}/><circle cx={x(cur.i!)} cy={y(sel.c)} r={3.5}/></g>}
      <rect className="qx-hit" x={0} y={0} width={width} height={H}/>
    </svg>
    {sel&&<div className="qx-tip" style={{left:Math.min(Math.max(x(cur.i!),110),width-110)}} role="status">
      <strong>{intraday?fmtDayTime(sel.t):fmtDay(sel.t)}</strong>
      <span>Ouv. <b>{format(sel.o)}</b></span><span>Haut <b>{format(sel.h)}</b></span><span>Bas <b>{format(sel.l)}</b></span><span>Clôt. <b>{format(sel.c)}</b></span>
      {hasVol&&<span>Vol. <b>{fmtCompact(sel.v)}</b></span>}
      {showMA&&data.ma50[cur.i!]!=null&&<span className="ma50">MM50 <b>{format(data.ma50[cur.i!]!)}</b></span>}
      {showMA&&data.ma200[cur.i!]!=null&&<span className="ma200">MM200 <b>{format(data.ma200[cur.i!]!)}</b></span>}
      {data.rsi[cur.i!]!=null&&<span>RSI <b>{fmtNum(data.rsi[cur.i!]!,1)}</b></span>}
    </div>}
  </div>;
}

/** Deux courbes sur la même échelle : la valeur (aire) et une référence (pointillés). */
export function CompareChart({points,labels,format,height=230,intraday}:{points:{t:number,value:number,benchmark:number}[],labels:[string,string],format:(n:number)=>string,height?:number,intraday:boolean}){
  const [ref,width]=useWidth<HTMLDivElement>();
  const gid=useId();
  const n=points.length,plotW=Math.max(10,width-PAD.l-PAD.r),step=plotW/Math.max(n,1);
  const cur=useCursor(n,PAD.l,step);
  if(n<2)return <div ref={ref} className="qx-chart-empty">Pas encore assez d’historique pour tracer la courbe.</div>;
  const all=points.flatMap(p=>[p.value,p.benchmark]);
  let min=Math.min(...all),max=Math.max(...all);const pad=(max-min)*.1||max*.005;min-=pad;max+=pad;
  const x=(i:number)=>PAD.l+(i+.5)*step,y=(v:number)=>PAD.t+(1-(v-min)/(max-min))*(height-PAD.t-PAD.b);
  const main=points.map((p,i)=>[x(i),y(p.value)] as [number,number]),bench=points.map((p,i)=>[x(i),y(p.benchmark)] as [number,number]);
  const t=points[n-1].value>=points[0].value?'up':'down';
  const sel=cur.i===null?null:points[cur.i];
  const xFmt=(ts:number)=>intraday?fmtTime(ts):fmtDay(ts);
  const xTicks=[0,Math.round((n-1)/2),n-1];
  return <div ref={ref} className="qx-chart">
    <div className="qx-legend"><span className={`main ${t}`}><i/>{labels[0]}</span><span className="bench"><i/>{labels[1]}</span></div>
    <svg width={width} height={height} role="img" tabIndex={0} aria-label={`${labels[0]} : ${format(points[0].value)} puis ${format(points[n-1].value)} ; ${labels[1]} : ${format(points[n-1].benchmark)}.`}
      onPointerMove={cur.move} onPointerLeave={cur.leave} onKeyDown={cur.key} onBlur={cur.leave}>
      <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className={`qx-stop ${t}`} stopOpacity=".2"/><stop offset="1" className={`qx-stop ${t}`} stopOpacity="0"/></linearGradient></defs>
      {ticks(min,max).map(v=><g key={v} className="qx-gridline"><line x1={PAD.l} x2={PAD.l+plotW} y1={y(v)} y2={y(v)}/><text x={PAD.l+plotW+8} y={y(v)+4}>{format(v)}</text></g>)}
      <path className="qx-bench" d={linePath(bench)}/>
      <path d={`${linePath(main)}L${x(n-1)},${height-PAD.b}L${x(0)},${height-PAD.b}Z`} fill={`url(#${CSS.escape(gid)})`}/>
      <path className={`qx-line ${t}`} d={linePath(main)}/>
      {xTicks.map(i=><text key={i} className="qx-xlabel" x={x(i)} y={height-6} textAnchor={i===0?'start':i===n-1?'end':'middle'}>{xFmt(points[i].t)}</text>)}
      {sel&&<g className="qx-cross"><line x1={x(cur.i!)} x2={x(cur.i!)} y1={PAD.t} y2={height-PAD.b}/><circle cx={x(cur.i!)} cy={y(sel.value)} r={3.5}/></g>}
      <rect className="qx-hit" x={0} y={0} width={width} height={height}/>
    </svg>
    {sel&&<div className="qx-tip" style={{left:Math.min(Math.max(x(cur.i!),100),width-100)}} role="status">
      <strong>{intraday?fmtDayTime(sel.t):fmtDay(sel.t)}</strong>
      <span>{labels[0]} <b>{format(sel.value)}</b></span><span className="bench">{labels[1]} <b>{format(sel.benchmark)}</b></span>
    </div>}
  </div>;
}

export type Slice={key:string,label:string,value:number,color:string};
/** Anneau de répartition ; survol ou focus d’une part de la légende pour la mettre en avant. */
export function Donut({slices,center,legend}:{slices:Slice[],center:ReactNode,legend:(s:Slice,pct:number)=>ReactNode}){
  const [hover,setHover]=useState<string|null>(null);
  const total=slices.reduce((n,s)=>n+s.value,0)||1,R=62,C=2*Math.PI*R;
  let acc=0;
  return <div className="qx-donut">
    <div className="qx-donut-ring">
      <svg viewBox="0 0 160 160" role="img" aria-label={`Répartition : ${slices.map(s=>`${s.label} ${fmtNum(s.value/total*100,1)} %`).join(', ')}`}>
        <circle cx="80" cy="80" r={R} className="qx-donut-track"/>
        {slices.map(s=>{const len=s.value/total*C,el=<circle key={s.key} cx="80" cy="80" r={R} stroke={s.color} strokeDasharray={`${Math.max(0,len-1.5)} ${C}`} strokeDashoffset={-acc}
          className={hover&&hover!==s.key?'dim':''} transform="rotate(-90 80 80)"/>;acc+=len;return el})}
      </svg>
      <div className="qx-donut-center">{center}</div>
    </div>
    <ul className="qx-donut-legend">{slices.map(s=><li key={s.key} tabIndex={0} onMouseEnter={()=>setHover(s.key)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(s.key)} onBlur={()=>setHover(null)}>
      <i style={{background:s.color}}/>{legend(s,s.value/total*100)}
    </li>)}</ul>
  </div>;
}
