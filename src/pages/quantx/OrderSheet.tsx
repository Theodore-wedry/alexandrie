import {useState, type FormEvent} from 'react';
import {fmtEur, fmtNum, fmtQty} from '../../lib/quantx/format';
import {FEE} from '../../lib/quantx/ledger';
import {useQuotes} from '../../lib/quantx/marketData';
import {instrument, toEur} from '../../lib/quantx/mock/sim';
import {priceOf, tickerLine} from '../../lib/quantx/display';
import {qx, useQx} from '../../lib/quantx/qx-client';
import {useAccount} from '../../lib/account';
import {valuation} from '../../lib/quantx/ledger';
import type {Side} from '../../lib/quantx/types';
import {AssetLogo, Pills, Sheet} from './ui';

/**
 * Ordre manuel sur l’actif du graphique, toujours en démo : le serveur fixe le prix et les frais (0,1 %).
 * Le stop loss et le take profit se posent ensuite à la souris sur le graphique (ou par Herzig), plus par saisie de prix.
 */
export function OrderSheet({side:initialSide,ticker,onClose,onDone}:{side:Side,ticker:string,onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx(),quotes=useQuotes();
  const [side,setSide]=useState<Side>(initialSide);
  const [qty,setQty]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const inst=instrument(ticker),crypto=inst.kind==='crypto';
  const held=state?.portfolio.positions.find(p=>p.ticker===ticker&&p.source==='manuel')?.qty??0;
  const n=Number(qty.replace(',','.'))||0;
  const price=quotes[ticker]?.price??0;
  const value=toEur(price*n,inst.currency,Date.now());
  const blocked=n<=0||busy||(side==='vente'&&n>held+1e-9);

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(blocked)return;
    setBusy(true);setError('');
    try{
      await qx.order(ticker,side,n);
      onDone?.(`${side==='achat'?'Achat':'Vente'} démo de ${fmtQty(n)} ${inst.name} enregistré.`);onClose();
    }catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };

  return <Sheet title={`${side==='achat'?'Acheter':'Vendre'} ${inst.name}`} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <Pills label="Sens de l’ordre" options={[{id:'achat',label:'Acheter'},{id:'vente',label:'Vendre'}]} value={side} onChange={v=>{setSide(v);setError('')}} className={`qx-side-${side}`}/>
      <div className="qx-sheet-asset"><AssetLogo symbol={ticker} size={40}/><div><b>{inst.name}</b><small>{tickerLine(ticker)}{held>0?` · tu en as ${fmtQty(held)}`:''}</small></div><b>{price?priceOf(ticker,price):'—'}</b></div>
      {side==='vente'&&held<=0?<p className="qx-note">Tu n’as pas de {inst.name} acheté à la main. Les positions d’Herzig et de l’agent se gèrent depuis leur plan ou leur stratégie.</p>:<>
        <label className="qx-field">Quantité{crypto?' (décimales possibles)':''}
          <span className="qx-input-wrap"><input inputMode="decimal" value={qty} onChange={e=>setQty(e.target.value.replace(/[^0-9.,]/g,'').slice(0,12))} placeholder={crypto?'0,01':'1'} autoFocus/>
            {side==='vente'&&<button type="button" className="qx-link" onClick={()=>setQty(String(held))}>Tout</button>}</span>
        </label>
        {side==='achat'&&<p className="qx-note">Après l’achat, fais glisser les poignées SL et TP depuis la ligne de ta position sur le graphique.</p>}
        {n>0&&<div className="qx-sheet-sum"><span>Montant estimé, frais de {fmtEur(value*FEE)} compris</span><b>{fmtEur(side==='achat'?value*(1+FEE):value*(1-FEE))}</b></div>}
      </>}
      {side==='achat'&&state&&<p className="qx-note">Liquidités : {fmtEur(state.portfolio.cash)} · démo, aucun ordre réel</p>}
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <button type="submit" className={`qx-submit ${side==='achat'?'':'red'}`} disabled={blocked}>{busy?'Envoi…':side==='achat'?`Acheter ${inst.name}`:`Vendre ${inst.name}`}</button>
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
/** Saisie d’un montant : milliers séparés par une espace insécable (« 10 000 »), virgule décimale gardée telle quelle. */
const groupDigits=(raw:string)=>{const [int,dec]=raw.split(/[.,]/);const g=int.replace(/\B(?=(\d{3})+(?!\d))/g,'\u00A0');return dec===undefined?g:`${g},${dec}`};
export const payLogo=(id:string)=>`/logos/pay/${id}.svg`;

/**
 * Ajouter ou retirer de l’argent fictif : aucun paiement, aucun vrai numéro. Cartes de démonstration : compte administrateur seulement
 * (le serveur vérifie le rôle) ; les autres comptes saisissent un montant, solde total plafonné à 100 000 €.
 */
export function CashSheet({direction:initial,onClose,onDone}:{direction:'ajout'|'retrait',onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx(),admin=useAccount().user?.role==='admin';
  const room=state?Math.max(0,100_000-valuation(state.portfolio,Date.now()).value):0;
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
    try{await qx.cash(direction,n,admin?chosen.id:'');onDone?.(admin?`${out?'Retrait':'Ajout'} de ${fmtEur(n)} · ${chosen.name} ${chosen.card?chosen.detail:''}`.trim():`${out?'Retrait':'Ajout'} de ${fmtEur(n)} (argent démo).`);onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };
  return <Sheet title={out?'Retirer':'Ajouter de l’argent'} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={submit}>
      <Pills label="Sens" options={[{id:'ajout',label:'Ajouter'},{id:'retrait',label:'Retirer'}]} value={direction} onChange={v=>{setDirection(v);setError('')}}/>
      <label className="qx-amount">
        <input inputMode="decimal" value={groupDigits(amount)} placeholder="0" autoFocus aria-label="Montant en euros" style={{width:`${Math.max(1,groupDigits(amount).length)+.3}ch`}}
          onChange={e=>setAmount(e.target.value.replace(/[^0-9.,]/g,'').replace(/^([^.,]*[.,]\d{0,2}).*$/,'$1').slice(0,9))}/><span>€</span>
      </label>
      <p className="qx-amount-sub">{out?`Disponible : ${fmtEur(cash)}`:admin?`Solde : ${fmtEur(cash)}`:`Tu peux encore ajouter ${fmtEur(Math.floor(room))} (solde total plafonné à 100 000 €)`}</p>
      <div className="qx-chips">{(out?[50,100,500]:[50,100,500,1000]).map(v=><button key={v} type="button" className={n===v?'on':''} onClick={()=>setAmount(String(v))}>{fmtEur(v,0)}</button>)}
        {out&&<button type="button" className={n===cash?'on':''} onClick={()=>setAmount(String(Math.floor(cash*100)/100))}>Tout</button>}</div>
      {admin&&<div role="radiogroup" aria-label={out?'Vers':'Depuis'} className="qx-methods">
        <span>{out?'Vers':'Depuis'}</span>
        {list.map(m=><button key={m.id} type="button" role="radio" aria-checked={chosen.id===m.id} className={chosen.id===m.id?'on':''} onClick={()=>setMethod(m.id)}>
          <img src={payLogo(m.id)} width={40} height={26} alt=""/><b>{m.name}</b><small>{m.detail}</small><i aria-hidden="true"/>
        </button>)}
      </div>}
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <button type="submit" className={`qx-submit ${out?'light':''}`} disabled={n<1||busy||(out&&n>cash)||(!out&&!admin&&n>room+1e-6)}>
        {busy?'Envoi…':n>=1?`${out?'Retirer':'Ajouter'} ${fmtEur(n)}`:out?'Retirer':'Ajouter'}</button>
      <p className="qx-note" style={{textAlign:'center'}}>Démo · aucun paiement réel</p>
    </form>
  </Sheet>;
}
