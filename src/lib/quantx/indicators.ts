import type {Condition, Indicator} from './types.ts';

/** Moyenne mobile simple ; null tant qu’il n’y a pas assez de points. */
export function sma(values:number[],n:number):(number|null)[]{
  const out:(number|null)[]=[];let sum=0;
  values.forEach((v,i)=>{sum+=v;if(i>=n)sum-=values[i-n];out.push(i>=n-1?sum/n:null)});
  return out;
}

/** RSI de Wilder (14 périodes par défaut), entre 0 et 100. */
export function rsi(values:number[],n=14):(number|null)[]{
  const out:(number|null)[]=values.map(()=>null);
  if(values.length<=n)return out;
  let gain=0,loss=0;
  for(let i=1;i<=n;i++){const d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d}
  gain/=n;loss/=n;
  out[n]=loss?100-100/(1+gain/loss):100;
  for(let i=n+1;i<values.length;i++){
    const d=values[i]-values[i-1];
    gain=(gain*(n-1)+Math.max(d,0))/n;loss=(loss*(n-1)+Math.max(-d,0))/n;
    out[i]=loss?100-100/(1+gain/loss):100;
  }
  return out;
}

/** `ref1d` / `ref5d` : cours de référence 1 et 5 séances plus tôt (bougies intrajournalières) ; à défaut, le point 1 ou 5 bougies avant. */
export type Series={close:number[],rsi:(number|null)[],sma50:(number|null)[],sma200:(number|null)[],ref1d?:number[],ref5d?:number[]};
export const seriesOf=(close:number[],ref1d?:number[],ref5d?:number[]):Series=>({close,rsi:rsi(close),sma50:sma(close,50),sma200:sma(close,200),ref1d,ref5d});

/** Valeur d’un indicateur de règle au point i (null si pas encore calculable). */
export function indicatorAt(s:Series,i:number,ind:Indicator):number|null{
  const c=s.close[i],pct=(a:number|null,b:number|null)=>a!==null&&b!==null&&b?(a/b-1)*100:null;
  switch(ind){
    case 'rsi':return s.rsi[i];
    case 'price_vs_sma50':return pct(c,s.sma50[i]);
    case 'price_vs_sma200':return pct(c,s.sma200[i]);
    case 'sma50_vs_sma200':return pct(s.sma50[i],s.sma200[i]);
    case 'change_1d':return s.ref1d?pct(c,s.ref1d[i]):i>=1?pct(c,s.close[i-1]):null;
    case 'change_5d':return s.ref5d?pct(c,s.ref5d[i]):i>=5?pct(c,s.close[i-5]):null;
  }
}

/** Condition remplie au point i ; un croisement compare aussi le point précédent. */
export function met(s:Series,i:number,c:Condition){
  const v=indicatorAt(s,i,c.indicator);
  if(v===null)return false;
  if(c.op==='<')return v<c.value;
  if(c.op==='>')return v>c.value;
  const p=i>0?indicatorAt(s,i-1,c.indicator):null;
  return p!==null&&(c.op==='crosses_below'?p>=c.value&&v<c.value:p<=c.value&&v>c.value);
}
/** Toutes les conditions sont remplies au point i (ET logique) ; une liste vide n’est jamais remplie. */
export const allMet=(s:Series,i:number,conds:Condition[])=>conds.length>0&&conds.every(c=>met(s,i,c));
