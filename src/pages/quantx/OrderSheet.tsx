import {useState, type FormEvent} from 'react';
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
        <button type="submit" className={`qx-btn ${side==='achat'?'green':'red'}`} disabled={!ticker||n<=0||busy}>{busy?'Envoi…':side==='achat'?'Acheter en démo':'Vendre en démo'}</button>
      </div>
    </form>
  </Sheet>;
}

/** Moyens de paiement de démonstration (mêmes libellés que le serveur) ; retrait : cartes seulement. */
const METHODS=[
  {id:'visa',name:'Visa',detail:'•••• 222',card:true},
  {id:'mastercard',name:'Mastercard',detail:'•••• 4821',card:true},
  {id:'applepay',name:'Apple Pay',detail:'iPhone',card:false},
  {id:'googlepay',name:'Google Pay',detail:'Android',card:false},
] as const;
export const payLogo=(id:string)=>`/logos/pay/${id}.svg`;

/** Ajouter ou retirer de l’argent fictif : aucun paiement, aucun vrai numéro. */
export function CashSheet({direction:initial,onClose,onDone}:{direction:'ajout'|'retrait',onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx();
  const [direction,setDirection]=useState(initial);
  const [amount,setAmount]=useState('');
  const [method,setMethod]=useState<string>('visa');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const n=Number(amount.replace(',','.'))||0,cash=state?.portfolio.cash??0;
  const out=direction==='retrait';
  const list=METHODS.filter(m=>!out||m.card);
  const chosen=list.find(m=>m.id===method)??list[0];
  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(n<1||busy)return;
    setBusy(true);setError('');
    try{await qx.cash(direction,n,chosen.id);onDone?.(`${out?'Retrait':'Ajout'} de ${fmtEur(n)} · ${chosen.name} ${chosen.card?chosen.detail:''}`.trim());onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };
  return <Sheet title={out?'Retirer':'Ajouter de l’argent'} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <Pills label="Sens" options={[{id:'ajout',label:'Ajouter'},{id:'retrait',label:'Retirer'}]} value={direction} onChange={v=>{setDirection(v);setError('')}}/>
      <label className="qx-amount">
        <input inputMode="decimal" value={amount} placeholder="0" autoFocus aria-label="Montant en euros" style={{width:`${Math.max(1,amount.length)+.5}ch`}}
          onChange={e=>setAmount(e.target.value.replace(/[^0-9.,]/g,'').slice(0,8))}/><span>€</span>
      </label>
      <p className="qx-amount-sub">{out?`Disponible : ${fmtEur(cash)}`:`Solde : ${fmtEur(cash)}`}</p>
      <div className="qx-chips">{(out?[50,100,500]:[50,100,500,1000]).map(v=><button key={v} type="button" className={n===v?'on':''} onClick={()=>setAmount(String(v))}>{fmtEur(v,0)}</button>)}
        {out&&<button type="button" className={n===cash?'on':''} onClick={()=>setAmount(String(Math.floor(cash*100)/100))}>Tout</button>}</div>
      <div role="radiogroup" aria-label={out?'Vers':'Depuis'} className="qx-methods">
        <span>{out?'Vers':'Depuis'}</span>
        {list.map(m=><button key={m.id} type="button" role="radio" aria-checked={chosen.id===m.id} className={chosen.id===m.id?'on':''} onClick={()=>setMethod(m.id)}>
          <img src={payLogo(m.id)} width={40} height={26} alt=""/><b>{m.name}</b><small>{m.detail}</small><i aria-hidden="true"/>
        </button>)}
      </div>
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <button type="submit" className={`qx-submit ${out?'light':''}`} disabled={n<1||busy||(out&&n>cash)}>
        {busy?'Envoi…':n>=1?`${out?'Retirer':'Ajouter'} ${fmtEur(n)}`:out?'Retirer':'Ajouter'}</button>
      <p className="qx-note" style={{textAlign:'center'}}>Démo · aucun paiement réel</p>
    </form>
  </Sheet>;
}
