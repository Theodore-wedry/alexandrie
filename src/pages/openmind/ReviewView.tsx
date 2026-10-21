import {useMemo, useRef, useState} from 'react';
import {Check, Copy, FileUp, ScanSearch} from 'lucide-react';
import {ChatError, streamChat} from '../../lib/api';
import {settingsStore} from '../../lib/settings';
import {InfinityLoader} from '../../components/InfinityLoader';
import type {OpenMindAccess} from '../../lib/openmind';
import {diffLines, languageOf, linesOf, parseReview} from '../../lib/review';
import {addReview, type OmReview} from '../../lib/openmind-workspace';
import {QuotaNote, almaBlocked} from './QuotaNote';

const MAX_CHARS=60_000,MAX_FILE=200*1024;
const LANGS=['','html','css','js','ts','php','python','java','c','cpp','sql','json'];

/** Date et heure d’une revue : « 20 oct. 2026 à 14:32 ». */
export const reviewDate=(ms:number)=>{
  const d=new Date(ms);
  return `${d.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})} à ${d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}`;
};

type FormProps={projectId:string,access:OpenMindAccess,onRefreshAccess:()=>void,onCreated:(id:string)=>void,nav:(path:string)=>void,
  /** Code repris d’une revue précédente (« Revoir le code corrigé »). */
  initial?:{code:string,title:string,language:string}};

/** Nouvelle revue : l’utilisateur colle son code ou envoie un fichier, l’IA le corrige et explique chaque correction. */
export function ReviewForm({projectId,access,onRefreshAccess,onCreated,nav,initial}:FormProps){
  const [code,setCode]=useState(initial?.code??'');
  const [title,setTitle]=useState(initial?.title??'');
  const [language,setLanguage]=useState(initial?.language??'');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const fileRef=useRef<HTMLInputElement>(null);
  const abortRef=useRef<AbortController|null>(null);
  const blocked=almaBlocked(access);
  const lines=code?code.split('\n').length:0;

  async function loadFile(file:File|undefined){
    if(!file)return;
    if(file.size>MAX_FILE){setError(`« ${file.name} » est trop lourd : 200 Ko au maximum pour une revue.`);return}
    const text=await file.text().catch(()=>null);
    if(text===null||/\u0000/.test(text)){setError(`« ${file.name} » n’est pas un fichier texte lisible.`);return}
    setCode(text.slice(0,MAX_CHARS));setTitle(file.name);setLanguage(languageOf(file.name)||language);setError('');
  }

  async function run(){
    if(!code.trim()||busy||blocked)return;
    setBusy(true);setError('');
    const controller=new AbortController();
    abortRef.current=controller;
    const lang=language||languageOf(title);
    const numbered=code.split('\n').length;
    let answer='';
    try{
      const s=settingsStore.get();
      for await(const chunk of streamChat({
        conversationId:crypto.randomUUID(),
        messages:[{role:'user',content:`Revue de code${title?` du fichier « ${title} »`:''}${lang?` (${lang})`:''}, ${numbered} ligne${numbered>1?'s':''} :\n\n\`\`\`${lang}\n${code}\n\`\`\``}],
        effort:'moyen',model:s.model,personalization:{tone:s.tone},mode:'review',
      },controller.signal))answer+=chunk;
      const result=parseReview(answer);
      if(!result){setError('La revue n’a pas pu être lue. Réessaie : si le problème continue, découpe ton code en plus petits morceaux.');return}
      const review=addReview({projectId,title:title.trim()||`Revue de code ${lang||''}`.trim(),language:result.language||lang,original:code,corrected:result.corrected,corrections:result.corrections,summary:result.summary});
      onCreated(review.id);
    }catch(e){
      if(!controller.signal.aborted)setError(e instanceof ChatError?e.message:'La revue a été interrompue. Réessaie dans un instant.');
    }finally{
      setBusy(false);abortRef.current=null;
      onRefreshAccess();
    }
  }

  return <section className="omr">
    <div className="omr-head">
      <div>
        <span className="omw-kicker"><ScanSearch size={13}/>Revue de code</span>
        <h1>Colle ton code, OpenMind le corrige et t’explique pourquoi.</h1>
        <p>Chaque correction est détaillée : la ligne, le problème, ce qui change, et la règle à retenir. Une revue compte pour 1 requête.</p>
      </div>
    </div>
    <div className="omr-form">
      <div className="omr-fields">
        <input value={title} onChange={e=>setTitle(e.target.value.slice(0,120))} placeholder="Nom du fichier (ex. index.php)" aria-label="Nom du fichier" onBlur={()=>{if(!language)setLanguage(languageOf(title))}}/>
        <select value={language} onChange={e=>setLanguage(e.target.value)} aria-label="Langage">
          {LANGS.map(l=><option key={l} value={l}>{l?l.toUpperCase():'Langage : automatique'}</option>)}
        </select>
        <button type="button" className="secondary" onClick={()=>fileRef.current?.click()} disabled={busy}><FileUp size={15}/>Importer un fichier</button>
        <input ref={fileRef} type="file" hidden accept=".html,.htm,.css,.js,.mjs,.jsx,.ts,.tsx,.php,.py,.java,.c,.cpp,.cs,.sql,.json,.rb,.go,.rs,.sh,.txt" onChange={e=>{loadFile(e.target.files?.[0]);e.target.value=''}}/>
      </div>
      <textarea className="omr-code" value={code} spellCheck={false} disabled={busy} aria-label="Code à corriger"
        placeholder={'Colle ton code ici…\n\n<!DOCTYPE html>\n<html>\n  <head><title>Mon site</title>\n  …'}
        onChange={e=>setCode(e.target.value.slice(0,MAX_CHARS))}
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();loadFile(e.dataTransfer.files[0])}}/>
      <div className="omr-actions">
        <small>{lines?`${lines} ligne${lines>1?'s':''} · ${code.length.toLocaleString('fr-FR')} / ${MAX_CHARS.toLocaleString('fr-FR')} caractères`:'Texte ou fichier, 60 000 caractères au maximum.'}</small>
        {busy
          ?<button className="secondary" onClick={()=>abortRef.current?.abort()}>Arrêter</button>
          :<button className="primary" onClick={run} disabled={!code.trim()||blocked}>Lancer la revue</button>}
      </div>
      {busy&&<div className="thinking omr-busy"><InfinityLoader size={32} label="Revue en cours"/>OpenMind relit ton code ligne par ligne…</div>}
      {error&&<div role="alert" className="error">{error}</div>}
      <QuotaNote access={access} nav={nav}/>
    </div>
  </section>;
}

/** Résultat d’une revue : code d’origine et code corrigé côte à côte (différences surlignées), puis chaque correction expliquée. */
export function ReviewResult({review,history,onOpen,onReviewAgain}:{review:OmReview,history:OmReview[],onOpen:(id:string)=>void,onReviewAgain:()=>void}){
  const rows=useMemo(()=>diffLines(review.original,review.corrected),[review.original,review.corrected]);
  const [focus,setFocus]=useState<number[]>([]);
  const [copied,setCopied]=useState(false);
  const diffRef=useRef<HTMLDivElement>(null);
  const changed=rows.filter(r=>r.kind!=='same').length;

  const show=(spec:string)=>{
    const lines=linesOf(spec);
    setFocus(lines);
    diffRef.current?.querySelector(`[data-line="${lines[0]}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
  };
  const copy=()=>{navigator.clipboard.writeText(review.corrected).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),1500)},()=>{})};

  return <section className="omr">
    <div className="omr-head">
      <div>
        <span className="omw-kicker"><ScanSearch size={13}/>Revue du {reviewDate(review.created)}</span>
        <h1>{review.title||'Revue de code'}</h1>
        {review.summary&&<p>{review.summary}</p>}
      </div>
      <div className="omr-head-actions">
        <button className="secondary" onClick={copy}>{copied?<Check size={15}/>:<Copy size={15}/>}{copied?'Copié':'Copier le code corrigé'}</button>
        <button className="secondary" onClick={onReviewAgain}>Revoir le code corrigé</button>
      </div>
    </div>

    {history.length>1&&<div className="omr-history" aria-label="Évolution de ce fichier">
      <span>Évolution</span>
      {history.map(h=><button key={h.id} aria-current={h.id===review.id?'true':undefined} onClick={()=>onOpen(h.id)}>
        {reviewDate(h.created)}<em>{h.corrections.length} correction{h.corrections.length>1?'s':''}</em>
      </button>)}
    </div>}

    <div className="omr-stats">
      <strong>{review.corrections.length}</strong> correction{review.corrections.length>1?'s':''} expliquée{review.corrections.length>1?'s':''} · <strong>{changed}</strong> ligne{changed>1?'s':''} modifiée{changed>1?'s':''}
    </div>

    <div className="omr-diff" ref={diffRef} role="table" aria-label="Code d’origine et code corrigé">
      <div className="omr-diff-head" role="row"><span role="columnheader">Ton code</span><span role="columnheader">Code corrigé</span></div>
      {rows.map((r,i)=><div key={i} role="row" className={`omr-row is-${r.kind} ${r.left&&focus.includes(r.left.n)?'is-focus':''}`} data-line={r.left?.n}>
        <span role="cell" className="omr-side omr-left">{r.left&&<><i>{r.left.n}</i><code>{r.left.text||' '}</code></>}</span>
        <span role="cell" className="omr-side omr-right">{r.right&&<><i>{r.right.n}</i><code>{r.right.text||' '}</code></>}</span>
      </div>)}
    </div>

    <h2 className="omr-title">Les corrections, une par une</h2>
    {!review.corrections.length?<p className="omr-empty">Aucune correction : ton code est correct. Bravo !</p>
      :<ol className="omr-list">{review.corrections.map((c,i)=><li key={i}>
        <button className="omr-lines" onClick={()=>show(c.lines)} title="Voir dans le code">{c.lines?`Ligne${/\D/.test(c.lines)?'s':''} ${c.lines}`:'Général'}</button>
        <dl>
          <dt>Problème</dt><dd>{c.problem}</dd>
          <dt>Correction</dt><dd>{c.fix}</dd>
          {c.why&&<><dt>Pourquoi</dt><dd>{c.why}</dd></>}
        </dl>
      </li>)}</ol>}
  </section>;
}
