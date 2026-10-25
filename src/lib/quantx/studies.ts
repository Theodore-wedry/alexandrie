import {local} from './mock/sim.ts';
import type {Candle} from './types.ts';

/**
 * Bibliothèque d’indicateurs du graphique, en fonctions pures (navigateur pour dessiner, serveur pour valider et lire).
 * Un indicateur affiché est une simple définition JSON `{type, params, color}` : Herzig en produit une, le serveur la valide
 * avec `cleanStudy`, puis ce moteur la calcule. Aucun code venu de l’IA ou du navigateur n’est jamais exécuté.
 */
export type Placement='price'|'pane'|'volume';
export type Category='Tendance'|'Oscillateurs'|'Volatilité'|'Volume'|'Structure';
export type Param={key:string,label:string,def:number,min:number,max:number,step?:number};
export type Line={label:string,values:(number|null)[],color:string,width?:1|2,style?:'solid'|'dashed'|'dots'};
/** Zone de prix entre deux bougies (indices) ; `open` : encore valide à la dernière bougie. */
export type Zone={from:number,to:number,top:number,bottom:number,side:'up'|'down',label:string,open:boolean};
export type Mark={i:number,side:'up'|'down',text:string};
export type Segment={from:number,to:number,price:number,label:string,color:string};
export type Out={lines:Line[],hist?:{values:(number|null)[],colors:string[]},zones?:Zone[],marks?:Mark[],segments?:Segment[],
  levels?:{price:number,label:string,color:string}[],cloud?:{a:(number|null)[],b:(number|null)[]},guides?:number[],decimals?:number};
type P=Record<string,number>;
export type StudyDef={type:string,label:string,short:string,cat:Category,placement:Placement,desc:string,params:Param[],calc:(c:Candle[],p:P,color:string)=>Out};
/** Indicateur affiché sur un graphique ; `ref` : indicateur de la liste « Mes indicateurs » d’où il vient. */
export type StudyInstance={id:string,type:string,params:P,color:string,name?:string,ref?:string};

export const UP='#3DD68C',DOWN='#FF7A7A';
export const STUDY_COLORS=['#F7B955','#5EC2F2','#F472B6','#B39DDB','#F4F4F5','#7C8CF8','#FF9F43','#3DD68C'] as const;

/* ───────── Calculs de base ───────── */

type V=(number|null)[];
const nul=(n:number):V=>Array.from({length:n},()=>null);
export function sma(v:V,n:number):V{
  const out=nul(v.length);let sum=0,count=0;
  for(let i=0;i<v.length;i++){
    const x=v[i];if(x===null){sum=0;count=0;continue}
    sum+=x;count++;
    if(count>n){sum-=v[i-n]!;count=n}
    if(count===n)out[i]=sum/n;
  }
  return out;
}
/** Moyenne exponentielle ; démarre à la première série complète de `n` valeurs. */
export function ema(v:V,n:number,alpha=2/(n+1)):V{
  const out=nul(v.length);let e:number|null=null,sum=0,count=0;
  for(let i=0;i<v.length;i++){
    const x=v[i];if(x===null){e=null;sum=0;count=0;continue}
    if(e===null){sum+=x;count++;if(count===n){e=sum/n;out[i]=e}continue}
    e=x*alpha+e*(1-alpha);out[i]=e;
  }
  return out;
}
/** Moyenne de Wilder (RSI, ATR, ADX). */
export const rma=(v:V,n:number)=>ema(v,n,1/n);
export function wma(v:V,n:number):V{
  const out=nul(v.length),den=n*(n+1)/2;
  for(let i=n-1;i<v.length;i++){let s=0,ok=true;for(let k=0;k<n;k++){const x=v[i-k];if(x===null){ok=false;break}s+=x*(n-k)}if(ok)out[i]=s/den}
  return out;
}
function stdev(v:V,n:number,mid=sma(v,n)):V{
  return v.map((_,i)=>{if(mid[i]===null)return null;let s=0;for(let k=i-n+1;k<=i;k++)s+=(v[k]!-mid[i]!)**2;return Math.sqrt(s/n)});
}
const zip=(a:V,b:V,f:(x:number,y:number)=>number):V=>a.map((x,i)=>x===null||b[i]===null?null:f(x,b[i]!));
const map=(a:V,f:(x:number,i:number)=>number|null):V=>a.map((x,i)=>x===null?null:f(x,i));
function rolling(c:Candle[],n:number,f:(slice:Candle[])=>number):V{
  return c.map((_,i)=>i<n-1?null:f(c.slice(i-n+1,i+1)));
}
const highest=(c:Candle[],n:number)=>rolling(c,n,s=>Math.max(...s.map(x=>x.h)));
const lowest=(c:Candle[],n:number)=>rolling(c,n,s=>Math.min(...s.map(x=>x.l)));
const trueRange=(c:Candle[]):V=>c.map((x,i)=>i?Math.max(x.h-x.l,Math.abs(x.h-c[i-1].c),Math.abs(x.l-c[i-1].c)):x.h-x.l);
export const atr=(c:Candle[],n=14)=>rma(trueRange(c),n);
const closes=(c:Candle[]):V=>c.map(x=>x.c);
const typical=(c:Candle[]):V=>c.map(x=>(x.h+x.l+x.c)/3);
const hl2=(c:Candle[]):V=>c.map(x=>(x.h+x.l)/2);
function rsiOf(v:V,n:number):V{
  const up=v.map((x,i)=>i&&x!==null&&v[i-1]!==null?Math.max(x-v[i-1]!,0):null),dn=v.map((x,i)=>i&&x!==null&&v[i-1]!==null?Math.max(v[i-1]!-x,0):null);
  return zip(rma(up,n),rma(dn,n),(g,l)=>l===0?100:100-100/(1+g/l));
}
/** Points de retournement : plus haut (ou plus bas) des `n` bougies de chaque côté. */
function swings(c:Candle[],n:number){
  const highs:number[]=[],lows:number[]=[];
  for(let i=n;i<c.length-n;i++){
    let hi=true,lo=true;
    for(let k=i-n;k<=i+n;k++){if(k===i)continue;if(c[k].h>=c[i].h)hi=false;if(c[k].l<=c[i].l)lo=false}
    if(hi)highs.push(i);if(lo)lows.push(i);
  }
  return {highs,lows};
}
const line=(label:string,values:V,color:string,extra:Partial<Line>={}):Line=>({label,values,color,...extra});
const hist=(values:V,up=UP,down=DOWN)=>({values,colors:values.map((v,i)=>v===null?'transparent':v>=0?(Math.abs(v)>=Math.abs(values[i-1]??0)?up:`${up}80`):(Math.abs(v)>=Math.abs(values[i-1]??0)?down:`${down}80`))});
const crosses=(a:V,b:V)=>{const out:Mark[]=[];for(let i=1;i<a.length;i++){const p=a[i-1],q=b[i-1],x=a[i],y=b[i];if(p===null||q===null||x===null||y===null)continue;if(p<=q&&x>y)out.push({i,side:'up',text:'Croisement haussier'});if(p>=q&&x<y)out.push({i,side:'down',text:'Croisement baissier'})}return out};
const prm=(key:string,label:string,def:number,min:number,max:number,step=1):Param=>({key,label,def,min,max,step});
const N=(def:number,max=500)=>prm('period','Période',def,1,max);

/** Zone valable jusqu’à ce qu’une clôture la traverse (sous le bas pour une zone haussière, au-dessus du haut sinon). */
function untilBroken(c:Candle[],start:number,z:Omit<Zone,'to'|'open'>):Zone{
  for(let k=start;k<c.length;k++)if(z.side==='up'?c[k].c<z.bottom:c[k].c>z.top)return {...z,to:k,open:false};
  return {...z,to:c.length-1,open:true};
}

/* ───────── Bibliothèque ───────── */

const DEFS:StudyDef[]=[
  // Tendance (sur le prix)
  {type:'sma',label:'Moyenne mobile simple',short:'MM',cat:'Tendance',placement:'price',desc:'Moyenne des N dernières clôtures.',params:[N(50)],calc:(c,p,col)=>({lines:[line(`MM ${p.period}`,sma(closes(c),p.period),col)]})},
  {type:'ema',label:'Moyenne mobile exponentielle',short:'EMA',cat:'Tendance',placement:'price',desc:'Moyenne qui donne plus de poids aux dernières clôtures.',params:[N(21)],calc:(c,p,col)=>({lines:[line(`EMA ${p.period}`,ema(closes(c),p.period),col)]})},
  {type:'wma',label:'Moyenne mobile pondérée',short:'WMA',cat:'Tendance',placement:'price',desc:'Moyenne pondérée linéairement.',params:[N(20)],calc:(c,p,col)=>({lines:[line(`WMA ${p.period}`,wma(closes(c),p.period),col)]})},
  {type:'hma',label:'Moyenne mobile de Hull',short:'HMA',cat:'Tendance',placement:'price',desc:'Moyenne rapide et lisse (Alan Hull).',params:[N(21)],calc:(c,p,col)=>{const v=closes(c),n=p.period;return {lines:[line(`HMA ${n}`,wma(zip(wma(v,Math.max(1,Math.round(n/2))),wma(v,n),(a,b)=>2*a-b),Math.max(1,Math.round(Math.sqrt(n)))),col)]}}},
  {type:'dema',label:'Double moyenne exponentielle',short:'DEMA',cat:'Tendance',placement:'price',desc:'Moins de retard qu’une EMA.',params:[N(21)],calc:(c,p,col)=>{const e=ema(closes(c),p.period),e2=ema(e,p.period);return {lines:[line(`DEMA ${p.period}`,zip(e,e2,(a,b)=>2*a-b),col)]}}},
  {type:'tema',label:'Triple moyenne exponentielle',short:'TEMA',cat:'Tendance',placement:'price',desc:'Encore moins de retard que la DEMA.',params:[N(21)],calc:(c,p,col)=>{const e=ema(closes(c),p.period),e2=ema(e,p.period),e3=ema(e2,p.period);return {lines:[line(`TEMA ${p.period}`,e.map((x,i)=>x===null||e2[i]===null||e3[i]===null?null:3*x-3*e2[i]!+e3[i]!),col)]}}},
  {type:'vwma',label:'Moyenne pondérée par le volume',short:'VWMA',cat:'Volume',placement:'price',desc:'Moyenne des clôtures pondérée par le volume.',params:[N(20)],
    calc:(c,p,col)=>({lines:[line(`VWMA ${p.period}`,rolling(c,p.period,s=>{const v=s.reduce((n,x)=>n+x.v,0);return v?s.reduce((n,x)=>n+x.c*x.v,0)/v:s[s.length-1].c}),col)]})},
  {type:'vwap',label:'VWAP',short:'VWAP',cat:'Volume',placement:'price',desc:'Prix moyen pondéré par le volume depuis le début de la séance.',params:[],
    calc:(c,_p,col)=>{let key=-1,pv=0,vv=0;return {lines:[line('VWAP',c.map(x=>{const d=local('paris',x.t).day;if(d!==key){key=d;pv=0;vv=0}const tp=(x.h+x.l+x.c)/3;pv+=tp*(x.v||1);vv+=x.v||1;return pv/vv}),col,{width:2})]}}},
  {type:'bb',label:'Bandes de Bollinger',short:'BB',cat:'Volatilité',placement:'price',desc:'Moyenne mobile entourée de deux écarts-types.',params:[N(20),prm('mult','Écarts-types',2,.5,5,.1)],
    calc:(c,p,col)=>{const v=closes(c),m=sma(v,p.period),s=stdev(v,p.period,m);return {lines:[line(`BB ${p.period} ${p.mult}`,zip(m,s,(a,b)=>a+p.mult*b),col,{width:1}),line('Milieu',m,'#FF9F43',{width:1}),line('Bas',zip(m,s,(a,b)=>a-p.mult*b),col,{width:1})]}}},
  {type:'keltner',label:'Canal de Keltner',short:'KC',cat:'Volatilité',placement:'price',desc:'EMA entourée d’un multiple de l’ATR.',params:[N(20),prm('mult','Multiple ATR',2,.5,5,.1)],
    calc:(c,p,col)=>{const m=ema(closes(c),p.period),a=atr(c,p.period);return {lines:[line(`KC ${p.period}`,zip(m,a,(x,y)=>x+p.mult*y),col,{width:1}),line('Milieu',m,col,{width:1,style:'dashed'}),line('Bas',zip(m,a,(x,y)=>x-p.mult*y),col,{width:1})]}}},
  {type:'donchian',label:'Canal de Donchian',short:'DC',cat:'Volatilité',placement:'price',desc:'Plus haut et plus bas des N dernières bougies.',params:[N(20)],
    calc:(c,p,col)=>{const h=highest(c,p.period),l=lowest(c,p.period);return {lines:[line(`DC ${p.period}`,h,col,{width:1}),line('Milieu',zip(h,l,(a,b)=>(a+b)/2),col,{width:1,style:'dashed'}),line('Bas',l,col,{width:1})]}}},
  {type:'envelopes',label:'Enveloppes',short:'ENV',cat:'Tendance',placement:'price',desc:'Moyenne mobile décalée de ± X %.',params:[N(20),prm('pct','Écart (%)',2.5,.1,20,.1)],
    calc:(c,p,col)=>{const m=sma(closes(c),p.period);return {lines:[line(`ENV ${p.period}`,map(m,x=>x*(1+p.pct/100)),col,{width:1}),line('Milieu',m,col,{width:1,style:'dashed'}),line('Bas',map(m,x=>x*(1-p.pct/100)),col,{width:1})]}}},
  {type:'ichimoku',label:'Ichimoku',short:'Ichimoku',cat:'Tendance',placement:'price',desc:'Tenkan, Kijun, nuage (Senkou A et B) et Chikou.',params:[prm('tenkan','Tenkan',9,1,100),prm('kijun','Kijun',26,1,200),prm('senkou','Senkou B',52,1,300)],
    calc:(c,p)=>{
      const mid=(n:number)=>zip(highest(c,n),lowest(c,n),(a,b)=>(a+b)/2),t=mid(p.tenkan),k=mid(p.kijun),b=mid(p.senkou),s=p.kijun;
      const shift=(v:V,d:number)=>v.map((_,i)=>v[i-d]??null);
      const a=shift(zip(t,k,(x,y)=>(x+y)/2),s),bb=shift(b,s);
      return {lines:[line('Tenkan',t,'#5EC2F2',{width:1}),line('Kijun',k,'#F472B6',{width:1}),line('Senkou A',a,UP,{width:1}),line('Senkou B',bb,DOWN,{width:1}),line('Chikou',c.map((_,i)=>c[i+s]?.c??null),'#B39DDB',{width:1})],cloud:{a,b:bb}};
    }},
  {type:'psar',label:'SAR parabolique',short:'SAR',cat:'Tendance',placement:'price',desc:'Points qui suivent la tendance et signalent les retournements.',params:[prm('step','Pas',.02,.001,.2,.001),prm('max','Maximum',.2,.01,1,.01)],
    calc:(c,p,col)=>{
      const out=nul(c.length);if(c.length<3)return {lines:[]};
      let up=c[1].c>=c[0].c,sar=up?c[0].l:c[0].h,ep=up?c[1].h:c[1].l,af=p.step;
      for(let i=1;i<c.length;i++){
        sar=sar+af*(ep-sar);
        if(up){sar=Math.min(sar,c[i-1].l,c[i-2]?.l??c[i-1].l);if(c[i].l<sar){up=false;sar=ep;ep=c[i].l;af=p.step}else if(c[i].h>ep){ep=c[i].h;af=Math.min(p.max,af+p.step)}}
        else{sar=Math.max(sar,c[i-1].h,c[i-2]?.h??c[i-1].h);if(c[i].h>sar){up=true;sar=ep;ep=c[i].h;af=p.step}else if(c[i].l<ep){ep=c[i].l;af=Math.min(p.max,af+p.step)}}
        out[i]=sar;
      }
      return {lines:[line('SAR',out,col,{style:'dots'})]};
    }},
  {type:'supertrend',label:'Supertrend',short:'ST',cat:'Tendance',placement:'price',desc:'Ligne de tendance basée sur l’ATR, verte en hausse, rouge en baisse.',params:[N(10),prm('mult','Multiple ATR',3,.5,10,.1)],
    calc:(c,p)=>{
      const a=atr(c,p.period),upL=nul(c.length),dnL=nul(c.length);let fu=0,fl=0,trend=1;
      for(let i=0;i<c.length;i++){
        if(a[i]===null)continue;
        const m=(c[i].h+c[i].l)/2,bu=m+p.mult*a[i]!,bl=m-p.mult*a[i]!,prev=c[i-1]?.c??c[i].c;
        fu=!fu||bu<fu||prev>fu?bu:fu;fl=!fl||bl>fl||prev<fl?bl:fl;
        if(trend===1&&c[i].c<fl)trend=-1;else if(trend===-1&&c[i].c>fu)trend=1;
        if(trend===1)upL[i]=fl;else dnL[i]=fu;
      }
      return {lines:[line(`ST ${p.period} ${p.mult}`,upL,UP),line('Baisse',dnL,DOWN)]};
    }},
  {type:'pivots',label:'Points pivots',short:'Pivots',cat:'Tendance',placement:'price',desc:'Pivot classique et ses supports / résistances, d’après la période précédente.',params:[],
    calc:c=>{
      if(c.length<3)return {lines:[]};
      const span=c.length>1?(c[c.length-1].t-c[0].t)/(c.length-1):0,daily=span>=20*3600_000;
      const key=(t:number)=>{const d=local('paris',t).day;return daily?Math.floor((d+3)/7):d};
      const last=key(c[c.length-1].t),prev=c.filter(x=>key(x.t)===last-1||(key(x.t)<last&&key(x.t)>=last-1));
      const ref=prev.length?prev:c.slice(-20,-1);
      const h=Math.max(...ref.map(x=>x.h)),l=Math.min(...ref.map(x=>x.l)),cl=ref[ref.length-1].c,pp=(h+l+cl)/3;
      return {lines:[],levels:[{price:pp+(h-l),label:'R2',color:DOWN},{price:2*pp-l,label:'R1',color:DOWN},{price:pp,label:'P',color:'#F4F4F5'},{price:2*pp-h,label:'S1',color:UP},{price:pp-(h-l),label:'S2',color:UP}]};
    }},
  {type:'high',label:'Plus haut sur N bougies',short:'Plus haut',cat:'Structure',placement:'price',desc:'Plus haut des N dernières bougies.',params:[N(20)],calc:(c,p,col)=>({lines:[line(`Plus haut ${p.period}`,highest(c,p.period),col)]})},
  {type:'low',label:'Plus bas sur N bougies',short:'Plus bas',cat:'Structure',placement:'price',desc:'Plus bas des N dernières bougies.',params:[N(20)],calc:(c,p,col)=>({lines:[line(`Plus bas ${p.period}`,lowest(c,p.period),col)]})},
  {type:'ma_cross',label:'Croisement de moyennes',short:'Croisement',cat:'Tendance',placement:'price',desc:'Deux moyennes exponentielles et leurs croisements signalés.',params:[prm('fast','Rapide',20,1,200),prm('slow','Lente',50,2,400)],
    calc:(c,p,col)=>{const f=ema(closes(c),p.fast),s=ema(closes(c),p.slow);return {lines:[line(`EMA ${p.fast}`,f,col),line(`EMA ${p.slow}`,s,'#5EC2F2')],marks:crosses(f,s)}}},

  // Oscillateurs (panneau séparé)
  {type:'rsi',label:'RSI',short:'RSI',cat:'Oscillateurs',placement:'pane',desc:'Force relative entre 0 et 100 (survente sous 30, surachat au-dessus de 70).',params:[N(14)],calc:(c,p,col)=>({lines:[line(`RSI ${p.period}`,rsiOf(closes(c),p.period),col)],guides:[30,70],decimals:1})},
  {type:'macd',label:'MACD',short:'MACD',cat:'Oscillateurs',placement:'pane',desc:'Écart entre deux EMA, sa ligne de signal et l’histogramme.',params:[prm('fast','Rapide',12,1,100),prm('slow','Lente',26,2,200),prm('signal','Signal',9,1,100)],
    calc:(c,p,col)=>{const m=zip(ema(closes(c),p.fast),ema(closes(c),p.slow),(a,b)=>a-b),s=ema(m,p.signal);return {lines:[line('MACD',m,col,{width:1}),line('Signal',s,'#FF9F43',{width:1})],hist:hist(zip(m,s,(a,b)=>a-b)),guides:[0],decimals:3}}},
  {type:'stoch',label:'Stochastique',short:'Stoch',cat:'Oscillateurs',placement:'pane',desc:'Position de la clôture dans la fourchette récente (%K et %D).',params:[prm('k','%K',14,1,100),prm('smooth','Lissage',3,1,20),prm('d','%D',3,1,20)],
    calc:(c,p,col)=>{const h=highest(c,p.k),l=lowest(c,p.k),raw=c.map((x,i)=>h[i]===null||h[i]===l[i]?null:(x.c-l[i]!)/(h[i]!-l[i]!)*100),k=sma(raw,p.smooth);return {lines:[line('%K',k,col,{width:1}),line('%D',sma(k,p.d),'#FF9F43',{width:1})],guides:[20,80],decimals:1}}},
  {type:'stochrsi',label:'RSI stochastique',short:'StochRSI',cat:'Oscillateurs',placement:'pane',desc:'Stochastique appliqué au RSI.',params:[prm('rsi','RSI',14,1,100),prm('k','Stoch',14,1,100),prm('smooth','%K',3,1,20),prm('d','%D',3,1,20)],
    calc:(c,p,col)=>{const r=rsiOf(closes(c),p.rsi),raw=r.map((x,i)=>{if(x===null||i<p.k-1)return null;const w=r.slice(i-p.k+1,i+1);if(w.some(y=>y===null))return null;const hi=Math.max(...w as number[]),lo=Math.min(...w as number[]);return hi===lo?50:(x-lo)/(hi-lo)*100}),k=sma(raw,p.smooth);
      return {lines:[line('%K',k,col,{width:1}),line('%D',sma(k,p.d),'#FF9F43',{width:1})],guides:[20,80],decimals:1}}},
  {type:'cci',label:'CCI',short:'CCI',cat:'Oscillateurs',placement:'pane',desc:'Écart du prix typique à sa moyenne (Commodity Channel Index).',params:[N(20)],
    calc:(c,p,col)=>{const tp=typical(c),m=sma(tp,p.period);return {lines:[line(`CCI ${p.period}`,tp.map((x,i)=>{if(m[i]===null)return null;let d=0;for(let k=i-p.period+1;k<=i;k++)d+=Math.abs(tp[k]!-m[i]!);d/=p.period;return d?(x!-m[i]!)/(.015*d):0}),col)],guides:[-100,100],decimals:0}}},
  {type:'willr',label:'Williams %R',short:'%R',cat:'Oscillateurs',placement:'pane',desc:'Entre −100 et 0 : survente sous −80, surachat au-dessus de −20.',params:[N(14)],
    calc:(c,p,col)=>{const h=highest(c,p.period),l=lowest(c,p.period);return {lines:[line(`%R ${p.period}`,c.map((x,i)=>h[i]===null||h[i]===l[i]?null:(h[i]!-x.c)/(h[i]!-l[i]!)*-100),col)],guides:[-80,-20],decimals:1}}},
  {type:'adx',label:'ADX / DMI',short:'ADX',cat:'Oscillateurs',placement:'pane',desc:'Force de la tendance (ADX) et sens (+DI, −DI).',params:[N(14)],
    calc:(c,p,col)=>{
      const pdm=c.map((x,i)=>i?(x.h-c[i-1].h>c[i-1].l-x.l&&x.h-c[i-1].h>0?x.h-c[i-1].h:0):null),mdm=c.map((x,i)=>i?(c[i-1].l-x.l>x.h-c[i-1].h&&c[i-1].l-x.l>0?c[i-1].l-x.l:0):null);
      const tr=rma(trueRange(c).map((x,i)=>i?x:null),p.period),pdi=zip(rma(pdm,p.period),tr,(a,b)=>b?a/b*100:0),mdi=zip(rma(mdm,p.period),tr,(a,b)=>b?a/b*100:0);
      const dx=zip(pdi,mdi,(a,b)=>a+b?Math.abs(a-b)/(a+b)*100:0);
      return {lines:[line(`ADX ${p.period}`,rma(dx,p.period),col),line('+DI',pdi,UP,{width:1}),line('−DI',mdi,DOWN,{width:1})],guides:[20],decimals:1};
    }},
  {type:'mfi',label:'Money Flow Index',short:'MFI',cat:'Volume',placement:'pane',desc:'RSI pondéré par le volume.',params:[N(14)],
    calc:(c,p,col)=>{const tp=typical(c),flow=c.map((x,i)=>tp[i]!*x.v);return {lines:[line(`MFI ${p.period}`,c.map((_,i)=>{if(i<p.period)return null;let pos=0,neg=0;for(let k=i-p.period+1;k<=i;k++){if(tp[k]!>tp[k-1]!)pos+=flow[k];else if(tp[k]!<tp[k-1]!)neg+=flow[k]}return neg?100-100/(1+pos/neg):100}),col)],guides:[20,80],decimals:1}}},
  {type:'obv',label:'On Balance Volume',short:'OBV',cat:'Volume',placement:'pane',desc:'Volume cumulé, ajouté les jours de hausse, retiré les jours de baisse.',params:[],
    calc:(c,_p,col)=>{let o=0;return {lines:[line('OBV',c.map((x,i)=>{if(i)o+=x.c>c[i-1].c?x.v:x.c<c[i-1].c?-x.v:0;return o}),col)],decimals:0}}},
  {type:'roc',label:'Taux de variation',short:'ROC',cat:'Oscillateurs',placement:'pane',desc:'Variation en % sur N bougies.',params:[N(12)],calc:(c,p,col)=>({lines:[line(`ROC ${p.period}`,c.map((x,i)=>i>=p.period?(x.c/c[i-p.period].c-1)*100:null),col)],guides:[0],decimals:2})},
  {type:'mom',label:'Momentum',short:'MOM',cat:'Oscillateurs',placement:'pane',desc:'Écart de prix sur N bougies.',params:[N(10)],calc:(c,p,col)=>({lines:[line(`MOM ${p.period}`,c.map((x,i)=>i>=p.period?x.c-c[i-p.period].c:null),col)],guides:[0]})},
  {type:'cmf',label:'Chaikin Money Flow',short:'CMF',cat:'Volume',placement:'pane',desc:'Pression acheteuse ou vendeuse pondérée par le volume.',params:[N(20)],
    calc:(c,p,col)=>({lines:[line(`CMF ${p.period}`,rolling(c,p.period,s=>{const v=s.reduce((n,x)=>n+x.v,0);return v?s.reduce((n,x)=>n+(x.h===x.l?0:((x.c-x.l)-(x.h-x.c))/(x.h-x.l))*x.v,0)/v:0}),col)],guides:[0],decimals:3})},
  {type:'ao',label:'Awesome Oscillator',short:'AO',cat:'Oscillateurs',placement:'pane',desc:'Écart entre les moyennes 5 et 34 du point médian.',params:[],calc:c=>({lines:[],hist:hist(zip(sma(hl2(c),5),sma(hl2(c),34),(a,b)=>a-b)),guides:[0]})},
  {type:'aroon',label:'Aroon',short:'Aroon',cat:'Oscillateurs',placement:'pane',desc:'Temps écoulé depuis le dernier plus haut et le dernier plus bas.',params:[N(25)],
    calc:(c,p)=>{const n=p.period,f=(hi:boolean)=>c.map((_,i)=>{if(i<n)return null;let b=i;for(let k=i-n;k<=i;k++)if(hi?c[k].h>=c[b].h:c[k].l<=c[b].l)b=k;return (n-(i-b))/n*100});return {lines:[line('Aroon haut',f(true),UP,{width:1}),line('Aroon bas',f(false),DOWN,{width:1})],decimals:0}}},
  {type:'trix',label:'TRIX',short:'TRIX',cat:'Oscillateurs',placement:'pane',desc:'Variation d’une triple moyenne exponentielle.',params:[N(15)],
    calc:(c,p,col)=>{const e=ema(ema(ema(closes(c),p.period),p.period),p.period);return {lines:[line(`TRIX ${p.period}`,e.map((x,i)=>x===null||!e[i-1]?null:(x/e[i-1]!-1)*1e4),col)],guides:[0],decimals:2}}},
  {type:'uo',label:'Ultimate Oscillator',short:'UO',cat:'Oscillateurs',placement:'pane',desc:'Moyenne pondérée de trois horizons (7, 14, 28).',params:[prm('a','Court',7,1,50),prm('b','Moyen',14,2,100),prm('c','Long',28,3,200)],
    calc:(c,p,col)=>{const bp=c.map((x,i)=>x.c-Math.min(x.l,c[i-1]?.c??x.l)),tr=c.map((x,i)=>Math.max(x.h,c[i-1]?.c??x.h)-Math.min(x.l,c[i-1]?.c??x.l));
      const avg=(n:number)=>c.map((_,i)=>{if(i<n)return null;let a=0,b=0;for(let k=i-n+1;k<=i;k++){a+=bp[k];b+=tr[k]}return b?a/b:0});const A=avg(p.a),B=avg(p.b),C=avg(p.c);
      return {lines:[line('UO',A.map((x,i)=>x===null||B[i]===null||C[i]===null?null:100*(4*x+2*B[i]!+C[i]!)/7),col)],guides:[30,70],decimals:1}}},
  {type:'cmo',label:'Chande Momentum',short:'CMO',cat:'Oscillateurs',placement:'pane',desc:'Momentum entre −100 et +100.',params:[N(14)],
    calc:(c,p,col)=>({lines:[line(`CMO ${p.period}`,c.map((_,i)=>{if(i<p.period)return null;let u=0,d=0;for(let k=i-p.period+1;k<=i;k++){const x=c[k].c-c[k-1].c;if(x>0)u+=x;else d-=x}return u+d?(u-d)/(u+d)*100:0}),col)],guides:[-50,50],decimals:1})},
  {type:'dpo',label:'Detrended Price Oscillator',short:'DPO',cat:'Oscillateurs',placement:'pane',desc:'Prix moins sa moyenne décalée : fait ressortir les cycles.',params:[N(20)],
    calc:(c,p,col)=>{const m=sma(closes(c),p.period),s=Math.floor(p.period/2)+1;return {lines:[line(`DPO ${p.period}`,c.map((x,i)=>m[i-s]==null?null:x.c-m[i-s]!),col)],guides:[0]}}},
  {type:'efi',label:'Force Index',short:'EFI',cat:'Volume',placement:'pane',desc:'Variation du prix multipliée par le volume, lissée.',params:[N(13)],calc:(c,p,col)=>({lines:[line(`EFI ${p.period}`,ema(c.map((x,i)=>i?(x.c-c[i-1].c)*x.v:null),p.period),col)],guides:[0],decimals:0})},

  // Volatilité (panneau)
  {type:'atr',label:'ATR',short:'ATR',cat:'Volatilité',placement:'pane',desc:'Amplitude moyenne d’une bougie (Average True Range).',params:[N(14)],calc:(c,p,col)=>({lines:[line(`ATR ${p.period}`,atr(c,p.period),col)]})},
  {type:'stddev',label:'Écart-type',short:'σ',cat:'Volatilité',placement:'pane',desc:'Dispersion des clôtures autour de leur moyenne.',params:[N(20)],calc:(c,p,col)=>({lines:[line(`σ ${p.period}`,stdev(closes(c),p.period),col)]})},
  {type:'hv',label:'Volatilité historique',short:'VH',cat:'Volatilité',placement:'pane',desc:'Écart-type des rendements, annualisé (%).',params:[N(20)],
    calc:(c,p,col)=>{const r=c.map((x,i)=>i?Math.log(x.c/c[i-1].c):null);return {lines:[line(`VH ${p.period}`,map(stdev(r,p.period),x=>x*Math.sqrt(252)*100),col)],decimals:1}}},
  {type:'bbpct',label:'Bollinger %B',short:'%B',cat:'Volatilité',placement:'pane',desc:'Position du prix dans les bandes (0 : bande basse, 1 : bande haute).',params:[N(20),prm('mult','Écarts-types',2,.5,5,.1)],
    calc:(c,p,col)=>{const v=closes(c),m=sma(v,p.period),s=stdev(v,p.period,m);return {lines:[line('%B',v.map((x,i)=>m[i]===null||!s[i]?null:(x!-(m[i]!-p.mult*s[i]!))/(2*p.mult*s[i]!)),col)],guides:[0,1],decimals:2}}},
  {type:'bbw',label:'Largeur de Bollinger',short:'BBW',cat:'Volatilité',placement:'pane',desc:'Écart entre les bandes, en % de la moyenne : un resserrement précède souvent un mouvement.',params:[N(20),prm('mult','Écarts-types',2,.5,5,.1)],
    calc:(c,p,col)=>{const v=closes(c),m=sma(v,p.period),s=stdev(v,p.period,m);return {lines:[line('BBW',zip(m,s,(a,b)=>a?2*p.mult*b/a*100:0),col)],decimals:2}}},
  {type:'vol',label:'Volume',short:'Vol',cat:'Volume',placement:'volume',desc:'Volume échangé à chaque bougie.',params:[],calc:c=>({lines:[],hist:{values:c.map(x=>x.v),colors:c.map(x=>x.c>=x.o?`${UP}59`:`${DOWN}59`)}})},

  // Structure de marché (zones dessinées sur le prix)
  {type:'order_blocks',label:'Order blocks',short:'OB',cat:'Structure',placement:'price',
    desc:'Dernière bougie de sens opposé avant un mouvement fort (plus de X fois l’ATR en N bougies), affichée en zone jusqu’à ce qu’une clôture la traverse.',
    params:[prm('mult','Mouvement (× ATR)',2,.5,10,.1),prm('bars','Bougies du mouvement',3,1,20),prm('max','Zones affichées',6,1,30)],
    calc:(c,p)=>{
      const a=atr(c,14),zones:Zone[]=[];
      for(let j=15;j<c.length-1;j++){
        if(a[j]===null)continue;
        const end=Math.min(c.length-1,j+p.bars),bear=c[j].c<c[j].o,bull=c[j].c>c[j].o;
        let hi=-Infinity,lo=Infinity;for(let k=j+1;k<=end;k++){hi=Math.max(hi,c[k].c);lo=Math.min(lo,c[k].c)}
        if(bear&&hi-c[j].c>p.mult*a[j]!&&c[j+1].c>c[j].o)zones.push(untilBroken(c,j+1,{from:j,top:c[j].h,bottom:c[j].l,side:'up',label:'OB haussier'}));
        else if(bull&&c[j].c-lo>p.mult*a[j]!&&c[j+1].c<c[j].o)zones.push(untilBroken(c,j+1,{from:j,top:c[j].h,bottom:c[j].l,side:'down',label:'OB baissier'}));
      }
      return {lines:[],zones:keepLast(zones,p.max)};
    }},
  {type:'fvg',label:'Fair value gaps',short:'FVG',cat:'Structure',placement:'price',desc:'Trou entre la mèche de la bougie N−2 et celle de la bougie N, affiché jusqu’à ce qu’il soit comblé.',
    params:[prm('min','Taille minimale (% du prix)',.1,0,5,.05),prm('max','Zones affichées',8,1,30),prm('open','Seulement non comblés (1 = oui)',1,0,1)],
    calc:(c,p)=>{
      const zones:Zone[]=[];
      const filled=(z:Omit<Zone,'to'|'open'>,start:number):Zone=>{for(let k=start;k<c.length;k++)if(z.side==='up'?c[k].l<=z.bottom:c[k].h>=z.top)return {...z,to:k,open:false};return {...z,to:c.length-1,open:true}};
      for(let i=2;i<c.length;i++){
        const min=c[i].c*p.min/100;
        if(c[i].l-c[i-2].h>min)zones.push(filled({from:i-1,top:c[i].l,bottom:c[i-2].h,side:'up',label:'FVG haussier'},i+1));
        else if(c[i-2].l-c[i].h>min)zones.push(filled({from:i-1,top:c[i-2].l,bottom:c[i].h,side:'down',label:'FVG baissier'},i+1));
      }
      return {lines:[],zones:keepLast(p.open?zones.filter(z=>z.open):zones,p.max)};
    }},
  {type:'sr_auto',label:'Supports et résistances auto',short:'S/R',cat:'Structure',placement:'price',desc:'Niveaux où le prix s’est retourné plusieurs fois, regroupés à X % près.',
    params:[prm('swing','Force du retournement',5,2,30),prm('tol','Regroupement (%)',.6,.1,5,.1),prm('max','Niveaux affichés',6,1,15)],
    calc:(c,p)=>{
      const {highs,lows}=swings(c,p.swing),pts=[...highs.map(i=>c[i].h),...lows.map(i=>c[i].l)].sort((a,b)=>a-b),groups:{sum:number,n:number}[]=[];
      for(const x of pts){const g=groups[groups.length-1];if(g&&Math.abs(x/(g.sum/g.n)-1)*100<=p.tol){g.sum+=x;g.n++}else groups.push({sum:x,n:1})}
      const last=c[c.length-1]?.c??0;
      return {lines:[],levels:groups.sort((a,b)=>b.n-a.n).slice(0,p.max).map(g=>{const price=g.sum/g.n;return {price,label:`${price>=last?'Résistance':'Support'} · ${g.n} contact${g.n>1?'s':''}`,color:price>=last?DOWN:UP}})};
    }},
  {type:'structure',label:'Structure de marché (BOS / CHoCH)',short:'BOS/CHoCH',cat:'Structure',placement:'price',desc:'Cassure de structure dans le sens de la tendance (BOS) ou changement de tendance (CHoCH).',
    params:[prm('swing','Force du retournement',5,2,30)],
    calc:(c,p)=>{
      const {highs,lows}=swings(c,p.swing),marks:Mark[]=[],segments:Segment[]=[];
      let trend=0,hi:number|null=null,lo:number|null=null,hiUsed=false,loUsed=false;
      const hs=new Set(highs),ls=new Set(lows);
      for(let i=0;i<c.length;i++){
        // Un point de retournement n’est connu que `swing` bougies plus tard.
        const k=i-p.swing;
        if(k>=0&&hs.has(k)){hi=k;hiUsed=false}
        if(k>=0&&ls.has(k)){lo=k;loUsed=false}
        if(hi!==null&&!hiUsed&&c[i].c>c[hi].h){const kind=trend===-1?'CHoCH':'BOS';marks.push({i,side:'up',text:kind});segments.push({from:hi,to:i,price:c[hi].h,label:kind,color:UP});trend=1;hiUsed=true}
        if(lo!==null&&!loUsed&&c[i].c<c[lo].l){const kind=trend===1?'CHoCH':'BOS';marks.push({i,side:'down',text:kind});segments.push({from:lo,to:i,price:c[lo].l,label:kind,color:DOWN});trend=-1;loUsed=true}
      }
      return {lines:[],marks:marks.slice(-12),segments:segments.slice(-12)};
    }},
  {type:'supply_demand',label:'Zones d’offre et de demande',short:'Offre/Demande',cat:'Structure',placement:'price',desc:'Base de petites bougies avant une bougie d’impulsion (corps supérieur à X fois l’ATR).',
    params:[prm('mult','Impulsion (× ATR)',1.5,.5,10,.1),prm('max','Zones affichées',6,1,30)],
    calc:(c,p)=>{
      const a=atr(c,14),zones:Zone[]=[];
      for(let i=16;i<c.length;i++){
        if(a[i]===null||Math.abs(c[i].c-c[i].o)<p.mult*a[i]!)continue;
        let s=i-1;while(s>i-3&&Math.abs(c[s-1].c-c[s-1].o)<.5*a[i]!&&Math.abs(c[s].c-c[s].o)<.5*a[i]!)s--;
        const base=c.slice(s,i),up=c[i].c>c[i].o;
        zones.push(untilBroken(c,i+1,{from:s,top:Math.max(...base.map(x=>x.h)),bottom:Math.min(...base.map(x=>x.l)),side:up?'up':'down',label:up?'Demande':'Offre'}));
      }
      return {lines:[],zones:keepLast(zones,p.max)};
    }},
];
/** Les dernières zones : d’abord celles encore valides, puis les plus récentes. */
function keepLast(z:Zone[],max:number){const open=z.filter(x=>x.open),closed=z.filter(x=>!x.open);return [...closed.slice(-Math.max(0,max-open.length)),...open.slice(-max)].slice(-max)}

export const STUDIES:StudyDef[]=DEFS;
const BY=new Map(DEFS.map(d=>[d.type,d]));
export const studyDef=(type:string)=>BY.get(type)??null;
export const CATEGORIES:Category[]=['Tendance','Oscillateurs','Volatilité','Volume','Structure'];

const defaults=(d:StudyDef)=>Object.fromEntries(d.params.map(x=>[x.key,x.def]));
/** Libellé court d’un indicateur affiché : « EMA 21 », « BB 20 2 », « Order blocks ». */
export function studyName(s:Pick<StudyInstance,'type'|'params'|'name'>){
  if(s.name)return s.name;
  const d=studyDef(s.type);if(!d)return s.type;
  const v=d.params.map(x=>s.params[x.key]??x.def);
  return d.cat==='Structure'&&d.type!=='high'&&d.type!=='low'?d.label:`${d.short}${v.length?` ${v.slice(0,3).join(' ')}`:''}`;
}
/** Calcul d’un indicateur affiché (paramètres manquants : valeurs par défaut). */
export function computeStudy(c:Candle[],s:StudyInstance):Out{
  const d=studyDef(s.type);if(!d||!c.length)return {lines:[]};
  return d.calc(c,{...defaults(d),...s.params},s.color);
}

/**
 * Validation d’une définition d’indicateur (navigateur, serveur, sortie d’Herzig) : type connu, paramètres bornés
 * et arrondis au pas, couleur hexadécimale. Renvoie null si le type n’existe pas.
 */
export function cleanStudy(input:unknown):Omit<StudyInstance,'id'>|null{
  const o=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  const d=studyDef(String(o.type??''));if(!d)return null;
  const raw=(o.params&&typeof o.params==='object'?o.params:{}) as Record<string,unknown>,params:P={};
  for(const x of d.params){
    const n=Number(raw[x.key]);
    const v=Number.isFinite(n)?Math.min(x.max,Math.max(x.min,n)):x.def,step=x.step??1;
    params[x.key]=Number((Math.round(v/step)*step).toFixed(4));
  }
  if(d.type==='ma_cross'&&params.fast>=params.slow)params.slow=Math.min(400,params.fast+1);
  const color=typeof o.color==='string'&&/^#[0-9A-Fa-f]{6}$/.test(o.color)?o.color:STUDY_COLORS[0];
  const name=typeof o.name==='string'?o.name.trim().slice(0,40):'';
  return {type:d.type,params,color,...(name?{name}:{}),...(typeof o.ref==='string'&&/^[0-9a-f-]{36}$/i.test(o.ref)?{ref:o.ref.toLowerCase()}:{})};
}
/** Valeurs des indicateurs à la dernière bougie, pour le contexte d’Herzig (texte court). */
export function studyReading(c:Candle[],s:StudyInstance,fmt:(n:number)=>string){
  const out=computeStudy(c,s),last=c.length-1,parts:string[]=[];
  for(const l of out.lines){const v=l.values[last];if(v!==null&&v!==undefined)parts.push(`${l.label} ${out.decimals!==undefined||studyDef(s.type)?.placement==='pane'?v.toFixed(out.decimals??2):fmt(v)}`)}
  if(out.zones)parts.push(`${out.zones.filter(z=>z.open).length} zone(s) encore valide(s)${out.zones.filter(z=>z.open).slice(-3).map(z=>` ; ${z.label} ${fmt(z.bottom)}–${fmt(z.top)}`).join('')}`);
  if(out.levels)parts.push(out.levels.slice(0,6).map(l=>`${l.label.split(' ·')[0]} ${fmt(l.price)}`).join(', '));
  if(out.marks?.length){const m=out.marks[out.marks.length-1];parts.push(`dernier signal : ${m.text}, il y a ${last-m.i} bougie(s)`)}
  return `${studyName(s)} : ${parts.join(' ; ')||'pas assez de bougies'}`;
}
