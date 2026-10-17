import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';

/**
 * Graphiques SVG légers, sans dépendance : courbes / aires, colonnes empilées, barres horizontales.
 * Survol : réticule + infobulle sur les courbes, infobulle par colonne. Couleurs portées par des variables CSS
 * (--viz-1…) définies en clair et en sombre dans analyse.css.
 */
export type Series={key:string,label:string,color:string};
export type Point={label:string,/** Libellé long, pour l’infobulle. */title?:string,values:Record<string,number>};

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

/** Graduations « rondes » : 0, 5, 10… */
function niceMax(max:number){
  if(max<=0)return 1;
  const pow=10**Math.floor(Math.log10(max));
  const n=max/pow;
  return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*pow;
}

const PAD={top:12,right:12,bottom:26,left:44};

function Legend({series}:{series:Series[]}){
  if(series.length<2)return null;
  return <div className="viz-legend">{series.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.label}</span>)}</div>;
}

function Tooltip({x,width,title,rows}:{x:number,width:number,title:string,rows:ReactNode}){
  const left=Math.min(Math.max(x,90),width-90);
  return <div className="viz-tooltip" style={{left}} role="status"><strong>{title}</strong>{rows}</div>;
}

/** Évolution dans le temps : une ou plusieurs courbes, avec aire légère quand il n’y a qu’une série. */
export function LineChart({points,series,format,height=220,empty}:{points:Point[],series:Series[],format:(n:number)=>string,height?:number,empty?:string}){
  const [ref,width]=useWidth<HTMLDivElement>();
  const [hover,setHover]=useState<number|null>(null);
  const max=niceMax(Math.max(0,...points.flatMap(p=>series.map(s=>p.values[s.key]??0))));
  const w=Math.max(0,width-PAD.left-PAD.right),h=height-PAD.top-PAD.bottom;
  const x=(i:number)=>PAD.left+(points.length<2?w/2:i*w/(points.length-1));
  const y=(v:number)=>PAD.top+h-(v/max)*h;
  const ticks=[0,max/2,max];
  const every=Math.max(1,Math.ceil(points.length/Math.max(2,Math.floor(w/70))));
  const allZero=points.every(p=>series.every(s=>!p.values[s.key]));
  const onMove=(e:React.PointerEvent<SVGRectElement>)=>{
    const r=e.currentTarget.getBoundingClientRect();
    const rel=(e.clientX-r.left)/r.width;
    setHover(Math.max(0,Math.min(points.length-1,Math.round(rel*(points.length-1)))));
  };
  return <div className="viz" ref={ref}>
    <Legend series={series}/>
    {width>0&&<svg width={width} height={height} role="img" aria-label={`Graphique : ${series.map(s=>s.label).join(', ')}`}>
      {ticks.map(t=><g key={t}><line className="viz-grid" x1={PAD.left} x2={PAD.left+w} y1={y(t)} y2={y(t)}/><text className="viz-axis" x={PAD.left-8} y={y(t)} dy="0.32em" textAnchor="end">{format(t)}</text></g>)}
      {points.map((p,i)=>i%every===0&&<text key={p.label+i} className="viz-axis" x={x(i)} y={height-8} textAnchor="middle">{p.label}</text>)}
      {series.map(s=>{
        const d=points.map((p,i)=>`${i?'L':'M'}${x(i)},${y(p.values[s.key]??0)}`).join('');
        return <g key={s.key}>
          {series.length===1&&points.length>1&&<path d={`${d}L${x(points.length-1)},${y(0)}L${x(0)},${y(0)}Z`} fill={s.color} opacity={0.1}/>}
          <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="viz-line"/>
          {points.length===1&&<circle cx={x(0)} cy={y(points[0].values[s.key]??0)} r={4} fill={s.color}/>}
        </g>;
      })}
      {hover!==null&&<g>
        <line className="viz-cross" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top+h}/>
        {series.map(s=><circle key={s.key} cx={x(hover)} cy={y(points[hover].values[s.key]??0)} r={4.5} fill={s.color} stroke="var(--viz-surface)" strokeWidth={2}/>)}
      </g>}
      <rect x={PAD.left} y={PAD.top} width={w} height={h} fill="transparent" onPointerMove={onMove} onPointerLeave={()=>setHover(null)}/>
    </svg>}
    {allZero&&empty&&<div className="viz-empty">{empty}</div>}
    {hover!==null&&points[hover]&&<Tooltip x={x(hover)} width={width} title={points[hover].title??points[hover].label}
      rows={series.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.label}<b>{format(points[hover].values[s.key]??0)}</b></span>)}/>}
  </div>;
}

/** Colonnes, empilées quand il y a plusieurs séries (ex. requêtes par modèle et par jour). */
export function ColumnChart({points,series,format,height=220,empty}:{points:Point[],series:Series[],format:(n:number)=>string,height?:number,empty?:string}){
  const [ref,width]=useWidth<HTMLDivElement>();
  const [hover,setHover]=useState<number|null>(null);
  const totals=points.map(p=>series.reduce((n,s)=>n+(p.values[s.key]??0),0));
  const max=niceMax(Math.max(0,...totals));
  const w=Math.max(0,width-PAD.left-PAD.right),h=height-PAD.top-PAD.bottom;
  const band=points.length?w/points.length:w;
  const bar=Math.max(2,Math.min(24,band*0.62));
  const y=(v:number)=>PAD.top+h-(v/max)*h;
  const every=Math.max(1,Math.ceil(points.length/Math.max(2,Math.floor(w/56))));
  const allZero=totals.every(t=>!t);
  return <div className="viz" ref={ref}>
    <Legend series={series}/>
    {width>0&&<svg width={width} height={height} role="img" aria-label={`Colonnes : ${series.map(s=>s.label).join(', ')}`}>
      {[0,max/2,max].map(t=><g key={t}><line className="viz-grid" x1={PAD.left} x2={PAD.left+w} y1={y(t)} y2={y(t)}/><text className="viz-axis" x={PAD.left-8} y={y(t)} dy="0.32em" textAnchor="end">{format(t)}</text></g>)}
      {points.map((p,i)=>{
        const cx=PAD.left+band*i+band/2;
        let base=0;
        const segs=series.map(s=>{const v=p.values[s.key]??0;const seg={s,from:base,to:base+v};base+=v;return seg}).filter(g=>g.to>g.from);
        return <g key={p.label+i} className={hover===i?'is-hover':''}>
          {segs.map((g,j)=>{
            const top=y(g.to),bottom=y(g.from)-(j>0?2:0);
            const hh=Math.max(1,bottom-top);
            const last=j===segs.length-1;
            const r=last?Math.min(4,hh,bar/2):0;
            return <path key={g.s.key} fill={g.s.color} d={`M${cx-bar/2},${bottom}V${top+r}${r?`Q${cx-bar/2},${top} ${cx-bar/2+r},${top}`:''}H${cx+bar/2-r}${r?`Q${cx+bar/2},${top} ${cx+bar/2},${top+r}`:''}V${bottom}Z`}/>;
          })}
          {i%every===0&&<text className="viz-axis" x={cx} y={height-8} textAnchor="middle">{p.label}</text>}
          <rect x={PAD.left+band*i} y={PAD.top} width={band} height={h} fill="transparent" onPointerEnter={()=>setHover(i)} onPointerLeave={()=>setHover(null)}/>
        </g>;
      })}
    </svg>}
    {allZero&&empty&&<div className="viz-empty">{empty}</div>}
    {hover!==null&&points[hover]&&<Tooltip x={PAD.left+band*hover+band/2} width={width} title={points[hover].title??points[hover].label}
      rows={<>{series.map(s=><span key={s.key}>{series.length>1&&<i style={{background:s.color}}/>}{s.label}<b>{format(points[hover].values[s.key]??0)}</b></span>)}
        {series.length>1&&<span className="viz-total">Total<b>{format(totals[hover])}</b></span>}</>}/>}
  </div>;
}

/** Comparaison de quelques catégories : barres horizontales, valeur au bout. */
export function BarList({items,format,max:forcedMax}:{items:{key:string,label:ReactNode,value:number,color?:string,hint?:string}[],format:(n:number)=>string,max?:number}){
  const max=forcedMax??Math.max(0,...items.map(i=>i.value));
  return <ul className="viz-bars">{items.map(i=><li key={i.key} title={i.hint}>
    <div className="viz-bars-label"><span>{i.label}</span><b>{format(i.value)}</b></div>
    <div className="viz-bars-track"><span style={{width:max?`${Math.max(i.value?1.5:0,i.value/max*100)}%`:'0%',background:i.color??'var(--viz-single)'}}/></div>
  </li>)}</ul>;
}

/** Jauge du budget : la couleur suit la sévérité, la piste reste neutre. */
export function Meter({value,marks=[50,80,95]}:{value:number,marks?:number[]}){
  const pct=Math.max(0,Math.min(100,value*100));
  const tone=pct>=95?'critical':pct>=80?'serious':pct>=50?'warning':'good';
  return <div className={`viz-meter is-${tone}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Budget consommé">
    <span style={{width:`${pct}%`}}/>
    {marks.map(m=><i key={m} style={{left:`${m}%`}} title={`Alerte à ${m} %`}/>)}
  </div>;
}

const DAYS_FR=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const DAYS_FR_LONG=['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];

/** Carte de chaleur jour × heure : une seule teinte, du plus clair (peu) au plus foncé (beaucoup). */
export function Heatmap({grid,format}:{grid:number[][],format:(n:number)=>string}){
  const [hover,setHover]=useState<[number,number]|null>(null);
  const max=Math.max(0,...grid.flat());
  const level=(n:number)=>!n||!max?0:Math.max(1,Math.ceil(n/max*5));
  return <div className="viz-heat">
    <div className="viz-heat-grid" role="table" aria-label="Requêtes par jour de la semaine et par heure (heure de Paris)">
      <div role="row" className="viz-heat-hours"><span/>{Array.from({length:24},(_,h)=><span key={h} role="columnheader">{h%3===0?`${h}h`:''}</span>)}</div>
      {grid.map((row,d)=><div role="row" key={d}>
        <span role="rowheader">{DAYS_FR[d]}</span>
        {row.map((n,h)=><span key={h} role="cell" className={`viz-heat-cell l${level(n)}`} aria-label={`${DAYS_FR_LONG[d]} ${h} h : ${format(n)}`}
          onPointerEnter={()=>setHover([d,h])} onPointerLeave={()=>setHover(null)}/>)}
      </div>)}
    </div>
    <div className="viz-heat-foot">
      <span>{hover?<><b>{DAYS_FR_LONG[hover[0]]} {hover[1]} h – {hover[1]+1} h</b> · {format(grid[hover[0]][hover[1]])}</>:'Survole une case pour le détail.'}</span>
      <span className="viz-heat-scale">Moins{[0,1,2,3,4,5].map(l=><i key={l} className={`viz-heat-cell l${l}`}/>)}Plus</span>
    </div>
  </div>;
}

/** Parcours : chaque étape avec son volume et le taux de passage depuis l’étape précédente de même unité. */
export function Funnel({steps,format}:{steps:{step:string,label:string,count:number,unit:string}[],format:(n:number)=>string}){
  return <ol className="viz-funnel">{steps.map((s,i)=>{
    const prev=steps[i-1];
    const sameUnit=prev&&prev.unit===s.unit;
    const base=steps.filter(x=>x.unit===s.unit)[0];
    const width=base?.count?Math.max(s.count?2:0,s.count/base.count*100):0;
    return <li key={s.step} className={prev&&!sameUnit?'is-break':''}>
      {prev&&!sameUnit&&<p className="viz-funnel-break">Les étapes suivantes sont comptées en comptes créés sur la période, et non plus en visites.</p>}
      <div className="viz-funnel-row">
        <span className="viz-funnel-index">{i+1}</span>
        <div className="viz-funnel-main">
          <div className="viz-bars-label"><span>{s.label}</span><b>{format(s.count)} <small>{s.unit}</small></b></div>
          <div className="viz-bars-track"><span style={{width:`${width}%`,background:'var(--viz-single)'}}/></div>
        </div>
        <span className="viz-funnel-rate">{sameUnit?(prev.count?`${Math.round(s.count/prev.count*100)} %`:'—'):''}</span>
      </div>
    </li>;
  })}</ol>;
}
