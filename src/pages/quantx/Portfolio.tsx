import {useMemo, useState} from 'react';
import {RotateCcw, Wallet} from 'lucide-react';
import {ConfirmModal} from '../../components/Modal';
import {resetAgent} from '../../lib/quantx/aiAgent';
import {fmtDayTime, fmtEur, fmtPct, fmtQty, fmtSignedEur} from '../../lib/quantx/format';
import {equityCurve, valuation} from '../../lib/quantx/ledger';
import {getInstrument, useQuotes} from '../../lib/quantx/marketData';
import {placeOrder, resetPortfolio, usePortfolio} from '../../lib/quantx/portfolio';
import {CompareChart, Donut} from './charts';
import {assetPath, fmtQuote} from './Markets';
import {Delta, Empty, Kpi, Panel, Segmented, Skeleton, tone, useNow} from './ui';

type Nav=(path:string)=>void;
const PALETTE=['var(--qx-c1)','var(--qx-c2)','var(--qx-c3)','var(--qx-c4)','var(--qx-c5)','var(--qx-c6)','var(--qx-c7)'];
const SPANS={'1J':86_400_000,'1S':7*86_400_000,'1M':30*86_400_000,Tout:Infinity} as const;
type Span=keyof typeof SPANS;

export function PortfolioView({nav}:{nav:Nav}){
  const pf=usePortfolio(),quotes=useQuotes(),now=useNow(30_000);
  const [span,setSpan]=useState<Span>('Tout');
  const [side,setSide]=useState<'tout'|'achat'|'vente'>('tout');
  const [source,setSource]=useState<'tout'|'agent'|'manuel'>('tout');
  const [confirm,setConfirm]=useState(false);
  const [error,setError]=useState('');
  const ready=Object.keys(quotes).length>0;
  const v=ready?valuation(pf,Date.now(),quotes):null;
  const curve=useMemo(()=>equityCurve(pf,now-SPANS[span],now),[pf,now,span]);
  const intraday=curve.length>1&&curve.at(-1)!.t-curve[0].t<2*86_400_000;
  const trades=[...pf.trades].reverse().filter(t=>(side==='tout'||t.side===side)&&(source==='tout'||t.source===source));
  const slices=v?[...v.rows.slice(0,6).map((r,i)=>({key:r.ticker,label:getInstrument(r.ticker)!.label,value:r.valueEur,color:PALETTE[i]})),
    ...(v.rows.length>6?[{key:'autres',label:'Autres',value:v.rows.slice(6).reduce((n,r)=>n+r.valueEur,0),color:PALETTE[6]}]:[]),
    {key:'cash',label:'Liquidités',value:v.cash,color:'var(--qx-cash)'}].filter(s=>s.value>0.005):[];
  const sell=async(ticker:string,qty:number,src:'agent'|'manuel')=>{try{setError('');await placeOrder({ticker,side:'vente',qty,source:src})}catch(e){setError((e as Error).message)}};
  return <div className="qx-grid portfolio">
    <div className="qx-col-full">
      {!v?<div className="qx-kpis"><Skeleton rows={2} height={26}/><Skeleton rows={2} height={26}/></div>:<div className="qx-kpis qx-pf-kpis">
        <Kpi label="Capital de départ" value={fmtEur(pf.initial,0)} sub={`Depuis le ${fmtDayTime(pf.startedAt)}`}/>
        <Kpi className="lead" label="Valeur actuelle" value={fmtEur(v.value)} sub={`Liquidités ${fmtEur(v.cash)}`}/>
        <Kpi label="Gain / perte total" value={<span className={tone(v.pnl)}>{fmtSignedEur(v.pnl)}</span>} sub={<Delta value={v.pnlPct}/>}/>
        <Kpi label="Gain / perte du jour" value={<span className={tone(v.dayPnl)}>{fmtSignedEur(v.dayPnl)}</span>} sub={<Delta value={v.dayPct}/>}/>
      </div>}
    </div>
    <div className="qx-col-main">
      <Panel id="qx-curve" title="Évolution" kicker="Comparée au CAC 40, même point de départ" actions={<Segmented small label="Période" value={span} onChange={setSpan} options={Object.keys(SPANS) as Span[]}/>}>
        {!v?<Skeleton rows={1} height={220}/>:<CompareChart points={curve} labels={['Portefeuille','CAC 40']} format={n=>fmtEur(n,0)} intraday={intraday}/>}
      </Panel>
    </div>
    <div className="qx-col-side">
      <Panel id="qx-alloc" title="Répartition">
        {!v?<Skeleton rows={5}/>:<Donut slices={slices} center={<><small>Investi</small><strong className="num">{fmtPct(v.value?v.invested/v.value*100:0,0).replace('+','')}</strong></>}
          legend={(s,pct)=><><span>{s.label}</span><b className="num">{fmtEur(s.value,0)}</b><small className="num">{pct.toFixed(1).replace('.',',')} %</small></>}/>}
      </Panel>
    </div>
    <div className="qx-col-full">
      <Panel id="qx-positions" title="Positions ouvertes" kicker={v?`${v.rows.length} ligne${v.rows.length>1?'s':''}`:undefined}>
        {error&&<p className="qx-notice" role="alert">{error}</p>}
        {!v?<Skeleton rows={4} height={22}/>:!pf.positions.length?<Empty icon={<Wallet size={18}/>} title="Aucune position ouverte" text="Passe un ordre fictif depuis la fiche d’un actif, ou lance l’agent."
          action={<button className="qx-btn" onClick={()=>nav('/quantx')}>Explorer les marchés</button>}/>
        :<div className="qx-table-wrap"><table className="qx-table">
          <thead><tr><th>Actif</th><th className="r">Quantité</th><th className="r">Prix d’entrée</th><th className="r">Prix actuel</th><th className="r">Valeur</th><th className="r">Gain / perte</th><th className="r hide-sm">Poids</th><th className="hide-sm">Source</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{pf.positions.map(p=>{const i=getInstrument(p.ticker)!,row=v.rows.find(r=>r.ticker===p.ticker)!,price=row.price,value=row.valueEur*p.qty/row.qty,pnl=value-p.costEur;
            return <tr key={`${p.ticker}-${p.source}`}>
              <td><button className="qx-asset" onClick={()=>nav(assetPath(p.ticker))}><b>{i.label}</b><span>{i.name}</span></button></td>
              <td className="r num">{fmtQty(p.qty)}</td>
              <td className="r num">{fmtQuote(i,p.avg)}</td>
              <td className="r num">{fmtQuote(i,price)}</td>
              <td className="r num">{fmtEur(value)}</td>
              <td className="r"><span className={`num ${tone(pnl)}`}>{fmtSignedEur(pnl)}</span> <Delta value={(value/p.costEur-1)*100}/></td>
              <td className="r num hide-sm">{fmtPct(value/v.value*100,1).replace('+','')}</td>
              <td className="hide-sm"><span className={`qx-tag ${p.source}`}>{p.source==='agent'?'Agent':'Manuel'}</span></td>
              <td className="r"><button className="qx-btn small" onClick={()=>sell(p.ticker,p.qty,p.source)}>Vendre</button></td>
            </tr>})}</tbody>
        </table></div>}
      </Panel>
    </div>
    <div className="qx-col-full">
      <Panel id="qx-history" title="Historique des ordres" kicker={`${pf.trades.length} ordre${pf.trades.length>1?'s':''}`}
        actions={<><Segmented small label="Sens" value={side} onChange={setSide} options={[{id:'tout',label:'Tous'},{id:'achat',label:'Achats'},{id:'vente',label:'Trades fermés'}]}/>
          <Segmented small label="Source" value={source} onChange={setSource} options={[{id:'tout',label:'Toutes'},{id:'agent',label:'Agent'},{id:'manuel',label:'Manuel'}]}/></>}>
        {!trades.length?<Empty title={pf.trades.length?'Aucun ordre pour ce filtre':'Aucun ordre passé'} text={pf.trades.length?'Change les filtres pour voir les autres ordres.':'Tes ordres et ceux de l’agent s’afficheront ici.'}/>
        :<div className="qx-table-wrap"><table className="qx-table">
          <thead><tr><th>Date</th><th>Actif</th><th>Sens</th><th className="r">Quantité</th><th className="r">Prix</th><th className="r">Montant</th><th className="r hide-sm">Frais</th><th className="r">Résultat</th><th className="hide-sm">Source</th></tr></thead>
          <tbody>{trades.slice(0,200).map(t=>{const i=getInstrument(t.ticker)!;return <tr key={t.id} title={t.reason}>
            <td className="num nowrap">{fmtDayTime(t.at)}</td>
            <td><b>{i.label}</b></td>
            <td><span className={`qx-side ${t.side}`}>{t.side==='achat'?'▲ Achat':'▼ Vente'}</span></td>
            <td className="r num">{fmtQty(t.qty)}</td>
            <td className="r num">{fmtQuote(i,t.price)}</td>
            <td className="r num">{fmtEur(t.valueEur)}</td>
            <td className="r num hide-sm">{fmtEur(t.feeEur)}</td>
            <td className="r num">{t.pnlEur===undefined?<span className="qx-muted">—</span>:<span className={tone(t.pnlEur)}>{fmtSignedEur(t.pnlEur)}</span>}</td>
            <td className="hide-sm"><span className={`qx-tag ${t.source}`}>{t.source==='agent'?'Agent':'Manuel'}</span></td>
          </tr>})}</tbody>
        </table></div>}
      </Panel>
    </div>
    <div className="qx-col-full qx-reset">
      <button className="qx-btn danger" onClick={()=>setConfirm(true)}><RotateCcw size={14}/>Réinitialiser le portefeuille démo</button>
    </div>
    {confirm&&<ConfirmModal danger title="Réinitialiser le portefeuille démo ?" body="Positions et historique des ordres seront effacés, et le capital revient à 10 000 € fictifs. L’agent est arrêté et son journal remis à zéro. Tes stratégies enregistrées sont conservées."
      confirm="Réinitialiser" onConfirm={()=>{resetAgent();resetPortfolio()}} onClose={()=>setConfirm(false)}/>}
  </div>;
}
