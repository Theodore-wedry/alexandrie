import {useEffect} from 'react';
import {fmtEur, fmtTime, fmtWeekday} from '../../lib/quantx/format';
import {valuation} from '../../lib/quantx/ledger';
import {marketStatuses, startLive, useQuotes} from '../../lib/quantx/marketData';
import {usePortfolio} from '../../lib/quantx/portfolio';
import type {MarketStatus} from '../../lib/quantx/types';
import {Delta, useNow} from './ui';
import './quantx-header.css';

/** Logo QuantX à gauche de la barre du haut (version blanche en thème sombre) et badge DÉMO. */
export function QuantXBrand({onHome}:{onHome:()=>void}){
  return <div className="qx-brand">
    <button className="qx-logo" onClick={onHome} aria-label="QuantX, retour aux marchés">
      <img className="qx-logo-light" src="/logos/quantx-logo.png" alt="" width={124} height={24}/>
      <img className="qx-logo-dark" src="/logos/quantx-logo-white.png" alt="" width={124} height={24}/>
    </button>
    <span className="qx-demo" title="Argent fictif : aucun ordre réel n’est jamais passé">Démo</span>
  </div>;
}

const PHASE:Record<MarketStatus['phase'],string>={'ouvert':'Ouvert','pré-ouverture':'Pré-ouverture','après-bourse':'Après-bourse','fermé':'Fermé'};
/** « Ouvre lun. 09:00 », « Ferme à 17:30 ». */
export function nextLabel(s:MarketStatus,now:number){
  if(!s.next)return 'En continu, 7 j / 7';
  const sameDay=new Date(s.next).toDateString()===new Date(now).toDateString();
  const when=sameDay?`à ${fmtTime(s.next)}`:fmtWeekday(s.next);
  return s.phase==='fermé'?`Ouvre ${when}`:s.phase==='pré-ouverture'?`Ouverture ${when}`:`Ferme ${when}`;
}
export const phaseLabel=(s:MarketStatus)=>PHASE[s.phase];

/** Valeur du portefeuille démo et état d’Euronext Paris et du NYSE, à droite de la barre du haut (les cryptos sont toujours ouvertes). */
export function QuantXStatus(){
  useEffect(()=>startLive(),[]);
  const quotes=useQuotes(),pf=usePortfolio(),now=useNow(20_000);
  const ready=Object.keys(quotes).length>0;
  const v=ready?valuation(pf,Date.now(),quotes):null;
  const statuses=marketStatuses(now).filter(s=>s.market!=='crypto');
  return <div className="qx-status">
    {statuses.map(s=><div key={s.market} className={`qx-market ${s.phase==='ouvert'?'open':s.phase==='fermé'?'closed':'partial'}`} title={`${s.label} : ${phaseLabel(s)} · ${nextLabel(s,now)}`}>
      <i aria-hidden="true"/><span>{s.label}</span><b>{phaseLabel(s)}</b>
    </div>)}
    <div className="qx-value" aria-live="off">
      <span className="sr-only">Valeur du portefeuille démo :</span>
      {v?<><strong className="num">{fmtEur(v.value)}</strong><Delta value={v.dayPct}/></>:<span className="qx-value-wait">—</span>}
    </div>
  </div>;
}
