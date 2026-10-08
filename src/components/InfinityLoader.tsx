/**
 * Symbole infini d’Alexandrie en SVG, reconstruit à partir du logo officiel (`infinity-ref.png`).
 * Le logo est une famille de boucles « ∞ » imbriquées : chaque boucle a sa propre amplitude
 * et son décalage vertical, ce qui dessine l’œil central et les croisements haut et bas.
 * Les coefficients ci-dessous ont été ajustés sur l’image de référence (demi-largeur = 1).
 */
const FIT=[
  // a (x, harmonique 1)      a3 (x, harmonique 3)
  .896,1.0136,.8822,         .0607,-.0199,.0477,
  // b (y, harmonique 2)      b4 (y, harmonique 4)
  -.0933,.1161,.2637,        .0063,-.0199,.003,
  // c (y, harmonique 1)      c3 (y, harmonique 3)
  .3257,.2985,.3431,         .0731,.0053,-.0341,
];
const LOOPS=8;
const R=50; // demi-largeur en unités du viewBox
const VIEWBOX='-53 -30 106 60';

const lerp3=(i:number,s:number)=>FIT[i]*(1-s)*(1-2*s)+4*FIT[i+1]*s*(1-s)+FIT[i+2]*s*(2*s-1);

function loopPath(k:number,sign:1|-1,samples=72){
  const s=k/(LOOPS-1);
  const [a,a3,b,b4,c,c3]=[0,3,6,9,12,15].map(i=>lerp3(i,s));
  const pts:[number,number][]=[];
  for(let i=0;i<samples;i++){
    const t=i/samples*Math.PI*2;
    pts.push([R*(a*Math.cos(t)+a3*Math.cos(3*t)),-R*(b*Math.sin(2*t)+b4*Math.sin(4*t)+sign*(c*Math.sin(t)+c3*Math.sin(3*t)))]);
  }
  // Courbe fermée lissée (Catmull-Rom → Bézier cubique).
  const p=(i:number)=>pts[(i+samples)%samples];
  const f=(n:number)=>n.toFixed(2);
  let d=`M${f(pts[0][0])} ${f(pts[0][1])}`;
  for(let i=0;i<samples;i++){
    const [p0,p1,p2,p3]=[p(i-1),p(i),p(i+1),p(i+2)];
    d+=`C${f(p1[0]+(p2[0]-p0[0])/6)} ${f(p1[1]+(p2[1]-p0[1])/6)} ${f(p2[0]-(p3[0]-p1[0])/6)} ${f(p2[1]-(p3[1]-p1[1])/6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d+'Z';
}

const cache=new Map<number,string[]>();
/** `count` boucles réparties dans la famille (16 pour le logo complet). */
function loops(count:number){
  if(!cache.has(count)){
    const perSign=Math.max(1,Math.round(count/2));
    const ks=Array.from({length:perSign},(_,i)=>perSign===1?LOOPS-1:Math.round(i*(LOOPS-1)/(perSign-1)));
    cache.set(count,ks.flatMap(k=>[loopPath(k,1),loopPath(k,-1)]));
  }
  return cache.get(count)!;
}

/** Logo infini statique. */
export function InfinityMark({width=64,count=16,stroke=1}:{width?:number,count?:number,/** Épaisseur en pixels. */stroke?:number}){
  return <svg className="infinity-mark" viewBox={VIEWBOX} width={width} height={width*60/106} aria-hidden="true">
    {loops(count).map((d,i)=><path key={i} d={d} strokeWidth={stroke*106/width}/>)}
  </svg>;
}

/**
 * Loader signature : le logo se dessine puis s’efface en boucle, pointe verte en tête,
 * dans un anneau fin qui tourne en continu.
 */
export function InfinityLoader({size=28,label='Alexandrie prépare sa réponse',className=''}:{size?:number,label?:string,className?:string}){
  const width=size*.74;
  const count=size<40?6:10;
  const sw=(size<40?.95:1.1)*106/width;
  return <span className={`infinity-loader ${className}`} role="status" aria-label={label} style={{width:size,height:size}}>
    <span className="il-ring" aria-hidden="true"/>
    <svg viewBox={VIEWBOX} width={width} height={width*60/106} aria-hidden="true">
      {loops(count).map((d,i)=>{
        const delay={animationDelay:`${-i*.06}s`};
        return <g key={i}>
          <path className="il-draw" d={d} pathLength={100} strokeWidth={sw} style={delay}/>
          <path className="il-tip" d={d} pathLength={100} strokeWidth={sw*1.7} style={delay}/>
        </g>;
      })}
    </svg>
  </span>;
}
