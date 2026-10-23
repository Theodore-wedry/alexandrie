import {useState, type FormEvent} from 'react';
import {fmtEur, fmtNum, fmtQty} from '../../lib/quantx/format';
import {FEE} from '../../lib/quantx/ledger';
import {useQuotes} from '../../lib/quantx/marketData';
import {instrument, toEur} from '../../lib/quantx/mock/sim';
import {priceOf, tickerLine} from '../../lib/quantx/display';
import {qx, useQx} from '../../lib/quantx/qx-client';
import type {Side} from '../../lib/quantx/types';
import {AssetLogo, Pills, Sheet} from './ui';

/** Champ de prix facultatif (stop loss, take profit), dans la devise de l’actif. */
function Level({label,hint,value,onChange,currency}:{label:string,hint:string,value:string,onChange:(v:string)=>void,currency:string}){
  return <label className="qx-field">{label}
    <span className="qx-input-wrap"><input inputMode="decimal" value={value} placeholder={hint} onChange={e=>onChange(e.target.value.replace(/[^0-9.,]/g,'').slice(0,12))}/><span className="qx-muted">{currency==='USD'?'$':'€'}</span></span>
  </label>;
}
const parse=(v:string)=>v.trim()?Number(v.replace(',','.'))||NaN:undefined;

/**
 * Ordre manuel sur l’actif du graphique, toujours en démo : le serveur fixe le prix et les frais (0,1 %).
 * À l’achat, stop loss et take profit facultatifs : le serveur vend la position quand l’un des deux est touché.
 */
export function OrderSheet({side:initialSide,ticker,onClose,onDone}:{side:Side,ticker:string,onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx(),quotes=useQuotes();
  const [side,setSide]=useState<Side>(initialSide);
  const [qty,setQty]=useState('');
  const [sl,setSl]=useState(''),[tp,setTp]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const inst=instrument(ticker),crypto=inst.kind==='crypto';
  const held=state?.portfolio.positions.find(p=>p.ticker===ticker&&p.source==='manuel')?.qty??0;
  const n=Number(qty.replace(',','.'))||0;
  const price=quotes[ticker]?.price??0;
  const value=toEur(price*n,inst.currency,Date.now());
  const levels={sl:parse(sl),tp:parse(tp)};
  const levelError=levels.sl!==undefined&&!(levels.sl>0&&levels.sl<price)?'Le stop loss doit être sous le cours actuel.'
    :levels.tp!==undefined&&!(levels.tp>price)?'Le take profit doit être au-dessus du cours actuel.':'';
  const blocked=n<=0||busy||(side==='vente'&&n>held+1e-9)||(side==='achat'&&levelError!=='');

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(blocked)return;
    setBusy(true);setError('');
    try{
      await qx.order(ticker,side,n,side==='achat'?{...(levels.sl!==undefined?{sl:levels.sl}:{}),...(levels.tp!==undefined?{tp:levels.tp}:{})}:{});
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
        {side==='achat'&&<div className="qx-grid2">
          <Level label="Stop loss" hint={price?fmtNum(price*.95,inst.decimals):''} value={sl} onChange={setSl} currency={inst.currency}/>
          <Level label="Take profit" hint={price?fmtNum(price*1.1,inst.decimals):''} value={tp} onChange={setTp} currency={inst.currency}/>
        </div>}
        {side==='achat'&&levelError&&<p className="qx-error">{levelError}</p>}
        {n>0&&<div className="qx-sheet-sum"><span>Montant estimé, frais de {fmtEur(value*FEE)} compris</span><b>{fmtEur(side==='achat'?value*(1+FEE):value*(1-FEE))}</b></div>}
      </>}
      {side==='achat'&&state&&<p className="qx-note">Liquidités : {fmtEur(state.portfolio.cash)} · démo, aucun ordre réel</p>}
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <button type="submit" className={`qx-submit ${side==='achat'?'':'red'}`} disabled={blocked}>{busy?'Envoi…':side==='achat'?`Acheter ${inst.name}`:`Vendre ${inst.name}`}</button>
    </form>
  </Sheet>;
}

/** Modifier ou retirer le stop loss / take profit d’une position manuelle. */
export function BracketSheet({ticker,onClose,onDone}:{ticker:string,onClose:()=>void,onDone?:(msg:string)=>void}){
  const state=useQx(),quotes=useQuotes();
  const inst=instrument(ticker),cur=state?.brackets.find(b=>b.ticker===ticker);
  const [sl,setSl]=useState(cur?.sl!==undefined?String(cur.sl):''),[tp,setTp]=useState(cur?.tp!==undefined?String(cur.tp):'');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const price=quotes[ticker]?.price??0;
  const save=async(clear=false)=>{
    setBusy(true);setError('');
    const a=clear?undefined:parse(sl),b=clear?undefined:parse(tp);
    try{await qx.bracket(ticker,a??null,b??null);onDone?.(clear||(a===undefined&&b===undefined)?'Stop loss et take profit retirés.':'Stop loss / take profit enregistrés.');onClose()}
    catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };
  return <Sheet title={`Protéger ${inst.name}`} onClose={onClose}>
    <form className="qx-sheet-grid" onSubmit={e=>{e.preventDefault();void save()}}>
      <div className="qx-sheet-asset"><AssetLogo symbol={ticker} size={40}/><div><b>{inst.name}</b><small>Cours actuel</small></div><b>{price?priceOf(ticker,price):'—'}</b></div>
      <div className="qx-grid2">
        <Level label="Stop loss" hint={price?fmtNum(price*.95,inst.decimals):''} value={sl} onChange={setSl} currency={inst.currency}/>
        <Level label="Take profit" hint={price?fmtNum(price*1.1,inst.decimals):''} value={tp} onChange={setTp} currency={inst.currency}/>
      </div>
      <p className="qx-note">Quand le cours touche l’un des deux, toute la position est vendue (démo).</p>
      {error&&<p className="qx-error" role="alert">{error}</p>}
      <div className="qx-sheet-actions">
        {cur&&<button type="button" className="qx-btn ghost" disabled={busy} onClick={()=>void save(true)}>Retirer</button>}
        <button type="submit" className="qx-btn light" disabled={busy}>{busy?'Envoi…':'Enregistrer'}</button>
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
/** Saisie d’un montant : milliers séparés par une espace insécable (« 10 000 »), virgule décimale gardée telle quelle. */
const groupDigits=(raw:string)=>{const [int,dec]=raw.split(/[.,]/);const g=int.replace(/\B(?=(\d{3})+(?!\d))/g,'\u00A0');return dec===undefined?g:`${g},${dec}`};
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
        <input inputMode="decimal" value={groupDigits(amount)} placeholder="0" autoFocus aria-label="Montant en euros" style={{width:`${Math.max(1,groupDigits(amount).length)+.3}ch`}}
          onChange={e=>setAmount(e.target.value.replace(/[^0-9.,]/g,'').replace(/^([^.,]*[.,]\d{0,2}).*$/,'$1').slice(0,9))}/><span>€</span>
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
