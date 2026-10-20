import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {ArrowLeft, ArrowUp, ChevronDown, FlaskConical, Newspaper, Plus, Sparkles, Square, Star, X} from 'lucide-react';
import {MessageMarkdown} from '../../components/MessageMarkdown';
import {askAI, cachedExplanation, saveExplanation} from '../../lib/quantx/aiAgent';
import {fmtCompact, fmtDayTime, fmtEur, fmtMoney, fmtNum, fmtPct, fmtQty, fmtRelative} from '../../lib/quantx/format';
import {rsi, sma} from '../../lib/quantx/indicators';
import {roundQty} from '../../lib/quantx/ledger';
import {currentQuotes, getHistory, getInstrument, getKeyFigures, instruments, marketStatuses, movers, tapeTickers, toggleWatch, useQuotes, useWatchlist} from '../../lib/quantx/marketData';
import {getNews} from '../../lib/quantx/news';
import {placeOrder, usePortfolio} from '../../lib/quantx/portfolio';
import type {Instrument, NewsItem, Quote, Range} from '../../lib/quantx/types';
import {PriceChart, Sparkline} from './charts';
import {nextLabel, phaseLabel} from './QuantXHeader';
import {Delta, Empty, Failure, Flash, Panel, Segmented, Skeleton, tone, useAsync, useNow} from './ui';

/** Cotation affichée selon l’actif : points pour un indice, 4 décimales pour le change, devise sinon. */
export function fmtQuote(inst:Instrument,n:number){
  return inst.kind==='indice'||inst.ticker==='EURUSD'?fmtNum(n,inst.decimals):fmtMoney(n,inst.currency,inst.decimals);
}
const inst=(t:string)=>getInstrument(t)!;
type Nav=(path:string)=>void;
export const assetPath=(t:string)=>`/quantx/actif/${encodeURIComponent(t)}`;

/* ───────── Bandeau défilant ───────── */

export function TickerTape({nav}:{nav:Nav}){
  const quotes=useQuotes(),list=tapeTickers().map(t=>quotes[t]).filter(Boolean);
  if(!list.length)return <div className="qx-tape is-loading" aria-hidden="true"><Skeleton rows={1} height={14}/></div>;
  const items=(hidden:boolean)=>list.map(q=><button key={q.ticker} className="qx-tape-item" tabIndex={hidden?-1:0} aria-hidden={hidden||undefined} onClick={()=>nav(assetPath(q.ticker))}>
    <b>{inst(q.ticker).label}</b><Flash value={q.price} className="num">{fmtQuote(inst(q.ticker),q.price)}</Flash><Delta value={q.changePct}/>
  </button>);
  return <div className="qx-tape" aria-label="Indices, change et cryptos">
    <div className="qx-tape-track">{items(false)}{items(true)}</div>
  </div>;
}

/* ───────── Watchlist ───────── */

type SortKey='ticker'|'price'|'change';
function useSparklines(tickers:string[]){
  const [lines,setLines]=useState<Record<string,number[]>>({});
  const key=tickers.join(',');
  // Séries de la séance rechargées quand la liste change, puis chaque minute.
  useEffect(()=>{
    let live=true;
    const list=key?key.split(','):[];
    const load=()=>Promise.all(list.map(t=>getHistory(t,'1J').then(h=>[t,h.candles.slice(h.lookback).map(c=>c.c)] as const))).then(r=>{if(live)setLines(Object.fromEntries(r))});
    load();
    const id=setInterval(load,60_000);
    return()=>{live=false;clearInterval(id)};
  },[key]);
  return lines;
}

export function Watchlist({nav}:{nav:Nav}){
  const quotes=useQuotes(),watch=useWatchlist(),lines=useSparklines(watch);
  const [sort,setSort]=useState<{key:SortKey,dir:1|-1}>({key:'change',dir:-1});
  const [adding,setAdding]=useState('');
  const available=instruments().filter(i=>!watch.includes(i.ticker));
  const ready=Object.keys(quotes).length>0;
  const rows=watch.map(t=>quotes[t]).filter(Boolean).sort((a,b)=>{
    const v=sort.key==='ticker'?a.ticker.localeCompare(b.ticker):sort.key==='price'?a.price-b.price:a.changePct-b.changePct;
    return v*sort.dir;
  });
  const th=(key:SortKey,label:string,cls='')=><th className={cls} aria-sort={sort.key===key?(sort.dir===1?'ascending':'descending'):'none'}>
    <button onClick={()=>setSort(s=>({key,dir:s.key===key?(s.dir===1?-1:1):key==='ticker'?1:-1}))}>{label}{sort.key===key&&<span aria-hidden="true">{sort.dir===1?' ↑':' ↓'}</span>}</button>
  </th>;
  const add=(e:FormEvent)=>{e.preventDefault();if(adding){toggleWatch(adding);setAdding('')}};
  return <Panel id="qx-watch" title="Watchlist" kicker={`${watch.length} actif${watch.length>1?'s':''}`} className="qx-watchlist"
    actions={<form className="qx-add" onSubmit={add}>
      <select value={adding} onChange={e=>setAdding(e.target.value)} aria-label="Actif à ajouter">
        <option value="">Ajouter un actif…</option>
        {available.map(i=><option key={i.ticker} value={i.ticker}>{i.label} · {i.name}</option>)}
      </select>
      <button className="qx-icon-btn" type="submit" disabled={!adding} aria-label="Ajouter à la watchlist"><Plus size={15}/></button>
    </form>}>
    {!ready?<Skeleton rows={6} height={22}/>
    :!rows.length?<Empty icon={<Star size={18}/>} title="Ta watchlist est vide" text="Ajoute les actifs que tu veux suivre avec le menu ci-dessus."/>
    :<div className="qx-table-wrap"><table className="qx-table">
      <thead><tr>{th('ticker','Actif')}{th('price','Prix','r')}{th('change','Var. jour','r')}<th className="r hide-sm">Séance</th><th><span className="sr-only">Retirer</span></th></tr></thead>
      <tbody>{rows.map(q=>{const i=inst(q.ticker);return <tr key={q.ticker} className="qx-row" onClick={()=>nav(assetPath(q.ticker))}>
        <td><button className="qx-asset" onClick={e=>{e.stopPropagation();nav(assetPath(q.ticker))}}><b>{i.label}</b><span>{i.name}</span></button></td>
        <td className="r num"><Flash value={q.price}>{fmtQuote(i,q.price)}</Flash></td>
        <td className="r"><Delta value={q.changePct}/></td>
        <td className="r hide-sm">{lines[q.ticker]?<Sparkline values={[...lines[q.ticker],q.price]} tone={tone(q.changePct)}/>:<span className="qx-spark-wait"/>}</td>
        <td className="r"><button className="qx-icon-btn subtle" aria-label={`Retirer ${i.label} de la watchlist`} onClick={e=>{e.stopPropagation();toggleWatch(q.ticker)}}><X size={14}/></button></td>
      </tr>})}</tbody>
    </table></div>}
  </Panel>;
}

/* ───────── Hausses / baisses ───────── */

export function Movers({nav}:{nav:Nav}){
  const quotes=useQuotes(),ready=Object.keys(quotes).length>0;
  const {up,down}=useMemo(()=>movers(quotes),[quotes]);
  const list=(title:string,rows:Quote[],dir:'up'|'down')=><div className="qx-movers-col">
    <h3 className={dir}>{title}</h3>
    {!ready?<Skeleton rows={5}/>:!rows.length?<p className="qx-muted">{dir==='up'?'Aucune valeur en hausse pour l’instant.':'Aucune valeur en baisse pour l’instant.'}</p>
    :<ol>{rows.map(q=>{const i=inst(q.ticker);return <li key={q.ticker}><button onClick={()=>nav(assetPath(q.ticker))}>
      <span className="qx-asset"><b>{i.label}</b><span>{i.name}</span></span><span className="num">{fmtQuote(i,q.price)}</span><Delta value={q.changePct}/>
    </button></li>})}</ol>}
  </div>;
  return <Panel id="qx-movers" title="Top hausses / Top baisses" kicker="Actions et cryptos · séance du jour" className="qx-movers">
    <div className="qx-movers-grid">{list('Hausses',up,'up')}{list('Baisses',down,'down')}</div>
  </Panel>;
}

/* ───────── Actualités ───────── */

const IMPACT={faible:'Impact faible',moyen:'Impact moyen',fort:'Impact fort'};

/** Explication d’une dépêche par l’IA : demandée à la première ouverture, puis relue depuis le cache. */
function Explanation({item}:{item:NewsItem}){
  const [state,setState]=useState<{text:string,busy:boolean,error?:string}>(()=>({text:cachedExplanation(item.id)??'',busy:false}));
  const abort=useRef<AbortController|null>(null);
  const run=async()=>{
    abort.current?.abort();
    const ctrl=new AbortController();abort.current=ctrl;
    setState({text:'',busy:true});
    const quotes=currentQuotes(),moves=(at:'pub'|'now')=>item.tickers.map(t=>{const v=at==='pub'?item.moves[t]:quotes[t]?.changePct;return v===undefined?null:`${inst(t).label} (${inst(t).name}) ${fmtPct(v)}`}).filter(Boolean).join(' ; ');
    const ctx=[`Dépêche FICTIVE générée par la simulation QuantX : « ${item.title} ».`,`Source fictive : ${item.source}. Impact estimé : ${item.impact}. Publiée le ${fmtDayTime(item.at)}.`,
      `Variation du jour au moment de la publication : ${moves('pub')}.`,`Variation du jour maintenant : ${moves('now')}.`].join('\n');
    try{
      let text='';
      for await(const chunk of askAI('Explique en 3 à 5 phrases pourquoi ce type de nouvelle peut faire bouger ces actifs, et ce qu’il faudrait surveiller. N’utilise que les chiffres du contexte.',ctx,ctrl.signal)){text+=chunk;setState({text,busy:true})}
      saveExplanation(item.id,text);
      setState({text,busy:false});
    }catch(e){
      if((e as Error).name==='AbortError'){setState(s=>({...s,busy:false}));return}
      setState({text:'',busy:false,error:(e as Error).message});
    }
  };
  useEffect(()=>{if(!state.text)run();return()=>abort.current?.abort()},[]);
  return <div className="qx-explain" aria-live="polite">
    {state.error?<div className="qx-answer-error" role="alert"><span>{state.error}</span><button className="qx-btn" onClick={run}>Réessayer</button></div>
    :state.text?<MessageMarkdown text={state.text} streaming={state.busy}/>
    :<p className="qx-thinking">Explication en cours…</p>}
  </div>;
}

function NewsRow({item,fresh,nav}:{item:NewsItem,fresh:boolean,nav:Nav}){
  const now=useNow(30_000);
  const [open,setOpen]=useState(false);
  return <li className={`qx-news ${fresh?'is-new':''}`}>
    <div className="qx-news-meta"><span className={`qx-impact ${item.impact}`}><i/><i/><i/>{IMPACT[item.impact]}</span><span><span className="qx-fake" title="Dépêche inventée par la simulation : elle ne rapporte aucun fait réel">Fictif</span>{item.source} · <time dateTime={new Date(item.at).toISOString()}>{fmtRelative(item.at,now)}</time></span></div>
    <h3>{item.title}</h3>
    <div className="qx-news-tickers">{item.tickers.map(t=><button key={t} title="Variation du jour au moment de la dépêche" onClick={()=>nav(assetPath(t))}><b>{inst(t).label}</b><Delta value={item.moves[t]}/></button>)}</div>
    <button className="qx-explain-toggle" aria-expanded={open} onClick={()=>setOpen(o=>!o)}><Sparkles size={13}/>Explication IA<ChevronDown size={14} className={open?'open':''}/></button>
    {open&&<Explanation item={item}/>}
  </li>;
}

export function NewsFeed({nav,ticker,limit=30,compact}:{nav:Nav,ticker?:string,limit?:number,compact?:boolean}){
  const watch=useWatchlist();
  const [filter,setFilter]=useState<'tout'|'watchlist'|'fort'>('tout');
  const [tickTime,setTickTime]=useState(0);
  const {data,error,loading,retry}=useAsync(()=>getNews({limit,ticker}),[ticker,limit,tickTime]);
  const [items,setItems]=useState<NewsItem[]>([]);
  const seen=useRef<Set<string>|null>(null);
  const [fresh,setFresh]=useState<Set<string>>(new Set());
  useEffect(()=>{const id=setInterval(()=>setTickTime(Date.now()),20_000);return()=>clearInterval(id)},[]);
  useEffect(()=>{
    if(!data)return;
    // Les dépêches arrivées pendant que la page est ouverte apparaissent avec une animation.
    if(seen.current)setFresh(new Set(data.filter(n=>!seen.current!.has(n.id)).map(n=>n.id)));
    seen.current=new Set(data.map(n=>n.id));
    setItems(data);
  },[data]);
  const shown=items.filter(n=>filter==='tout'||(filter==='fort'?n.impact==='fort':n.tickers.some(t=>watch.includes(t))));
  return <Panel id={ticker?'qx-news-asset':'qx-news'} title={ticker?'Actualités liées':'Fil d’actualités'} kicker="Dépêches simulées" className={`qx-newsfeed ${compact?'compact':''}`}
    actions={!ticker&&<Segmented small label="Filtrer les actualités" value={filter} onChange={setFilter} options={[{id:'tout',label:'Tout'},{id:'watchlist',label:'Ma watchlist'},{id:'fort',label:'Fort impact'}]}/>}>
    {loading&&!items.length?<Skeleton rows={7} height={16}/>
    :error&&!items.length?<Failure message={error} onRetry={retry}/>
    :!shown.length?<Empty icon={<Newspaper size={18}/>} title={ticker?'Aucune actualité récente sur cet actif':filter==='watchlist'?'Rien sur ta watchlist pour l’instant':'Aucune dépêche à fort impact'}
      text={ticker?'Les dépêches qui le citent apparaîtront ici.':'Élargis le filtre pour voir tout le fil.'} action={!ticker&&filter!=='tout'?<button className="qx-btn" onClick={()=>setFilter('tout')}>Voir tout le fil</button>:undefined}/>
    :<ul className="qx-news-list">{shown.map(n=><NewsRow key={n.id} item={n} fresh={fresh.has(n.id)} nav={nav}/>)}</ul>}
  </Panel>;
}

/* ───────── Fiche d’un actif ───────── */

const RANGES:Range[]=['1J','1S','1M','6M','1A'];
function ChartPanel({ticker,quote}:{ticker:string,quote?:Quote}){
  const i=inst(ticker);
  const [range,setRange]=useState<Range>('1J');
  const [mode,setMode]=useState<'ligne'|'bougies'>('ligne');
  const [ma,setMa]=useState(true);
  const [stamp,setStamp]=useState(0);
  // Graphique rafraîchi toutes les 30 s sur la séance (les autres périodes bougent peu).
  useEffect(()=>{if(range!=='1J')return;const id=setInterval(()=>setStamp(Date.now()),30_000);return()=>clearInterval(id)},[range]);
  const {data,error,loading,retry}=useAsync(()=>getHistory(ticker,range),[ticker,range,stamp]);
  const perf=data?.candles.length?((quote?.price??data.candles.at(-1)!.c)/(range==='1J'&&quote?quote.prevClose:data.candles[data.lookback].o)-1)*100:null;
  return <Panel id="qx-chart" className="qx-chart-panel" title={<>Graphique {perf!==null&&<Delta value={perf}/>}</>}
    actions={<>
      <Segmented small label="Période" value={range} onChange={setRange} options={RANGES}/>
      <Segmented small label="Type de graphique" value={mode} onChange={setMode} options={[{id:'ligne',label:'Ligne'},{id:'bougies',label:'Bougies'}]}/>
      <button className={`qx-chip ${ma?'on':''}`} aria-pressed={ma} onClick={()=>setMa(m=>!m)}><i className="ma50"/><i className="ma200"/>MM 50/200</button>
    </>}>
    {loading&&!data?<div className="qx-chart-skeleton"><Skeleton rows={1} height={250}/><Skeleton rows={1} height={70}/></div>
    :error?<Failure message={error} onRetry={retry}/>
    :data&&<PriceChart candles={quote&&data.intraday&&data.candles.length?[...data.candles.slice(0,-1),{...data.candles.at(-1)!,c:quote.price,h:Math.max(data.candles.at(-1)!.h,quote.price),l:Math.min(data.candles.at(-1)!.l,quote.price)}]:data.candles}
      lookback={data.lookback} intraday={data.intraday} mode={mode} showMA={ma} reference={range==='1J'&&quote&&i.market!=='crypto'?quote.prevClose:undefined} format={n=>fmtQuote(i,n)} label={`Cours de ${i.name}`}/>}
    {ma&&<p className="qx-chart-note"><i className="ma50"/>MM50 <i className="ma200"/>MM200 · moyennes mobiles calculées sur les bougies de la période ({range==='1J'||range==='1S'?'intrajournalières':'quotidiennes'}).</p>}
  </Panel>;
}

function KeyFigures({ticker,quote}:{ticker:string,quote?:Quote}){
  const i=inst(ticker);
  const {data,error,loading,retry}=useAsync(()=>getKeyFigures(ticker),[ticker]);
  const rows:[string,string][]=quote?[
    ['Ouverture',fmtQuote(i,quote.open)],['Clôture veille',fmtQuote(i,quote.prevClose)],
    ['Plus haut du jour',fmtQuote(i,quote.high)],['Plus bas du jour',fmtQuote(i,quote.low)],
    ...(quote.volume>0?[['Volume',fmtCompact(quote.volume)] as [string,string]]:[]),
    ...(data?[
      ...(data.avgVolume>0?[['Volume moyen 30 j',fmtCompact(data.avgVolume)] as [string,string]]:[]),
      ['Plus haut 52 sem.',fmtQuote(i,data.high52)],['Plus bas 52 sem.',fmtQuote(i,data.low52)],['Performance 1 an',fmtPct(data.perf1y,1)],
    ] as [string,string][]:[]),
    ...(i.cap?[['Capitalisation',`${fmtNum(i.cap,0)} Md${i.currency==='EUR'?' €':' $'}`] as [string,string]]:[]),
    ...(i.pe?[['PER',fmtNum(i.pe,1)] as [string,string]]:[]),
    ...(i.dividend!==undefined?[['Rendement',`${fmtNum(i.dividend,i.dividend<.1?2:1)} %`] as [string,string]]:[]),
  ]:[];
  return <Panel id="qx-figures" title="Chiffres clés" kicker={i.sector}>
    {!quote||(loading&&!data)?<Skeleton rows={8}/>:error?<Failure message={error} onRetry={retry}/>
    :<dl className="qx-figures">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl>}
    <p className="qx-desc">{i.description}</p>
  </Panel>;
}

function OrderTicket({ticker,quote}:{ticker:string,quote?:Quote}){
  const i=inst(ticker),pf=usePortfolio();
  const tradable=i.kind==='action'||i.kind==='crypto';
  const [qty,setQty]=useState('1');
  const [msg,setMsg]=useState<{ok:boolean,text:string}|null>(null);
  const held=pf.positions.filter(p=>p.ticker===ticker&&p.source==='manuel').reduce((n,p)=>n+p.qty,0);
  const n=roundQty(ticker,Number(qty.replace(',','.'))||0);
  const fx=useQuotes().EURUSD?.price??1;
  const amount=quote?quote.price*n/(i.currency==='USD'?fx:1):0;
  const send=async(side:'achat'|'vente')=>{
    try{const t=await placeOrder({ticker,side,qty:n,source:'manuel'});setMsg({ok:true,text:`${side==='achat'?'Achat':'Vente'} de ${fmtQty(t.qty)} ${i.label} à ${fmtQuote(i,t.price)} enregistré.`})}
    catch(e){setMsg({ok:false,text:(e as Error).message})}
  };
  if(!tradable)return null;
  return <Panel id="qx-order" title="Ordre fictif" kicker="Argent démo">
    <div className="qx-order">
      <label><span>Quantité</span><input inputMode="decimal" value={qty} onChange={e=>{setQty(e.target.value);setMsg(null)}} aria-describedby="qx-order-hint"/></label>
      <p id="qx-order-hint" className="qx-muted">≈ <b className="num">{fmtEur(amount)}</b> · liquidités {fmtEur(pf.cash)}{held>0&&<> · détenu : {fmtQty(held)}</>}</p>
      <div className="qx-order-actions">
        <button className="qx-btn buy" disabled={!quote||n<=0} onClick={()=>send('achat')}>Acheter</button>
        <button className="qx-btn sell" disabled={!quote||n<=0||held<n} onClick={()=>send('vente')}>Vendre</button>
      </div>
      {msg&&<p className={`qx-order-msg ${msg.ok?'ok':'ko'}`} role="status">{msg.text}</p>}
    </div>
  </Panel>;
}

function AskAI({ticker,quote}:{ticker:string,quote?:Quote}){
  const i=inst(ticker);
  const [question,setQuestion]=useState('');
  const [answer,setAnswer]=useState<{q:string,text:string,error?:string,busy:boolean}|null>(null);
  const abort=useRef<AbortController|null>(null);
  useEffect(()=>()=>abort.current?.abort(),[]);
  useEffect(()=>{abort.current?.abort();setAnswer(null);setQuestion('')},[ticker]);
  const SUGGESTIONS=[`Pourquoi ${i.label} bouge-t-il aujourd’hui ?`,'Quels sont les principaux risques ?','Comment lire le RSI actuel ?'];
  const ask=async(q:string)=>{
    if(!q.trim()||answer?.busy)return;
    abort.current?.abort();
    const ctrl=new AbortController();abort.current=ctrl;
    setAnswer({q,text:'',busy:true});setQuestion('');
    try{
      const h=await getHistory(ticker,'6M'),close=h.candles.map(c=>c.c),r=rsi(close).at(-1),m50=sma(close,50).at(-1),m200=sma(close,200).at(-1);
      const news=(await getNews({ticker,limit:4})).map(n=>`- ${n.title} (${fmtRelative(n.at)})`).join('\n');
      const ctx=[`${i.name} (${i.label}), ${i.sector}, coté en ${i.currency}.`,
        quote?`Cours ${fmtQuote(i,quote.price)}, variation du jour ${fmtPct(quote.changePct)}, plus haut ${fmtQuote(i,quote.high)}, plus bas ${fmtQuote(i,quote.low)}.`:'',
        `RSI 14 jours : ${r!=null?fmtNum(r,1):'n.d.'} ; MM50 : ${m50!=null?fmtQuote(i,m50):'n.d.'} ; MM200 : ${m200!=null?fmtQuote(i,m200):'n.d.'}.`,
        news?`Actualités simulées récentes :\n${news}`:''].filter(Boolean).join('\n');
      let text='';
      for await(const chunk of askAI(q,ctx,ctrl.signal)){text+=chunk;setAnswer({q,text,busy:true})}
      setAnswer({q,text,busy:false});
    }catch(e){
      if((e as Error).name==='AbortError'){setAnswer(a=>a&&{...a,busy:false});return}
      setAnswer({q,text:'',busy:false,error:(e as Error).message});
    }
  };
  return <Panel id="qx-ask" title={<><Sparkles size={15}/>Demander à l’IA</>} kicker={`À propos de ${i.name}`} className="qx-ask">
    {answer&&<div className="qx-answer" aria-live="polite">
      <p className="qx-answer-q">{answer.q}</p>
      {answer.error?<div className="qx-answer-error" role="alert"><span>{answer.error}</span><button className="qx-btn" onClick={()=>ask(answer.q)}>Réessayer</button></div>
      :answer.text?<div className="qx-answer-text"><MessageMarkdown text={answer.text} streaming={answer.busy}/></div>
      :<p className="qx-thinking">Analyse en cours…</p>}
    </div>}
    {!answer&&<div className="qx-suggest">{SUGGESTIONS.map(s=><button key={s} onClick={()=>ask(s)}>{s}</button>)}</div>}
    <form className="qx-ask-form" onSubmit={e=>{e.preventDefault();ask(question)}}>
      <input value={question} onChange={e=>setQuestion(e.target.value)} placeholder={`Pose une question sur ${i.label}…`} aria-label={`Question à l’IA sur ${i.name}`} maxLength={600}/>
      {answer?.busy?<button type="button" className="qx-send" aria-label="Arrêter la réponse" onClick={()=>abort.current?.abort()}><Square size={13}/></button>
      :<button type="submit" className="qx-send" disabled={!question.trim()} aria-label="Envoyer la question"><ArrowUp size={16}/></button>}
    </form>
    <p className="qx-muted small">Réponse générée par l’IA à partir des données simulées de l’écran. Pas un conseil en investissement.</p>
  </Panel>;
}

export function AssetDetail({ticker,nav}:{ticker:string,nav:Nav}){
  const i=getInstrument(ticker),quotes=useQuotes(),watch=useWatchlist(),now=useNow(30_000);
  if(!i)return <Panel><Empty title="Actif introuvable" text={`« ${ticker} » ne fait pas partie des actifs suivis par QuantX.`} action={<button className="qx-btn" onClick={()=>nav('/quantx')}>Retour aux marchés</button>}/></Panel>;
  const q=quotes[ticker],status=marketStatuses(now).find(s=>s.market===(i.market==='fx'?'crypto':i.market));
  const watched=watch.includes(ticker);
  return <div className="qx-detail">
    <div className="qx-detail-head">
      <button className="qx-back" onClick={()=>nav('/quantx')}><ArrowLeft size={15}/>Marchés</button>
      <div className="qx-detail-title">
        <div><h1>{i.name}</h1><span className="qx-tag">{i.label}</span><span className="qx-muted">{i.sector}</span></div>
        {q?<div className="qx-detail-price"><Flash value={q.price} className="num big">{fmtQuote(i,q.price)}</Flash><Delta value={q.changePct}>{`${q.change>=0?'+':'−'}${fmtQuote(i,Math.abs(q.change)).replace(/^-/,'')} (${fmtPct(q.changePct)})`}</Delta></div>
        :<Skeleton rows={1} height={30}/>}
      </div>
      <div className="qx-detail-meta">
        {status&&i.market!=='fx'&&<span className={`qx-market-chip ${status.phase==='ouvert'?'open':status.phase==='fermé'?'closed':'partial'}`}><i/>{status.label} · {phaseLabel(status)} <small>{nextLabel(status,now)}</small></span>}
        <button className={`qx-chip ${watched?'on':''}`} aria-pressed={watched} onClick={()=>toggleWatch(ticker)}><Star size={13}/>{watched?'Dans ta watchlist':'Ajouter à la watchlist'}</button>
        {(i.kind==='action'||i.kind==='crypto')&&<button className="qx-chip" onClick={()=>nav(`/quantx/strategies/${encodeURIComponent(ticker)}`)}><FlaskConical size={13}/>Créer une stratégie sur cet actif</button>}
      </div>
    </div>
    <div className="qx-grid detail">
      <div className="qx-col-main"><ChartPanel ticker={ticker} quote={q}/><AskAI ticker={ticker} quote={q}/></div>
      <div className="qx-col-side"><KeyFigures ticker={ticker} quote={q}/><OrderTicket ticker={ticker} quote={q}/><NewsFeed nav={nav} ticker={ticker} limit={5} compact/></div>
    </div>
  </div>;
}

export function MarketsView({nav,ticker}:{nav:Nav,ticker:string|null}){
  if(ticker)return <AssetDetail key={ticker} ticker={ticker} nav={nav}/>;
  return <div className="qx-grid markets">
    <div className="qx-col-main"><Watchlist nav={nav}/><Movers nav={nav}/></div>
    <div className="qx-col-side"><NewsFeed nav={nav}/></div>
  </div>;
}
