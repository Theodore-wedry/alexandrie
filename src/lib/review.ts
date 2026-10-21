/**
 * Revue de code d’OpenMind : lecture de la réponse du modèle (code corrigé + corrections en JSON)
 * et différence ligne à ligne pour l’affichage côte à côte. Sans dépendance : testé par server/review.test.ts.
 */
export type Correction={lines:string,problem:string,fix:string,why:string};
export type ReviewResult={corrected:string,language:string,summary:string,corrections:Correction[]};

const FENCE=/```([^\n`]*)\n([\s\S]*?)\n```/g;
const text=(v:unknown,max=4000)=>typeof v==='string'?v.trim().slice(0,max):typeof v==='number'?String(v):'';

/** Réponse complète du modèle → résultat de revue ; null si le format attendu n’y est pas. */
export function parseReview(answer:string):ReviewResult|null{
  let code:{lang:string,body:string}|null=null,json:unknown=null;
  for(const [,info,body] of answer.matchAll(FENCE)){
    const lang=info.trim().split(/\s+/)[0]?.toLowerCase()??'';
    if(lang==='json'&&code){try{json=JSON.parse(body)}catch{}}
    else if(!code&&lang!=='json')code={lang,body};
  }
  if(!code)return null;
  const data=(json&&typeof json==='object'?json:{}) as {resume?:unknown,corrections?:unknown};
  const list=Array.isArray(data.corrections)?data.corrections:[];
  return {
    corrected:code.body,language:code.lang,summary:text(data.resume),
    corrections:list.slice(0,100).map(c=>{const o=(c??{}) as Record<string,unknown>;return {lines:text(o.lignes,20),problem:text(o.probleme),fix:text(o.correction),why:text(o.pourquoi)}}).filter(c=>c.problem||c.fix),
  };
}

/** Lignes d’une correction (« 12-14 », « 3, 7 ») : pour surligner le code d’origine. */
export function linesOf(spec:string):number[]{
  const out:number[]=[];
  for(const part of spec.split(/[,;]/)){
    const m=/(\d+)\s*(?:[-–à]\s*(\d+))?/.exec(part);
    if(!m)continue;
    const a=Number(m[1]),b=Math.min(Number(m[2]??m[1]),a+200);
    for(let i=a;i<=b;i++)out.push(i);
  }
  return out;
}

/** Ligne d’une différence côte à côte : null = ligne absente de ce côté. */
export type DiffRow={left:{n:number,text:string}|null,right:{n:number,text:string}|null,kind:'same'|'changed'|'removed'|'added'};

/** Différence ligne à ligne (plus longue sous-suite commune), présentée côte à côte. */
export function diffLines(before:string,after:string):DiffRow[]{
  const a=before.replace(/\r\n/g,'\n').split('\n'),b=after.replace(/\r\n/g,'\n').split('\n');
  // Au-delà, la table serait trop lourde : on compare ligne par ligne, sans réalignement.
  if(a.length*b.length>4_000_000){
    return Array.from({length:Math.max(a.length,b.length)},(_,i)=>{
      const l=i<a.length?{n:i+1,text:a[i]}:null,r=i<b.length?{n:i+1,text:b[i]}:null;
      return {left:l,right:r,kind:!l?'added':!r?'removed':l.text===r.text?'same':'changed'};
    });
  }
  const n=a.length,m=b.length,w=m+1;
  const lcs=new Uint32Array((n+1)*w);
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)lcs[i*w+j]=a[i]===b[j]?lcs[(i+1)*w+j+1]+1:Math.max(lcs[(i+1)*w+j],lcs[i*w+j+1]);
  const rows:DiffRow[]=[];
  let i=0,j=0,removed:DiffRow[]=[],added:DiffRow[]=[];
  // Un bloc supprimé suivi d’un bloc ajouté devient des lignes « modifiées », face à face.
  const flush=()=>{
    const k=Math.max(removed.length,added.length);
    for(let x=0;x<k;x++){
      const l=removed[x]?.left??null,r=added[x]?.right??null;
      rows.push({left:l,right:r,kind:l&&r?'changed':l?'removed':'added'});
    }
    removed=[];added=[];
  };
  while(i<n||j<m){
    if(i<n&&j<m&&a[i]===b[j]){flush();rows.push({left:{n:i+1,text:a[i]},right:{n:j+1,text:b[j]},kind:'same'});i++;j++}
    else if(j<m&&(i===n||lcs[i*w+j+1]>=lcs[(i+1)*w+j])){added.push({left:null,right:{n:j+1,text:b[j]},kind:'added'});j++}
    else{removed.push({left:{n:i+1,text:a[i]},right:null,kind:'removed'});i++}
  }
  flush();
  return rows;
}

/** Langage deviné à partir du nom de fichier, pour l’affichage et la consigne. */
export function languageOf(fileName:string):string{
  const ext=fileName.split('.').pop()?.toLowerCase()??'';
  return ({htm:'html',html:'html',php:'php',css:'css',js:'js',mjs:'js',jsx:'jsx',ts:'ts',tsx:'tsx',py:'python',java:'java',c:'c',cpp:'cpp',cs:'csharp',sql:'sql',json:'json',rb:'ruby',go:'go',rs:'rust',sh:'bash'} as Record<string,string>)[ext]??'';
}
