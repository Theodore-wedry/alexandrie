import {useEffect, useRef} from 'react';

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

/** Boucles du logo en 3D : la profondeur donne au ruban son relief pendant la rotation. */
function loops3d(samples=96){
  const out:Float32Array[]=[];
  for(let k=0;k<LOOPS;k++){
    const s=k/(LOOPS-1);
    const [a,a3,b,b4,c,c3]=[0,3,6,9,12,15].map(i=>lerp3(i,s));
    for(const sign of [1,-1]){
      const pts=new Float32Array(samples*3);
      for(let i=0;i<samples;i++){
        const t=i/samples*Math.PI*2;
        pts[i*3]=a*Math.cos(t)+a3*Math.cos(3*t);
        pts[i*3+1]=-(b*Math.sin(2*t)+b4*Math.sin(4*t)+sign*(c*Math.sin(t)+c3*Math.sin(3*t)));
        // Profondeur : chaque boucle occupe sa propre couche du ruban.
        pts[i*3+2]=.3*sign*Math.cos(t)+.85*(s-.5);
      }
      out.push(pts);
    }
  }
  return out;
}
let LOOPS_3D:Float32Array[]|null=null;

const ease=(x:number)=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const TURN=1.2,REST=.55; // un tour, puis une pause de face (comme la vidéo de référence)

/** Dessine le logo tourné de `rz` (plan) et basculé de `rx` (profondeur). */
function drawLogo(ctx:CanvasRenderingContext2D,size:number,rz:number,rx:number,color:string,dpr:number){
  LOOPS_3D??=loops3d();
  const small=size<44;
  const cosZ=Math.cos(rz),sinZ=Math.sin(rz),cosX=Math.cos(rx),sinX=Math.sin(rx);
  const R=size*.46,c=size/2,f=7;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,size,size);
  ctx.strokeStyle=color;
  ctx.lineWidth=small?.8:size<80?.55:Math.max(.9,size/150);
  ctx.lineJoin='round';
  ctx.globalAlpha=small?.95:size<80?.9:.85;
  LOOPS_3D.forEach((pts,i)=>{
    // En petit, une boucle sur deux suffit à garder un dessin net.
    if(small&&(i>>1)%2===1)return;
    ctx.beginPath();
    for(let j=0;j<pts.length;j+=3){
      const x=pts[j],y0=pts[j+1],z0=pts[j+2];
      const y=y0*cosX-z0*sinX,z=y0*sinX+z0*cosX;
      const k=f/(f-z);
      const X=c+(x*cosZ-y*sinZ)*R*k,Y=c+(x*sinZ+y*cosZ)*R*k;
      if(j===0)ctx.moveTo(X,Y);else ctx.lineTo(X,Y);
    }
    ctx.closePath();
    ctx.stroke();
  });
}

/** Un tour complet qui bascule en profondeur, retour de face, courte pause, et ainsi de suite. */
export function drawInfinity(ctx:CanvasRenderingContext2D,size:number,time:number,color:string,dpr:number,rest=REST){
  const t=time%(TURN+rest);
  const e=ease(Math.min(1,t/TURN));
  drawLogo(ctx,size,-Math.PI*2*e,.5*Math.sin(Math.PI*e),color,dpr);
}

/**
 * Loader signature : le logo officiel fait un tour complet en 3D, revient de face, puis recommence.
 * `spinKey` (mode ponctuel) : un seul tour à chaque changement de valeur, puis le logo se pose de face.
 */
export function InfinityLoader({size=44,label='Alexandrie prépare sa réponse',className='',at,spinKey,rest}:{size?:number,label?:string,className?:string,/** Pause de face entre deux tours, en secondes. */rest?:number,/** Image figée à cet instant (aperçus). */at?:number,spinKey?:number}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current;
    const ctx=canvas?.getContext('2d');
    if(!canvas||!ctx)return;
    const dpr=Math.min(3,window.devicePixelRatio||1);
    canvas.width=canvas.height=Math.round(size*dpr);
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let color=getComputedStyle(canvas).color,frame=0,raf=0;
    if(at!==undefined||reduce){const t=setTimeout(()=>drawInfinity(ctx,size,at??0,getComputedStyle(canvas).color,dpr));return()=>clearTimeout(t)}
    const start=performance.now();
    const once=spinKey!==undefined;
    if(once)drawLogo(ctx,size,0,0,color,dpr);
    const loop=(now:number)=>{
      if(frame++%30===0)color=getComputedStyle(canvas).color;
      const t=(now-start)/1000;
      if(once){
        const p=Math.min(1,t/TURN),e=ease(p);
        drawLogo(ctx,size,-Math.PI*2*e,.5*Math.sin(Math.PI*e),color,dpr);
        if(p<1)raf=requestAnimationFrame(loop);
        return;
      }
      drawInfinity(ctx,size,t,color,dpr,rest);
      raf=requestAnimationFrame(loop);
    };
    raf=requestAnimationFrame(loop);
    return()=>cancelAnimationFrame(raf);
  },[size,at,spinKey,rest]);
  return <span className={`infinity-loader ${className}`} role={spinKey!==undefined?'img':'status'} aria-label={label} style={{width:size,height:size}}>
    <canvas ref={ref} style={{width:size,height:size}} aria-hidden="true"/>
  </span>;
}
