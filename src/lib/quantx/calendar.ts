/**
 * Calendrier boursier réel : jours fériés d’Euronext Paris et du NYSE, et séances écourtées
 * (Euronext : 14 h 05 les 24 et 31 décembre ; NYSE : 13 h la veille du 4 juillet, le lendemain de Thanksgiving et le 24 décembre).
 * Calculé par règle (Pâques, « 3e lundi de janvier »…) : valable quelle que soit l’année, sans liste à mettre à jour.
 * Les jours sont des numéros de jour depuis le 1er janvier 1970 (heure locale du marché).
 */
const DAY=86_400_000;
const dayOf=(y:number,m:number,d:number)=>Date.UTC(y,m,d)/DAY;
/** Jour de la semaine : 0 = dimanche … 6 = samedi. */
const weekday=(day:number)=>((day+4)%7+7)%7;

/** Dimanche de Pâques (algorithme grégorien anonyme). */
function easter(y:number){
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  const month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;
  return dayOf(y,month-1,day);
}
/** n-ième jour `wd` du mois (n = -1 : le dernier). */
function nth(y:number,m:number,wd:number,n:number){
  if(n<0){const last=dayOf(y,m+1,0);return last-((weekday(last)-wd+7)%7)}
  const first=dayOf(y,m,1);
  return first+((wd-weekday(first)+7)%7)+(n-1)*7;
}
/** Férié du NYSE tombant le week-end : reporté au vendredi (samedi) ou au lundi (dimanche). */
const observed=(day:number)=>weekday(day)===6?day-1:weekday(day)===0?day+1:day;

const cache=new Map<string,{closed:Set<number>,early:Set<number>}>();
function year(market:'paris'|'us',y:number){
  const key=`${market}|${y}`;
  let c=cache.get(key);
  if(c)return c;
  const e=easter(y),closed=new Set<number>(),early=new Set<number>();
  if(market==='paris'){
    for(const d of [dayOf(y,0,1),e-2,e+1,dayOf(y,4,1),dayOf(y,11,25),dayOf(y,11,26)])closed.add(d);
    for(const d of [dayOf(y,11,24),dayOf(y,11,31)])if(weekday(d)>=1&&weekday(d)<=5)early.add(d);
  }else{
    const thanksgiving=nth(y,10,4,4);
    // Le 1er janvier tombant un samedi n’est pas reporté au vendredi 31 décembre (règle du NYSE).
    if(weekday(dayOf(y,0,1))!==6)closed.add(observed(dayOf(y,0,1)));
    for(const d of [nth(y,0,1,3),nth(y,1,1,3),e-2,nth(y,4,1,-1),observed(dayOf(y,5,19)),observed(dayOf(y,6,4)),nth(y,8,1,1),thanksgiving,observed(dayOf(y,11,25))])closed.add(d);
    for(const d of [dayOf(y,6,3),thanksgiving+1,dayOf(y,11,24)])if(weekday(d)>=1&&weekday(d)<=5&&!closed.has(d))early.add(d);
  }
  c={closed,early};
  cache.set(key,c);
  return c;
}
const yearOf=(day:number)=>new Date(day*DAY).getUTCFullYear();

/** Jour férié (hors week-end) sur ce marché. */
export const isHoliday=(market:'paris'|'us',day:number)=>year(market,yearOf(day)).closed.has(day);
/** Séance écourtée (clôture anticipée). */
export const isEarlyClose=(market:'paris'|'us',day:number)=>year(market,yearOf(day)).early.has(day);
