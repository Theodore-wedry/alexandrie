import {useMemo, useState} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {fmtRelative, fmtTime} from '../../lib/quantx/format';
import {classOf, news, useQuotes} from '../../lib/quantx/marketData';
import {instrument} from '../../lib/quantx/mock/sim';
import {priceOf, tickerLine} from '../../lib/quantx/display';
import type {QxState} from '../../lib/quantx/model';
import type {NewsItem} from '../../lib/quantx/types';
import {AssetLogo, Delta, Disclaimer, Pills, useNow} from './ui';

/** Classe d’actifs d’une dépêche (classement de marketData) ; indices, change et matières premières regroupés. */
const groupOf=(ticker:string)=>{const c=classOf(ticker);return c==='Indice'?'Indices':c==='Change'||c==='Matières premières'?'Macro':c};
const ORDER=['Tech','Crypto','Finance','Énergie','Santé','Luxe','Industrie','Auto','ETF Monde','Indices','Macro'];
const dayLabel=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Paris'});
const dayKey=(t:number)=>new Date(t).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'});

/** Onglet News : fil des dépêches (simulées, service `news.ts` à brancher plus tard sur une vraie API), filtres, détail et accès au graphique. */
export function News({nav,state}:{nav:(p:string)=>void,state:QxState}){
  const quotes=useQuotes(),now=useNow(30_000);
  const [filter,setFilter]=useState('Tout');
  const [picked,setPicked]=useState<string|null>(null);
  const held=useMemo(()=>[...new Set(state.portfolio.positions.map(p=>p.ticker))],[state.portfolio.positions]);
  // Recalculé toutes les 30 s : une nouvelle dépêche peut tomber pendant que la page est ouverte.
  const all=useMemo(()=>news(60),[now]);
  const classes=ORDER.filter(c=>all.some(n=>n.tickers.some(t=>groupOf(t)===c)));
  const items=filter==='Tout'?all:filter==='Mon portefeuille'?all.filter(n=>n.tickers.some(t=>held.includes(t))):all.filter(n=>n.tickers.some(t=>groupOf(t)===filter));
  const selected=items.find(n=>n.id===picked)??null;
  const shown=selected??items[0]??null;
  const chart=(t:string)=>nav(`/quantx/graphiques/${encodeURIComponent(t)}`);
  const move=(n:NewsItem,t:string)=>quotes[t]?.changePct??n.moves[t];

  const days:{key:string,label:string,items:NewsItem[]}[]=[];
  for(const n of items){
    const key=dayKey(n.at),last=days.at(-1);
    if(last?.key===key)last.items.push(n);
    else days.push({key,label:key===dayKey(now)?'Aujourd’hui':key===dayKey(now-86_400_000)?'Hier':dayLabel.format(n.at),items:[n]});
  }

  return <main className="qx-main">
    <div className="qx-titlebar">
      <div>
        <h1 className="qx-h1">News</h1>
        <div className="qx-sub">Ce qui fait bouger les marchés, actif par actif</div>
      </div>
    </div>
    <Pills label="Filtrer les actualités" options={['Tout','Mon portefeuille',...classes]} value={filter} onChange={f=>{setFilter(f);setPicked(null)}} tone="card" className="qx-nw-filters"/>

    <div className="qx-nw">
      <section aria-label="Fil d’actualités" className="qx-card qx-nw-list">
        {days.map(d=><div key={d.key}>
          <h2 className="qx-nw-day">{d.label}</h2>
          {d.items.map(n=><div key={n.id}>
            <button className={`qx-nw-item ${shown?.id===n.id?'on':''}`} aria-expanded={selected?.id===n.id} onClick={()=>setPicked(selected?.id===n.id?null:n.id)}>
              <div className="qx-nw-meta">
                <span><time dateTime={new Date(n.at).toISOString()}>{fmtTime(n.at)}</time> · {n.source} · {fmtRelative(n.at,now)}</span>
                <span className="qx-fictif" title="Dépêche de démonstration : elle ne rapporte pas un fait réel">Fictif</span>
              </div>
              <h3>{n.title}</h3>
              <div className="qx-nw-tickers">{n.tickers.map(t=><span key={t} className="qx-nw-ticker"><AssetLogo symbol={t} size={20}/><b>{instrument(t).label}</b><Delta value={move(n,t)}/></span>)}</div>
            </button>
            {selected?.id===n.id&&<div className="qx-nw-inline"><Detail n={n} move={t=>move(n,t)} quotes={quotes} chart={chart}/></div>}
          </div>)}
        </div>)}
        {!items.length&&<p className="qx-empty">{filter==='Mon portefeuille'?'Aucune actualité récente sur les actifs de ton portefeuille.':'Aucune actualité récente dans cette catégorie.'}</p>}
      </section>

      {shown&&<aside aria-label="Détail de l’actualité" className="qx-card qx-nw-detail">
        {selected&&<button className="qx-icon qx-nw-close" aria-label="Fermer le détail" onClick={()=>setPicked(null)}><X size={16}/></button>}
        <Detail n={shown} move={t=>move(shown,t)} quotes={quotes} chart={chart}/>
      </aside>}
    </div>
    <Disclaimer>Version test · dépêches simulées · pas un conseil en investissement</Disclaimer>
  </main>;
}

/** Détail d’une dépêche : résumé court, actifs concernés (cours et variation du jour), bouton vers le graphique. */
function Detail({n,move,quotes,chart}:{n:NewsItem,move:(t:string)=>number,quotes:ReturnType<typeof useQuotes>,chart:(t:string)=>void}){
  const main=n.tickers[0];
  return <div className="qx-nw-body">
    <div className="qx-nw-meta"><span>{fmtTime(n.at)} · {n.source}</span><span className={`qx-nw-impact ${n.impact}`}>Impact {n.impact}</span></div>
    <h2>{n.title}</h2>
    <p className="qx-nw-summary">{n.why}</p>
    <h3 className="qx-nw-label">Actifs concernés</h3>
    <ul className="qx-nw-assets">
      {n.tickers.map(t=><li key={t}><button onClick={()=>chart(t)} aria-label={`Graphique de ${instrument(t).name}`}>
        <AssetLogo symbol={t} size={32}/>
        <span><b>{instrument(t).name}</b><small>{tickerLine(t)}</small></span>
        <span className="qx-nw-price">{quotes[t]?<b>{priceOf(t,quotes[t].price)}</b>:null}<Delta value={move(t)}/></span>
      </button></li>)}
    </ul>
    <button className="qx-btn light qx-nw-cta" onClick={()=>chart(main)}>Voir le graphique{n.tickers.length>1?` de ${instrument(main).label}`:''}<ArrowRight size={16}/></button>
  </div>;
}
