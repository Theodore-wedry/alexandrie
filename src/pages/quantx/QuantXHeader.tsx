import {useEffect, useId, useRef, useState, type KeyboardEvent} from 'react';
import {Menu, PanelLeftOpen, Search} from 'lucide-react';
import {fmtEur} from '../../lib/quantx/format';
import {valuation} from '../../lib/quantx/ledger';
import {searchAssets, useQuotes} from '../../lib/quantx/marketData';
import {useQx} from '../../lib/quantx/qx-client';
import {tickerLine} from '../../lib/quantx/display';
import {AssetLogo, Delta, HerzigName, Wordmark} from './ui';

export type Section='accueil'|'portefeuille'|'graphiques'|'strategies'|'news'|'herzig'|'inscription';
export const SECTIONS:{id:Section,label:string,path:string}[]=[
  {id:'accueil',label:'Accueil',path:'/quantx'},
  {id:'portefeuille',label:'Portefeuille',path:'/quantx/portefeuille'},
  {id:'graphiques',label:'Graphiques',path:'/quantx/graphiques'},
  {id:'strategies',label:'Stratégies',path:'/quantx/strategies'},
  {id:'news',label:'News',path:'/quantx/news'},
  {id:'herzig',label:'Herzig',path:'/quantx/herzig'},
];
export type Chrome={sidebarOpen:boolean,openSidebar:()=>void,openMobile:()=>void};

/** Barre du haut de QuantX : marque, badge « Version test », onglets, recherche et solde du portefeuille démo. */
export function QuantXHeader({section,nav,chrome}:{section:Section,nav:(p:string)=>void,chrome:Chrome}){
  const state=useQx(),quotes=useQuotes();
  const v=state&&Object.keys(quotes).length?valuation(state.portfolio,Date.now(),quotes):null;
  const navRef=useRef<HTMLElement>(null);
  // Sur mobile, les onglets défilent : l’onglet ouvert reste visible.
  useEffect(()=>{navRef.current?.querySelector('.on')?.scrollIntoView({inline:'nearest',block:'nearest'})},[section]);
  return <header className="qx-header">
    <div className="qx-header-in">
      <div className="qx-brand">
        {!chrome.sidebarOpen&&<button className="qx-icon desktop-only" aria-label="Ouvrir la navigation d’Alexandrie" onClick={chrome.openSidebar}><PanelLeftOpen size={18}/></button>}
        <button className="qx-icon mobile-only" aria-label="Ouvrir le menu d’Alexandrie" onClick={chrome.openMobile}><Menu size={20}/></button>
        <a href="/quantx" className="qx-brand-link" aria-label="QuantX, accueil" onClick={e=>{e.preventDefault();nav('/quantx')}}><Wordmark/></a>
        <span className="qx-badge" title="Les positions sont prises en démo : aucun ordre n’est envoyé à un courtier.">Version test</span>
      </div>
      <nav className="qx-nav" aria-label="Sections QuantX" ref={navRef}>
        {SECTIONS.map(s=><a key={s.id} href={s.path} aria-current={s.id===section?'page':undefined} className={s.id===section?'on':''}
          onClick={e=>{e.preventDefault();nav(s.path)}}>{s.id==='herzig'?<HerzigName/>:s.label}</a>)}
      </nav>
      <div className="qx-header-right">
        <AssetSearch nav={nav}/>
        <a href="/quantx/portefeuille" className="qx-balance" onClick={e=>{e.preventDefault();nav('/quantx/portefeuille')}}
          aria-label={v?`Mon portefeuille démo : ${fmtEur(v.value)}`:'Mon portefeuille démo'}>
          <b>{v?fmtEur(v.value):'—'}</b>{v&&<Delta value={v.pnlPct} amount={v.pnl}/>}
        </a>
      </div>
    </div>
  </header>;
}

/** Recherche d’un actif : ouvre son graphique. Flèches pour parcourir, Entrée pour ouvrir, Échap pour fermer. */
export function AssetSearch({nav,className='',placeholder='Rechercher',autoFocus=false,onPick}:{nav:(p:string)=>void,className?:string,placeholder?:string,autoFocus?:boolean,onPick?:(t:string)=>void}){
  const [q,setQ]=useState(''),[i,setI]=useState(0),[open,setOpen]=useState(false);
  const id=useId(),input=useRef<HTMLInputElement>(null);
  const results=searchAssets(q);
  const pick=(t:string)=>{setQ('');setOpen(false);input.current?.blur();if(onPick)onPick(t);else nav(`/quantx/graphiques/${encodeURIComponent(t)}`)};
  const key=(e:KeyboardEvent<HTMLInputElement>)=>{
    if(e.key==='ArrowDown'){e.preventDefault();setI(x=>Math.min(results.length-1,x+1))}
    else if(e.key==='ArrowUp'){e.preventDefault();setI(x=>Math.max(0,x-1))}
    else if(e.key==='Enter'&&results[i]){e.preventDefault();pick(results[i].ticker)}
    else if(e.key==='Escape'){setOpen(false);input.current?.blur()}
  };
  const show=open&&results.length>0;
  return <div className={`qx-search ${className}`}>
    <label><Search size={16} aria-hidden="true"/>
      <input ref={input} type="search" value={q} placeholder={placeholder} aria-label="Rechercher un actif" autoFocus={autoFocus}
        role="combobox" aria-expanded={show} aria-controls={id} aria-autocomplete="list" aria-activedescendant={show?`${id}-${i}`:undefined}
        onChange={e=>{setQ(e.target.value);setI(0);setOpen(true)}} onFocus={()=>setOpen(true)} onBlur={()=>setTimeout(()=>setOpen(false),150)} onKeyDown={key}/>
    </label>
    {show&&<ul id={id} role="listbox" className="qx-search-list">
      {results.map((r,k)=><li key={r.ticker} id={`${id}-${k}`} role="option" aria-selected={k===i} className={k===i?'on':''}
        onMouseDown={e=>{e.preventDefault();pick(r.ticker)}} onMouseEnter={()=>setI(k)}>
        <AssetLogo symbol={r.ticker} size={28}/><span><b>{r.name}</b><small>{tickerLine(r.ticker)}</small></span>
      </li>)}
    </ul>}
  </div>;
}
