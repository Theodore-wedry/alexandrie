import {useMemo, useState} from 'react';
import {Plus, TrendingUp} from 'lucide-react';
import {fmtEur, fmtPct, fmtPlainPct, fmtRelative, fmtWeekday} from '../../lib/quantx/format';
import {valuation} from '../../lib/quantx/ledger';
import {INDEX_CARDS, agenda, classRanking, heatmap, marketStatuses, news, sectorChanges, sparkline, stockRows, useQuotes, type Period, type StockList} from '../../lib/quantx/marketData';
import {instrument} from '../../lib/quantx/mock/sim';
import {priceOf, shortName, tickerLine, volumeOf} from '../../lib/quantx/display';
import type {QxState} from '../../lib/quantx/model';
import type {Quote} from '../../lib/quantx/types';
import {AssetLogo, Delta, Disclaimer, Pills, Sparkline, capital, useNow} from './ui';

type Category='Tout'|'Actions'|'Crypto'|'Indices';
const PHASE:Record<string,string>={'ouvert':'ouvert','fermé':'fermé','pré-ouverture':'en pré-ouverture','après-bourse':'en après-bourse'};
const dateLine=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Paris'});

export function Accueil({nav,state}:{nav:(p:string)=>void,state:QxState}){
  const quotes=useQuotes(),now=useNow(30_000);
  const [cat,setCat]=useState<Category>('Tout');
  const [period,setPeriod]=useState<Period>('Semaine');
  const [list,setList]=useState<StockList>('Hausses');
  const [scope,setScope]=useState<'Tout'|'Mes actifs'>('Tout');
  const ready=Object.keys(quotes).length>0;
  const open=(t:string)=>nav(`/quantx/graphiques/${encodeURIComponent(t)}`);
  const statuses=marketStatuses(now).map(s=>`${s.label} ${PHASE[s.phase]}`).join(' · ');
  const held=useMemo(()=>[...new Set([...state.portfolio.positions.map(p=>p.ticker),...(state.profile?.watchlist??[])])],[state]);

  const indices=INDEX_CARDS.filter(t=>cat==='Tout'||cat==='Indices'?true:cat==='Crypto'?instrument(t).kind==='crypto':instrument(t).kind==='indice');
  const slot=Math.floor(now/300_000);
  // Recalculé toutes les 5 minutes : les variations sur la semaine ou le mois bougent lentement.
  const ranking=useMemo(()=>classRanking(period,slot*300_000),[period,slot]);
  const max=Math.max(...ranking.map(r=>Math.abs(r.chg)),.01);
  const rows=ready?stockRows(list,quotes,state.profile?.watchlist??[]).filter(r=>cat==='Tout'||cat==='Indices'||(cat==='Crypto'?instrument(r.ticker).kind==='crypto':instrument(r.ticker).kind!=='crypto')):[];
  const items=news(5,scope==='Mes actifs'?held:undefined);
  const plan=state.plans.find(p=>p.status==='actif');
  const events=agenda(now,[
    ...(plan?.nextContribution?[{at:plan.nextContribution,what:`Versement programmé de ${fmtEur(plan.monthlyEur,0)} (démo)`}]:[]),
    ...(state.plans.length?[{at:nextMonday(now),what:'Compte rendu d’Herzig'}]:[]),
  ]);

  return <main className="qx-main">
    <div className="qx-titlebar">
      <div>
        <h1 className="qx-h1">Marchés</h1>
        <div className="qx-sub">{capital(dateLine.format(now))} · {statuses}</div>
      </div>
      <Pills label="Catégorie" options={['Tout','Actions','Crypto','Indices'] as const} value={cat} onChange={setCat} tone="card" size="lg"/>
    </div>

    <section aria-label="Indices" className="qx-indices">
      {indices.map(t=>{const q=quotes[t];return <button key={t} className="qx-index" onClick={()=>open(t)}>
        <span>{instrument(t).label}</span>
        <b>{q?priceOf(t,q.price):'—'}</b>
        <div>{q?<Delta value={q.changePct}/>:<span/>}<Sparkline points={ready?sparkline(t,now):[]} width={56} height={20} stroke={2}/></div>
      </button>})}
    </section>

    <a href="/quantx/herzig" className="qx-brief" onClick={e=>{e.preventDefault();nav('/quantx/herzig')}}>
      <span className="qx-brief-icon" aria-hidden="true"><TrendingUp size={18} strokeWidth={2.2}/></span>
      <div><strong>Le point de Herzig</strong><p>{ready?brief(state,quotes,now):'Je regarde les marchés…'}</p></div>
      <em>En parler →</em>
    </a>

    <section aria-label="Classes d’actifs" className="qx-card qx-ranking">
      <div className="qx-card-head"><h2 className="md">Ce qui monte le plus</h2><Pills label="Période" options={['Jour','Semaine','Mois'] as const} value={period} onChange={setPeriod}/></div>
      <div className="qx-ranking-grid">
        {ranking.map((r,i)=><div key={r.name} className="qx-rank">
          <i>{i+1}</i><b>{r.name}</b>
          <div className="qx-rank-bar" aria-hidden="true"><span className={r.chg>=0?'up':'down'} style={{width:`${Math.abs(r.chg)/max*50}%`}}/></div>
          <Delta value={r.chg} decimals={1}/>
        </div>)}
      </div>
    </section>

    <div className="qx-cols">
      <div className="qx-col-main">
        <section aria-label="Actions" className="qx-card">
          <div className="qx-card-head"><h2>{cat==='Crypto'?'Cryptos':'Actions'}</h2><Pills label="Liste" options={['Hausses','Baisses','Plus échangées','Ma watchlist'] as const} value={list} onChange={setList}/></div>
          <div className="qx-table-wrap"><div className="qx-table" role="table" aria-label="Actifs">
            <div className="qx-table-row head" role="row"><span role="columnheader">Actif</span><span role="columnheader">Séance</span><span className="r" role="columnheader">Prix</span><span className="r" role="columnheader">Jour</span><span className="r" role="columnheader">Volume</span></div>
            {rows.map(r=><StockRow key={r.ticker} q={r} now={now} onOpen={()=>open(r.ticker)}/>)}
            {ready&&!rows.length&&<p className="qx-empty">{list==='Ma watchlist'?'Ta watchlist est vide : ajoute un actif depuis son graphique (étoile).':'Aucun actif dans cette liste pour l’instant.'}</p>}
          </div></div>
        </section>

        <section aria-label="Carte du marché" className="qx-card">
          <div className="qx-card-head"><h2>Carte du marché</h2><span>Taille = capitalisation · couleur = variation du jour</span></div>
          <div className="qx-heatmap">
            {heatmap(quotes).map(h=><button key={h.ticker} className="qx-tile" style={{gridColumn:`span ${h.span[0]}`,gridRow:`span ${h.span[1]}`,background:heat(h.chg)}}
              onClick={()=>open(h.ticker)} aria-label={`${h.name} ${fmtPct(h.chg)}`}><b>{h.label}</b><span>{fmtPct(h.chg)}</span></button>)}
          </div>
          <div className="qx-legend">{sectorChanges(quotes).map(s=><span key={s.name}>{s.name} <Delta value={s.chg}/></span>)}</div>
        </section>
      </div>

      <aside className="qx-col-side">
        <button className="qx-cta" onClick={()=>nav('/quantx/graphiques#creer')}>
          <div><b>Crée ton indicateur</b><span aria-hidden="true"><Plus size={16} strokeWidth={2.4}/></span></div>
          <p>Choisis un calcul et une période : il apparaît sur le graphique, et Herzig peut s’en servir pour lire le marché.</p>
        </button>

        <section aria-label="Actualités" className="qx-card tight">
          <div className="qx-card-head"><h2 className="sm">Pourquoi ça bouge</h2><Pills label="Actualités" options={['Tout','Mes actifs'] as const} value={scope} onChange={setScope} size="sm"/></div>
          {items.map(n=>{const t=n.tickers[0],q=quotes[t];return <button key={n.id} className="qx-news" onClick={()=>open(t)}>
            <AssetLogo symbol={t} size={32}/>
            <div>
              <div className="qx-news-meta"><span>{fmtRelative(n.at,now)}<span className="qx-fictif" title="Dépêche de démonstration : elle ne rapporte pas un fait réel">Fictif</span></span>
                {q&&<span>{instrument(t).label} <Delta value={q.changePct}/></span>}</div>
              <h3>{n.title}</h3>
              <p>{n.why}</p>
            </div>
          </button>})}
          {!items.length&&<p className="qx-empty">Aucune actualité récente sur tes actifs.</p>}
        </section>

        <section aria-label="À venir" className="qx-card tight">
          <div className="qx-card-head"><h2 className="sm">À venir</h2></div>
          {events.map(e=><div key={e.at+e.what} className="qx-agenda"><span>{capital(fmtWeekday(e.at))}</span><b>{e.what}</b></div>)}
        </section>
      </aside>
    </div>

    <Disclaimer/>
  </main>;
}

function StockRow({q,now,onOpen}:{q:Quote&{volumeEur:number},now:number,onOpen:()=>void}){
  const i=instrument(q.ticker);
  return <button className="qx-table-row" role="row" onClick={onOpen}>
    <span className="qx-asset" role="cell"><AssetLogo symbol={q.ticker} size={40}/><span><b>{i.name}</b><small>{tickerLine(q.ticker)}</small></span></span>
    <span role="cell"><Sparkline points={sparkline(q.ticker,now)} width={140} height={36}/></span>
    <span className="r qx-price" role="cell">{priceOf(q.ticker,q.price)}</span>
    <span className="r" role="cell"><Delta value={q.changePct} chip/></span>
    <span className="r qx-vol" role="cell">{volumeOf(q.ticker,q.volume,q.price)}</span>
  </button>;
}

/** Teinte d’une case de la carte : cinq paliers, du rouge au vert. */
const heat=(v:number)=>`var(--qx-heat-${v>=2?5:v>=.5?4:v>-.5?3:v>-2?2:1})`;

/** Lundi suivant, 8 h (Paris) : heure du compte rendu d’Herzig. */
function nextMonday(now:number){
  const d=new Date(now),day=(d.getDay()+6)%7,t=new Date(d.getFullYear(),d.getMonth(),d.getDate()+(7-day),8,0,0,0).getTime();
  return t;
}

/** « Le point de Herzig » : rédigé par le code à partir des chiffres du moment (aucun appel à l’IA, aucun coût). */
function brief(state:QxState,quotes:Record<string,Quote>,now:number){
  const spx=quotes.SPX?.changePct??0,ndx=quotes.NDX?.changePct??0,cac=quotes.CAC40?.changePct??0;
  const tech=Math.abs(ndx-spx)<=.3?'':spx>=0?(ndx>spx?', portée par la tech':', la tech à la traîne'):(ndx<spx?', surtout la tech':', la tech résiste mieux');
  const parts=[`Wall Street ${spx>=0?'avance':'recule'} de ${fmtPlainPct(Math.abs(spx),1)} sur la séance${tech}${tech?` (Nasdaq ${fmtPct(ndx,1)})`:''}. Paris : ${fmtPct(cac,1)}.`];
  const v=valuation(state.portfolio,now,quotes);
  if(v.rows.length){
    const moves=v.rows.map(r=>({t:r.ticker,chg:quotes[r.ticker]?.changePct??0})).sort((a,b)=>b.chg-a.chg);
    const lead=v.dayPct>=0?moves[0]:moves[moves.length-1];
    parts.push(`Ton portefeuille ${v.dayPct>=0?'gagne':'perd'} ${fmtPlainPct(Math.abs(v.dayPct),2)} aujourd’hui, ${v.dayPct>=0?'grâce à':'pénalisé par'} ${shortName(lead.t)} (${fmtPct(lead.chg,1)}).`);
    parts.push(Math.abs(v.dayPct)>=2?'Mouvement marqué : jette un œil à tes positions.':'Rien à faire aujourd’hui.');
  }else parts.push('Tu n’as encore aucune position : en quelques questions, je te propose un plan.');
  const plan=state.plans.find(p=>p.status==='actif');
  if(plan?.nextContribution)parts.push(`Ton prochain versement de ${fmtEur(plan.monthlyEur,0)} part le ${new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',timeZone:'Europe/Paris'}).format(plan.nextContribution)}.`);
  return parts.join(' ');
}
