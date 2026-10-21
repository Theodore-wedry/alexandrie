import {useState, type FormEvent} from 'react';
import {CreditCard} from 'lucide-react';
import {fmtEur, fmtQty} from '../../lib/quantx/format';
import {FEE} from '../../lib/quantx/ledger';
import {assets, useQuotes} from '../../lib/quantx/marketData';
import {instrument, toEur} from '../../lib/quantx/mock/sim';
import {priceOf, tickerLine} from '../../lib/quantx/display';
import {qx, useQx} from '../../lib/quantx/qx-client';
import type {Side} from '../../lib/quantx/types';
import {AssetLogo, Pills, Sheet} from './ui';

/** Ordre manuel, toujours en démo : le serveur fixe le prix et les frais (0,1 %) au moment de l’exécution. */
export function OrderSheet({side:initialSide,ticker:initialTicker,onClose,onDone}:{side:Side,ticker?:string,onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx(),quotes=useQuotes();
  const [side,setSide]=useState<Side>(initialSide);
  const held=new Map<string,number>();
  for(const p of state?.portfolio.positions??[])held.set(p.ticker,(held.get(p.ticker)??0)+(p.source==='manuel'?p.qty:0));
  const choices=side==='vente'?[...held].filter(([,q])=>q>0).map(([t])=>t):assets().map(a=>a.ticker);
  const [ticker,setTicker]=useState(initialTicker&&choices.includes(initialTicker)?initialTicker:choices[0]??'');
  const [qty,setQty]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const crypto=ticker?instrument(ticker).kind==='crypto':false;
  const n=Number(qty.replace(',','.'))||0;
  const price=ticker?quotes[ticker]?.price??0:0;
  const value=ticker?toEur(price*n,instrument(ticker).currency,Date.now()):0;

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(!ticker||n<=0||busy)return;
    setBusy(true);setError('');
    try{await qx.order(ticker,side,n);onDone?.(`${side==='achat'?'Achat':'Vente'} démo de ${fmtQty(n)} ${instrument(ticker).name} enregistré.`);onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };

  return <Sheet title={side==='achat'?'Acheter (démo)':'Vendre (démo)'} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <Pills label="Sens de l’ordre" options={[{id:'achat',label:'Acheter'},{id:'vente',label:'Vendre'}]} value={side} onChange={v=>{setSide(v);setTicker('');setQty('')}}/>
      {choices.length?<label className="qx-field">Actif
        <select className="qx-select" value={ticker} onChange={e=>setTicker(e.target.value)}>
          {!ticker&&<option value="">Choisir…</option>}
          {choices.map(t=><option key={t} value={t}>{instrument(t).name} · {tickerLine(t)}</option>)}
        </select>
      </label>:<p className="qx-note">Tu n’as aucune position achetée à la main à vendre. Les positions d’Herzig et de l’agent se gèrent depuis leur plan ou leur stratégie.</p>}
      {ticker&&<div className="qx-sheet-asset"><AssetLogo symbol={ticker} size={40}/><div><b>{instrument(ticker).name}</b><small>{tickerLine(ticker)}{side==='vente'?` · tu en as ${fmtQty(held.get(ticker)??0)}`:''}</small></div><b>{price?priceOf(ticker,price):'—'}</b></div>}
      {ticker&&<label className="qx-field">Quantité{crypto?' (décimales possibles)':''}
        <input className="qx-input" inputMode="decimal" value={qty} onChange={e=>setQty(e.target.value.replace(/[^0-9.,]/g,''))} placeholder={crypto?'0,01':'1'} autoFocus/>
      </label>}
      {ticker&&n>0&&<div className="qx-sheet-sum"><span>Montant estimé, frais de {fmtEur(value*FEE)} compris</span><b>{fmtEur(side==='achat'?value*(1+FEE):value*(1-FEE))}</b></div>}
      {side==='achat'&&state&&<p className="qx-note">Liquidités démo disponibles : {fmtEur(state.portfolio.cash)}. Aucun ordre n’est envoyé à un courtier.</p>}
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <div className="qx-sheet-actions">
        <button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button>
        <button type="submit" className="qx-btn light" disabled={!ticker||n<=0||busy}>{busy?'Envoi…':side==='achat'?'Acheter en démo':'Vendre en démo'}</button>
      </div>
    </form>
  </Sheet>;
}

/** Ajouter ou retirer de l’argent fictif sur la carte de démonstration « •••• 222 » : aucun paiement, aucun numéro réel. */
export function CashSheet({direction:initial,onClose,onDone}:{direction:'ajout'|'retrait',onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx();
  const [direction,setDirection]=useState(initial);
  const [amount,setAmount]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const n=Number(amount.replace(',','.'))||0,cash=state?.portfolio.cash??0;
  const out=direction==='retrait';
  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(n<1||busy)return;
    setBusy(true);setError('');
    try{await qx.cash(direction,n);onDone?.(`${out?'Retrait':'Ajout'} démo de ${fmtEur(n)} ${out?'vers':'depuis'} la carte •••• 222.`);onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };
  return <Sheet title={out?'Retirer de l’argent (démo)':'Ajouter de l’argent (démo)'} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <Pills label="Sens" options={[{id:'ajout',label:'Ajouter'},{id:'retrait',label:'Retirer'}]} value={direction} onChange={v=>{setDirection(v);setError('')}}/>
      <label className="qx-field">Montant
        <span className="qx-input-wrap"><input inputMode="decimal" value={amount} placeholder="100" autoFocus onChange={e=>setAmount(e.target.value.replace(/[^0-9.,]/g,'').slice(0,9))}/><span className="qx-muted">€</span></span>
      </label>
      <div className="qx-choices">{[50,100,500,1000].map(v=><button key={v} type="button" className={`qx-choice ${n===v?'on':''}`} onClick={()=>setAmount(String(v))}>{fmtEur(v,0)}</button>)}</div>
      <div className="qx-paycard">
        <span aria-hidden="true"><CreditCard size={18}/></span>
        <div><small>{out?'Versé sur':'Depuis'}</small><b>Carte •••• 222</b></div>
        <em>Démo</em>
      </div>
      <p className="qx-note">Liquidités démo : {fmtEur(cash)}. {out?'Tu peux retirer jusqu’à ce montant.':'Argent fictif : aucun paiement n’est fait.'}</p>
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <div className="qx-sheet-actions">
        <button type="button" className="qx-btn ghost" onClick={onClose}>Annuler</button>
        <button type="submit" className="qx-btn light" disabled={n<1||busy||(out&&n>cash)}>{busy?'Envoi…':out?'Retirer en démo':'Ajouter en démo'}</button>
      </div>
    </form>
  </Sheet>;
}
