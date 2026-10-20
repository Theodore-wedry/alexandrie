import type {Currency} from './types';

/** Formats français : 1 234,56 €, +2,3 %, heures relatives. Les formateurs Intl sont créés une seule fois. */
const cache=new Map<string,Intl.NumberFormat>();
function nf(key:string,opts:Intl.NumberFormatOptions){let f=cache.get(key);if(!f){f=new Intl.NumberFormat('fr-FR',opts);cache.set(key,f)}return f}

export const fmtEur=(n:number,decimals=2)=>nf(`eur${decimals}`,{style:'currency',currency:'EUR',minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(n);
export const fmtSignedEur=(n:number)=>nf('seur',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'}).format(n);
export const fmtMoney=(n:number,currency:Currency,decimals=2)=>nf(`m${currency}${decimals}`,{style:'currency',currency,currencyDisplay:'narrowSymbol',minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(n);
export const fmtNum=(n:number,decimals=2)=>nf(`n${decimals}`,{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(n);
export const fmtPct=(n:number,decimals=2)=>nf(`p${decimals}`,{minimumFractionDigits:decimals,maximumFractionDigits:decimals,signDisplay:'exceptZero'}).format(n)+' %';
export const fmtPlainPct=(n:number,decimals=1)=>nf(`pp${decimals}`,{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(n)+' %';
export const fmtQty=(n:number)=>nf('q',{maximumFractionDigits:4}).format(n);
/** Grands nombres lisibles : 1,2 Md, 340 M, 12 k. */
export function fmtCompact(n:number){
  const a=Math.abs(n);
  if(a>=1e9)return `${fmtNum(n/1e9,a>=1e11?0:1)} Md`;
  if(a>=1e6)return `${fmtNum(n/1e6,a>=1e8?0:1)} M`;
  if(a>=1e4)return `${fmtNum(n/1e3,0)} k`;
  return fmtNum(n,0);
}

const time=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
const timeSec=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/Paris'});
const day=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});
const dayTime=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
const dayYear=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Paris'});
const weekday=new Intl.DateTimeFormat('fr-FR',{weekday:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
export const fmtTime=(t:number)=>time.format(t);
export const fmtTimeSec=(t:number)=>timeSec.format(t);
export const fmtDay=(t:number)=>day.format(t);
export const fmtDayTime=(t:number)=>dayTime.format(t);
export const fmtDayYear=(t:number)=>dayYear.format(t);
export const fmtWeekday=(t:number)=>weekday.format(t);

/** « à l’instant », « il y a 12 min », « il y a 3 h », puis la date. */
export function fmtRelative(t:number,now=Date.now()){
  const s=Math.max(0,Math.round((now-t)/1000));
  if(s<45)return 'à l’instant';
  const m=Math.round(s/60);
  if(m<60)return `il y a ${m} min`;
  const h=Math.floor(m/60);
  if(h<24)return `il y a ${h} h`;
  return fmtDay(t);
}
/** Durée depuis un instant : « 3 j 4 h », « 2 h 05 », « 12 min ». */
export function fmtDuration(ms:number){
  const m=Math.max(0,Math.floor(ms/60000)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),r=m%60;
  if(d)return `${d} j ${h} h`;
  if(h)return `${h} h ${String(r).padStart(2,'0')}`;
  return `${m} min`;
}
