import {useEffect, useRef, useState} from 'react';
import {AlertTriangle, Check, Copy, FlaskConical, Library, Pause, Pencil, Play, Plus, Sparkles, Trash2, Wand2, X} from 'lucide-react';
import {ConfirmModal} from '../../components/Modal';
import {backtestStrategy, deleteStrategy, generateStrategy, saveStrategy, setStrategyActive, translateStrategy, updateStrategy, useAgent, useStrategies} from '../../lib/quantx/aiAgent';
import {fmtDayYear, fmtEur, fmtNum, fmtPct, fmtPlainPct} from '../../lib/quantx/format';
import {getInstrument} from '../../lib/quantx/marketData';
import {INDICATORS, LIBRARY, OPERATORS, RISKS, TRADABLE, blankRules, describeCondition} from '../../lib/quantx/strategies';
import type {Condition, Indicator, Operator, Strategy, StrategyRules} from '../../lib/quantx/types';
import {CompareChart} from './charts';
import {Delta, Empty, Failure, Kpi, Panel, Segmented, Skeleton, tone, useAsync} from './ui';

type Nav=(path:string)=>void;
/** `id` : stratégie enregistrée en cours de modification (absent : nouvelle stratégie). */
type Draft={rules:StrategyRules,source:Strategy['source'],prompt?:string,id?:string};
const label=(t:string)=>getInstrument(t)?.label??t;
const RISK_TEXT:Record<StrategyRules['risk'],string>={prudent:'Prudent',modéré:'Modéré',agressif:'Agressif'};
export const RiskBadge=({risk}:{risk:StrategyRules['risk']})=><span className={`qx-risk ${risk}`}><i/><i/><i/>Risque {RISK_TEXT[risk].toLowerCase()}</span>;

/* ───────── Saisie : langage naturel ou génération ───────── */

const BRIEFS=['Prudente, grandes valeurs françaises','Agressive sur la tech américaine','Crypto, tendance','Dividendes et valeurs défensives','Rebonds sur le luxe'];
/** `asset` : actif choisi depuis sa fiche ; la description commence par lui. */
function Composer({onDraft,asset}:{onDraft:(d:Draft)=>void,asset:string|null}){
  const inst=asset&&TRADABLE.includes(asset)?getInstrument(asset):undefined;
  const [text,setText]=useState(inst?`Sur ${inst.name} (${inst.label}) : `:'');
  const field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(inst){const el=field.current;el?.focus();el?.setSelectionRange(el.value.length,el.value.length)}},[]);
  const [brief,setBrief]=useState('');
  const [busy,setBusy]=useState<'traduire'|'générer'|null>(null);
  const [error,setError]=useState<{message:string,kind:'traduire'|'générer',input:string}|null>(null);
  const ctrl=useRef<AbortController|null>(null);
  useEffect(()=>()=>ctrl.current?.abort(),[]);
  const run=async(kind:'traduire'|'générer')=>{
    const input=kind==='traduire'?text.trim():brief.trim();
    if(!input||busy)return;
    ctrl.current=new AbortController();setBusy(kind);setError(null);
    try{
      const rules=kind==='traduire'?await translateStrategy(input,ctrl.current.signal):await generateStrategy(input,ctrl.current.signal);
      onDraft({rules,source:'ia',prompt:input});
    }catch(e){if((e as Error).name!=='AbortError')setError({message:(e as Error).message,kind,input})}
    finally{setBusy(null)}
  };
  const manual=()=>{setError(null);onDraft({rules:blankRules(asset),source:'locale',prompt:text.trim()||undefined})};
  return <Panel id="qx-compose" title="Nouvelle stratégie" kicker="Langage naturel → règles" className="qx-compose">
    <label className="qx-field">
      <span>Décris ta stratégie</span>
      <textarea ref={field} value={text} onChange={e=>setText(e.target.value)} rows={4} maxLength={1500}
        placeholder="Ex. : J’achète Nvidia et Microsoft quand le RSI passe sous 30 et que le cours reste au-dessus de sa moyenne 200 jours. Je revends au-dessus de 70, stop-loss à 5 %, 15 % du capital par position."/>
    </label>
    <div className="qx-compose-actions">
      <button className="qx-btn primary" disabled={!text.trim()||!!busy} onClick={()=>run('traduire')}>{busy==='traduire'?<span className="qx-spinner" aria-hidden="true"/>:<Wand2 size={15}/>}Traduire en règles</button>
      {busy&&<button className="qx-btn" onClick={()=>ctrl.current?.abort()}>Annuler</button>}
      {!busy&&<button className="qx-link" onClick={manual}><Pencil size={13}/>Écrire les règles à la main</button>}
    </div>
    {error&&<div className="qx-answer-error" role="alert">
      <span><AlertTriangle size={14}/> {error.message}</span>
      <span className="qx-inline-actions"><button className="qx-btn" onClick={()=>run(error.kind)}>Réessayer</button><button className="qx-btn primary" onClick={manual}><Pencil size={14}/>Saisir à la main</button></span>
    </div>}
    <div className="qx-divider"><span>ou</span></div>
    <label className="qx-field">
      <span>Générer avec l’IA</span>
      <div className="qx-inline">
        <input value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Consigne : prudente, agressive, secteur…" maxLength={200} onKeyDown={e=>{if(e.key==='Enter')run('générer')}}/>
        <button className="qx-btn" disabled={!brief.trim()||!!busy} onClick={()=>run('générer')}>{busy==='générer'?<span className="qx-spinner" aria-hidden="true"/>:<Sparkles size={15}/>}Générer</button>
      </div>
    </label>
    <div className="qx-suggest">{BRIEFS.map(b=><button key={b} onClick={()=>setBrief(b)}>{b}</button>)}</div>
  </Panel>;
}

/* ───────── Règles modifiables ───────── */

function ConditionList({title,conds,onChange,hint}:{title:string,conds:Condition[],onChange:(c:Condition[])=>void,hint:string}){
  const set=(i:number,patch:Partial<Condition>)=>onChange(conds.map((c,k)=>k===i?{...c,...patch}:c));
  return <div className="qx-rule-block">
    <h3>{title}</h3>
    {!conds.length&&<p className="qx-muted">{hint}</p>}
    {conds.map((c,i)=><div key={i} className="qx-cond">
      <select value={c.indicator} onChange={e=>set(i,{indicator:e.target.value as Indicator})} aria-label="Indicateur">
        {(Object.keys(INDICATORS) as Indicator[]).map(k=><option key={k} value={k}>{INDICATORS[k].label}</option>)}
      </select>
      <select value={c.op} onChange={e=>set(i,{op:e.target.value as Operator})} aria-label="Comparaison">{(Object.keys(OPERATORS) as Operator[]).map(k=><option key={k} value={k}>{OPERATORS[k].label}</option>)}</select>
      <span className="qx-num-input"><input type="number" step={c.indicator==='rsi'?1:.5} value={c.value} onChange={e=>set(i,{value:Number(e.target.value)})} aria-label="Seuil"/>{INDICATORS[c.indicator].unit&&<em>%</em>}</span>
      <button className="qx-icon-btn subtle" aria-label="Supprimer la condition" onClick={()=>onChange(conds.filter((_,k)=>k!==i))}><X size={14}/></button>
      <small>{INDICATORS[c.indicator].help}</small>
    </div>)}
    {conds.length<4&&<button className="qx-link" onClick={()=>onChange([...conds,{indicator:'rsi',op:'<',value:30}])}><Plus size={13}/>Ajouter une condition</button>}
  </div>;
}

function NumberRule({label,value,onChange,suffix,help,min,max}:{label:string,value:number,onChange:(n:number)=>void,suffix:string,help:string,min:number,max:number}){
  return <label className="qx-rule-num"><span>{label}</span><span className="qx-num-input"><input type="number" min={min} max={max} step={.5} value={value} onChange={e=>onChange(Math.min(max,Math.max(min,Number(e.target.value)||0)))}/><em>{suffix}</em></span><small>{help}</small></label>;
}

function RulesEditor({draft,onCancel,onValidate}:{draft:Draft,onCancel:()=>void,onValidate:(r:StrategyRules)=>void}){
  const [r,setR]=useState(draft.rules);
  useEffect(()=>setR(draft.rules),[draft]);
  const patch=(p:Partial<StrategyRules>)=>setR(x=>({...x,...p}));
  const [adding,setAdding]=useState('');
  const invalid=!r.assets.length?'Ajoute au moins un actif.':!r.entry.length?'Ajoute au moins une condition d’entrée.':'';
  return <Panel id="qx-rules" title="Règles de la stratégie" kicker={draft.source==='ia'?'Traduites par l’IA · vérifie-les, modifie-les':draft.source==='bibliothèque'?'Modèle de la bibliothèque · modifiable':'Saisie manuelle'} className="qx-rules"
    actions={<><button className="qx-btn" onClick={onCancel}>Annuler</button><button className="qx-btn primary" disabled={!!invalid} onClick={()=>onValidate(r)}><Check size={15}/>Valider</button></>}>
    <div className="qx-rules-grid">
      <div className="qx-rule-block wide">
        <label className="qx-field"><span>Nom</span><input value={r.name} onChange={e=>patch({name:e.target.value})} maxLength={60}/></label>
        {r.summary&&<p className="qx-muted">{r.summary}</p>}
      </div>
      <div className="qx-rule-block">
        <h3>Actifs</h3>
        <div className="qx-chips">{r.assets.map(a=><span key={a} className="qx-chip on">{label(a)}<button aria-label={`Retirer ${label(a)}`} onClick={()=>patch({assets:r.assets.filter(x=>x!==a)})}><X size={12}/></button></span>)}</div>
        {r.assets.length<6&&<div className="qx-inline">
          <select value={adding} onChange={e=>setAdding(e.target.value)} aria-label="Actif à ajouter"><option value="">Ajouter un actif…</option>{TRADABLE.filter(t=>!r.assets.includes(t)).map(t=><option key={t} value={t}>{label(t)} · {getInstrument(t)?.name}</option>)}</select>
          <button className="qx-icon-btn" disabled={!adding} aria-label="Ajouter l’actif" onClick={()=>{patch({assets:[...r.assets,adding]});setAdding('')}}><Plus size={15}/></button>
        </div>}
      </div>
      <ConditionList title="Conditions d’entrée (toutes requises)" conds={r.entry} onChange={entry=>patch({entry})} hint="Aucune condition : la stratégie n’achètera jamais."/>
      <ConditionList title="Conditions de sortie (toutes requises)" conds={r.exit} onChange={exit=>patch({exit})} hint="Aucune condition : sortie uniquement par stop-loss ou take-profit."/>
      <div className="qx-rule-block">
        <h3>Gestion du risque</h3>
        <div className="qx-rule-nums">
          <NumberRule label="Stop-loss" value={r.stopLoss} onChange={stopLoss=>patch({stopLoss})} suffix="%" min={0} max={50} help="Vente si la perte atteint ce seuil. 0 = aucun."/>
          <NumberRule label="Take-profit" value={r.takeProfit} onChange={takeProfit=>patch({takeProfit})} suffix="%" min={0} max={200} help="Vente si le gain atteint ce seuil. 0 = aucun."/>
          <NumberRule label="Taille de position" value={r.positionSize} onChange={positionSize=>patch({positionSize})} suffix="%" min={1} max={50} help="Part du capital engagée à chaque achat."/>
        </div>
        <div className="qx-risk-pick"><span>Niveau de risque</span><Segmented small label="Niveau de risque" value={r.risk} onChange={risk=>patch({risk})} options={RISKS.map(k=>({id:k,label:RISK_TEXT[k]}))}/></div>
      </div>
    </div>
    {r.notes&&<p className="qx-ai-note"><Sparkles size={13}/>{r.notes}</p>}
    {invalid&&<p className="qx-muted" role="status">{invalid}</p>}
  </Panel>;
}

/* ───────── Résultat du backtest ───────── */

function BacktestPanel({strategy,onEdit,onDuplicate,onToggle,onDelete}:{strategy:Strategy,onEdit:()=>void,onDuplicate:()=>void,onToggle:()=>void,onDelete?:()=>void}){
  const {data,error,loading,retry}=useAsync(()=>backtestStrategy(strategy),[strategy.entry,strategy.exit,strategy.assets,strategy.stopLoss,strategy.takeProfit,strategy.positionSize]);
  return <Panel id="qx-backtest" title={<>{strategy.name}{strategy.active&&<span className="qx-live-tag"><i/>Active</span>}</>} kicker={<>Backtest sur 6 mois · bougies d’une heure · capital {fmtEur(10_000,0)}</>} className="qx-backtest"
    actions={<>{onDelete&&<button className="qx-icon-btn subtle" aria-label="Supprimer la stratégie" onClick={onDelete}><Trash2 size={15}/></button>}<button className="qx-btn" onClick={onDuplicate}><Copy size={14}/>Dupliquer</button><button className="qx-btn" onClick={onEdit}><Pencil size={14}/>Modifier</button>
      {strategy.active?<button className="qx-btn" onClick={onToggle}><Pause size={14}/>Mettre en pause</button>:<button className="qx-btn primary" onClick={onToggle}><Play size={14}/>Activer dans l’agent</button>}</>}>
    <div className="qx-rules-summary">
      <RiskBadge risk={strategy.risk}/>
      <span><b>Actifs</b> {strategy.assets.map(label).join(', ')}</span>
      <span><b>Entrée</b> {strategy.entry.map(describeCondition).join(' et ')}</span>
      <span><b>Sortie</b> {[...strategy.exit.map(describeCondition),strategy.stopLoss?`stop-loss ${fmtNum(strategy.stopLoss,1)} %`:'',strategy.takeProfit?`take-profit ${fmtNum(strategy.takeProfit,1)} %`:''].filter(Boolean).join(' · ')||'—'}</span>
      <span><b>Taille</b> {fmtNum(strategy.positionSize,1)} % par position</span>
    </div>
    {loading?<div className="qx-kpis"><Skeleton rows={2} height={26}/><Skeleton rows={2} height={26}/></div>
    :error||!data?<Failure message={error||'Backtest indisponible.'} onRetry={retry}/>
    :<>
      <div className="qx-kpis">
        <Kpi label="Performance" value={<Delta value={data.returnPct}>{fmtPct(data.returnPct,1)}</Delta>} sub={fmtEur(10_000*(1+data.returnPct/100),0)}/>
        <Kpi label={data.benchmark} value={<Delta value={data.benchmarkPct}>{fmtPct(data.benchmarkPct,1)}</Delta>} sub={<span className={tone(data.returnPct-data.benchmarkPct)}>{data.returnPct>=data.benchmarkPct?'Fait mieux':'Fait moins bien'} de {fmtNum(Math.abs(data.returnPct-data.benchmarkPct),1)} pt</span>}/>
        <Kpi label="Trades clôturés" value={data.trades}/>
        <Kpi label="Taux de réussite" value={data.trades?fmtPlainPct(data.winRate,0):'—'}/>
        <Kpi label="Perte max." value={data.maxDrawdown>=.05?<span className="down">−{fmtPlainPct(data.maxDrawdown,1)}</span>:fmtPlainPct(0,1)} sub="Pire recul depuis un sommet"/>
      </div>
      <CompareChart points={data.curve} labels={['Stratégie',data.benchmark]} format={n=>fmtEur(n,0)} intraday={false}/>
      <p className="qx-muted small">Stratégie testée sur des cours fictifs par le moteur de l’agent, frais de 0,1 % par ordre inclus. Un résultat passé ne préjuge pas des résultats futurs.</p>
    </>}
  </Panel>;
}

/* ───────── Bibliothèque et stratégies enregistrées ───────── */

function LibraryCard({s,onOpen}:{s:Strategy,onOpen:()=>void}){
  const {data}=useAsync(()=>backtestStrategy(s),[s]);
  return <article className="qx-lib-card">
    <header><h3>{s.name}</h3><RiskBadge risk={s.risk}/></header>
    <p>{s.summary}</p>
    <div className="qx-lib-assets">{s.assets.map(a=><span key={a} className="qx-tag">{label(a)}</span>)}</div>
    <footer>
      <div><span className="qx-muted small">Backtest 6 mois</span>{data?<Delta value={data.returnPct}>{fmtPct(data.returnPct,1)}</Delta>:<span className="qx-skel-inline"/>}</div>
      <button className="qx-btn" onClick={onOpen}>Voir les règles</button>
    </footer>
  </article>;
}

export function StrategiesView({nav,asset}:{nav:Nav,asset:string|null}){
  const saved=useStrategies(),agent=useAgent();
  const [draft,setDraft]=useState<Draft|null>(null);
  const [current,setCurrent]=useState<Strategy|null>(null);
  const [notice,setNotice]=useState('');
  const [confirm,setConfirm]=useState<Strategy|null>(null);
  const top=useRef<HTMLDivElement>(null);
  // Défile seulement la zone QuantX (scrollIntoView ferait aussi glisser la barre du haut).
  const focus=()=>requestAnimationFrame(()=>{
    const el=top.current,box=el?.closest('.qx-scroll');
    if(el&&box)box.scrollBy({top:el.getBoundingClientRect().top-box.getBoundingClientRect().top-12,behavior:'smooth'});
  });
  const openDraft=(d:Draft)=>{setDraft(d);setCurrent(null);setNotice('');focus()};
  const validate=(rules:StrategyRules)=>{const s=(draft!.id&&updateStrategy(draft!.id,rules))||saveStrategy(rules,draft!.source==='bibliothèque'?'locale':draft!.source,draft!.prompt);setDraft(null);setCurrent(s);focus()};
  const toggle=(s:Strategy)=>{const next=setStrategyActive(s,!s.active);setCurrent(next);setNotice(next.active?agent.status==='actif'?`« ${next.name} » est active : l’agent l’applique dès la prochaine bougie d’une heure.`:`« ${next.name} » est active. Démarre l’agent pour qu’il l’applique.`:`« ${next.name} » est en pause : plus de nouvelle entrée, ses positions ouvertes restent gérées.`)};
  return <div className="qx-grid strategies">
    <div className="qx-col-main">
      <Composer key={asset??''} onDraft={openDraft} asset={asset}/>
    </div>
    <div className="qx-col-side">
      <Panel id="qx-saved" title="Mes stratégies" kicker={saved.length?`${saved.length} enregistrée${saved.length>1?'s':''}`:undefined} className="qx-saved">
        {!saved.length?<Empty icon={<FlaskConical size={18}/>} title="Aucune stratégie enregistrée" text="Décris une stratégie, valide ses règles : elle apparaîtra ici avec son backtest."/>
        :<ul className="qx-saved-list">{saved.map(s=><li key={s.id} className={current?.id===s.id?'active':''}>
          <button onClick={()=>{setCurrent(s);setDraft(null);setNotice('');focus()}}>
            <b>{s.name}</b>
            <span>{s.assets.map(label).join(', ')} · {fmtDayYear(s.created)}</span>
          </button>
          <button className={`qx-state-toggle ${s.active?'on':''}`} aria-pressed={!!s.active} title={s.active?'Mettre en pause':'Activer dans l’agent'} onClick={()=>toggle(s)}>{s.active?<><i/>Active</>:'En pause'}</button>
        </li>)}</ul>}
      </Panel>
    </div>
    <div className="qx-col-full" ref={top}>
      {draft&&<RulesEditor draft={draft} onCancel={()=>setDraft(null)} onValidate={validate}/>}
      {notice&&<p className="qx-notice" role="status">{notice} <button className="qx-link" onClick={()=>nav('/quantx/agent')}>Voir l’agent</button></p>}
      {current&&!draft&&<BacktestPanel key={current.id} strategy={saved.find(s=>s.id===current.id)??current}
        onEdit={()=>openDraft({rules:current,source:current.source,id:current.source==='bibliothèque'?undefined:current.id})}
        onDuplicate={()=>{const copy=saveStrategy({...current,name:`${current.name.slice(0,52)} (copie)`},'locale',current.prompt);setCurrent(copy);focus()}}
        onToggle={()=>toggle(saved.find(s=>s.id===current.id)??current)}
        onDelete={current.source==='bibliothèque'?undefined:()=>setConfirm(current)}/>}
    </div>
    <div className="qx-col-full">
      <Panel id="qx-library" title={<><Library size={15}/>Bibliothèque</>} kicker="Stratégies prêtes à l’emploi">
        <div className="qx-lib-grid">{LIBRARY.map(s=><LibraryCard key={s.id} s={s} onOpen={()=>{setCurrent(s);setDraft(null);setNotice('');focus()}}/>)}</div>
      </Panel>
    </div>
    {confirm&&<ConfirmModal danger title="Supprimer cette stratégie ?" body={`« ${confirm.name} » sera retirée de tes stratégies et l’agent ne l’appliquera plus. Les positions qu’elle a ouvertes restent dans ton portefeuille : tu peux les vendre depuis l’onglet Portefeuille.`}
      confirm="Supprimer" onConfirm={()=>{deleteStrategy(confirm.id);setCurrent(null)}} onClose={()=>setConfirm(null)}/>}
  </div>;
}
