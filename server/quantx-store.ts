import {CAPITAL_DEFAULT, LEGACY_KINDS, bandOf, type BrokerId, type ChartLayout, type HerzigScreen, type QxAlert, type QxBracket, type QxIndicator, type QxMessage, type QxPlan, type QxProfile, type QxReport, type RiskProfile} from '../src/lib/quantx/model.ts';
import {freshAgent} from '../src/lib/quantx/agent-engine.ts';
import type {AgentState, AutoBook, Deposit, OrderSource, PortfolioState, Strategy, Trade} from '../src/lib/quantx/types.ts';
import {emptyStored, SCREENS, type QxStored} from './quantx-model.ts';
import type {Store} from './store.ts';
import {SERVICE, type Supabase} from './supabase.ts';

/**
 * Stockage de QuantX, une seule interface pour les deux modes (piège n° 1 du projet) :
 * fichier JSON (data/alexandrie.json) sans Supabase, tables `quantx_*` avec Supabase.
 * `save` n’écrit que ce qui a changé ; le portefeuille passe par un verrou optimiste (`version`).
 */
export type QuantXStore={
  load:(userId:string)=>Promise<QxStored>,
  /** false : le portefeuille a été modifié entre-temps (autre onglet) ; rien n’a été écrit pour lui. */
  save:(userId:string,next:QxStored,prev:QxStored)=>Promise<boolean>,
  logo:{get:(symbol:string)=>Promise<{type:string,data:string}|null>,put:(symbol:string,type:string,data:string)=>Promise<void>},
};

/** Indicateurs rangés dans la table d’origine (quatre types, période seule) ; les autres vont dans le JSON de l’agent (Supabase). */
const inTable=(i:QxIndicator)=>(LEGACY_KINDS as readonly string[]).includes(i.kind)&&!i.params;
const extra=(s:QxStored)=>JSON.stringify(s.indicators.filter(i=>!inTable(i)));
const portfolioChanged=(a:QxStored,b:QxStored)=>a.portfolio!==b.portfolio||a.agent!==b.agent||a.viaApp!==b.viaApp||a.brackets!==b.brackets||a.layouts!==b.layouts||a.seen!==b.seen||extra(a)!==extra(b);

/* ───────── Mode fichier ───────── */

export function fileQuantX(store:Store):QuantXStore{
  const all=()=>store.data.quantx??={};
  const logos=new Map<string,{type:string,data:string}>();
  return {
    async load(userId){return structuredClone({...emptyStored(),...all()[userId]})},
    async save(userId,next,prev){
      const cur=all()[userId];
      if(portfolioChanged(next,prev)&&(cur?.version??0)!==prev.version)return false;
      all()[userId]=structuredClone({...next,version:portfolioChanged(next,prev)?prev.version+1:prev.version});
      store.save();
      return true;
    },
    logo:{get:async s=>logos.get(s)??null,put:async(s,type,data)=>{logos.set(s,{type,data})}},
  };
}

/* ───────── Mode Supabase (clé secrète, filtre explicite sur user_id) ───────── */

const iso=(ms:number)=>new Date(ms).toISOString();
const ms=(s:string|null|undefined)=>s?new Date(s).getTime():0;
const enc=encodeURIComponent;
type ProfileRow={first_name:string,last_name:string,sectors:string[],risk:RiskProfile,start_band:string,monthly_eur:number,horizon:string,experience:string,watchlist:string[],ack_at:string,created_at:string,updated_at:string};
type PortfolioRow={version:number,initial_eur:number,cash_eur:number,started_at:string,deposits:Deposit[],agent:AgentState|Record<string,never>,via_app:boolean};
type PositionRow={ticker:string,source:OrderSource,qty:number,avg_price:number,cost_eur:number,opened_at:string,strategy_id:string|null,reason:string|null};
type OrderRow={id:string,at:string,ticker:string,side:'achat'|'vente',qty:number,price:number,currency:'EUR'|'USD',value_eur:number,fee_eur:number,pnl_eur:number|null,source:OrderSource,reason:string|null,strategy_id:string|null};
type IndicatorRow={id:string,name:string,kind:QxIndicator['kind'],period:number,color:string,created_at:string};
type AlertRow={id:string,ticker:string,kind:QxAlert['kind'],value:number,timeframe:string,created_at:string,triggered_at:string|null};

const profileRow=(userId:string,p:QxProfile)=>({user_id:userId,first_name:p.firstName,last_name:p.lastName,sectors:p.sectors,risk:p.risk,start_band:String(p.startCapital),monthly_eur:p.monthly,
  horizon:p.horizon,experience:p.experience,watchlist:p.watchlist,ack_at:iso(p.ackAt),created_at:iso(p.created)});
const fromProfile=(r:ProfileRow):QxProfile=>({firstName:r.first_name,lastName:r.last_name,sectors:r.sectors??[],risk:r.risk,...(/^\d+$/.test(r.start_band)?{startCapital:Number(r.start_band),startBand:bandOf(Number(r.start_band))}:{startCapital:CAPITAL_DEFAULT,startBand:r.start_band}),monthly:r.monthly_eur,horizon:r.horizon,
  experience:r.experience,watchlist:r.watchlist??[],ackAt:ms(r.ack_at),created:ms(r.created_at),updated:ms(r.updated_at)});
const fromOrder=(r:OrderRow):Trade=>({id:r.id,at:ms(r.at),ticker:r.ticker,side:r.side,qty:Number(r.qty),price:Number(r.price),currency:r.currency,valueEur:Number(r.value_eur),feeEur:Number(r.fee_eur),
  ...(r.pnl_eur!==null?{pnlEur:Number(r.pnl_eur)}:{}),source:r.source,...(r.reason?{reason:r.reason}:{}),...(r.strategy_id?{strategy:r.strategy_id}:{})});
const fromPosition=(r:PositionRow)=>({ticker:r.ticker,qty:Number(r.qty),avg:Number(r.avg_price),costEur:Number(r.cost_eur),openedAt:ms(r.opened_at),source:r.source,
  ...(r.strategy_id?{strategy:r.strategy_id}:{}),...(r.reason?{reason:r.reason}:{})});

/** Liste par identifiant : lignes à écrire (nouvelles ou modifiées) et identifiants à supprimer. */
function diff<T>(next:T[],prev:T[],key:(x:T)=>string){
  const before=new Map(prev.map(x=>[key(x),JSON.stringify(x)]));
  const keys=new Set(next.map(key));
  return {upsert:next.filter(x=>before.get(key(x))!==JSON.stringify(x)),remove:[...before.keys()].filter(k=>!keys.has(k))};
}

export function supabaseQuantX(sb:Supabase):QuantXStore{
  const sel=<T>(table:string,query:string)=>sb.rest.select<T>(table,query,SERVICE);
  const upsert=(table:string,rows:unknown[])=>rows.length?sb.rest.insert(table,rows,SERVICE,{upsert:true,returning:false}).then(()=>undefined):Promise.resolve();
  const remove=(table:string,userId:string,column:string,ids:string[])=>ids.length?sb.rest.delete(table,`user_id=eq.${enc(userId)}&${column}=in.(${ids.map(i=>`"${i}"`).join(',')})`,SERVICE).then(()=>undefined):Promise.resolve();

  return {
    async load(userId){
      const u=`user_id=eq.${enc(userId)}`;
      const [profiles,portfolios,positions,orders,strategies,indicators,alerts,accounts,plans,reports,threads]=await Promise.all([
        sel<ProfileRow>('quantx_profiles',`select=*&${u}`),
        sel<PortfolioRow>('quantx_portfolios',`select=version,initial_eur,cash_eur,started_at,deposits,agent,via_app&${u}`),
        sel<PositionRow>('quantx_positions',`select=ticker,source,qty,avg_price,cost_eur,opened_at,strategy_id,reason&${u}`),
        sel<OrderRow>('quantx_orders',`select=id,at,ticker,side,qty,price,currency,value_eur,fee_eur,pnl_eur,source,reason,strategy_id&${u}&order=at.desc&limit=2000`),
        sel<{data:Strategy}>('quantx_strategies',`select=data&${u}&order=created_at.asc`),
        sel<IndicatorRow>('quantx_indicators',`select=id,name,kind,period,color,created_at&${u}&order=created_at.asc`),
        sel<AlertRow>('quantx_alerts',`select=id,ticker,kind,value,timeframe,created_at,triggered_at&${u}&order=created_at.asc`),
        sel<{provider:BrokerId,connected_at:string}>('quantx_accounts',`select=provider,connected_at&${u}`),
        sel<{data:QxPlan}>('quantx_plans',`select=data&${u}&order=created_at.desc`),
        sel<{week:string,perf_pct:number,body:string,created_at:string}>('quantx_reports',`select=week,perf_pct,body,created_at&${u}&order=week.desc&limit=26`),
        sel<{screen:HerzigScreen,messages:QxMessage[]}>('quantx_threads',`select=screen,messages&${u}`),
      ]);
      const p=portfolios[0];
      // Stop loss / take profit, graphiques, indicateurs de la bibliothèque et aides vues rangés dans le JSON de l’agent (même ligne, même verrou), sans colonne de plus.
      const {brackets=[],layouts={},indicators:extraIndicators=[],auto,seen=[],...rawAgent}=(p?.agent??{}) as Record<string,unknown>&{brackets?:QxBracket[],layouts?:Record<string,ChartLayout>,indicators?:QxIndicator[],auto?:AutoBook,seen?:string[]};
      const portfolio:PortfolioState|null=p?{v:1,startedAt:ms(p.started_at),initial:Number(p.initial_eur),cash:Number(p.cash_eur),
        positions:positions.map(fromPosition),trades:orders.map(fromOrder).reverse(),...(p.deposits?.length?{deposits:p.deposits}:{}),...(auto?{auto}:{})}:null;
      const agent=p&&'v' in rawAgent?rawAgent as unknown as AgentState:freshAgent();
      return {
        ...emptyStored(),version:p?.version??0,profile:profiles[0]?fromProfile(profiles[0]):null,portfolio,agent,brackets,layouts,seen,viaApp:p?.via_app??false,
        strategies:strategies.map(s=>s.data),
        indicators:[...indicators.map(r=>({id:r.id,name:r.name,kind:r.kind,period:r.period,color:r.color,created:ms(r.created_at)})),...extraIndicators].sort((a,b)=>a.created-b.created),
        alerts:alerts.map(r=>({id:r.id,ticker:r.ticker,kind:r.kind,value:Number(r.value),timeframe:r.timeframe,created:ms(r.created_at),...(r.triggered_at?{triggeredAt:ms(r.triggered_at)}:{})})),
        accounts:accounts.map(a=>({provider:a.provider,connectedAt:ms(a.connected_at)})),
        plans:plans.map(x=>x.data),
        reports:reports.map(r=>({week:r.week,perfPct:Number(r.perf_pct),text:r.body,created:ms(r.created_at)}) as QxReport),
        threads:Object.fromEntries(threads.map(t=>[t.screen,t.messages??[]])),
      };
    },

    async save(userId,next,prev){
      if(portfolioChanged(next,prev)&&next.portfolio){
        const pf=next.portfolio,known=new Set(prev.portfolio?.trades.map(t=>t.id)??[]);
        const version=await sb.rpc<number|null>('quantx_commit',{
          p_user:userId,p_version:prev.version,
          p_portfolio:{initial:pf.initial,cash:pf.cash,startedAt:pf.startedAt,deposits:pf.deposits??[],agent:{...next.agent,brackets:next.brackets,layouts:next.layouts,indicators:next.indicators.filter(i=>!inTable(i)),seen:next.seen??[],...(pf.auto?{auto:pf.auto}:{})},viaApp:next.viaApp},
          p_positions:pf.positions,p_orders:pf.trades.filter(t=>!known.has(t.id)).slice(-500),
        },SERVICE);
        if(version===null)return false;
      }
      const writes:Promise<void>[]=[];
      if(next.profile&&next.profile!==prev.profile)writes.push(upsert('quantx_profiles',[profileRow(userId,next.profile)]));
      const lists:[string,string,(x:never)=>string,(x:never)=>unknown,unknown[],unknown[]][]=[
        ['quantx_strategies','id',(s:Strategy)=>s.id,(s:Strategy)=>({id:s.id,user_id:userId,status:s.status??'brouillon',data:s,created_at:iso(s.created)}),next.strategies,prev.strategies],
        ['quantx_indicators','id',(i:QxIndicator)=>i.id,(i:QxIndicator)=>({id:i.id,user_id:userId,name:i.name,kind:i.kind,period:i.period,color:i.color,created_at:iso(i.created)}),next.indicators.filter(inTable),prev.indicators.filter(inTable)],
        ['quantx_alerts','id',(a:QxAlert)=>a.id,(a:QxAlert)=>({id:a.id,user_id:userId,ticker:a.ticker,kind:a.kind,value:a.value,timeframe:a.timeframe,created_at:iso(a.created),triggered_at:a.triggeredAt?iso(a.triggeredAt):null}),next.alerts,prev.alerts],
        ['quantx_accounts','provider',(a:{provider:string})=>a.provider,(a:{provider:string,connectedAt:number})=>({user_id:userId,provider:a.provider,connected_at:iso(a.connectedAt)}),next.accounts,prev.accounts],
        ['quantx_plans','id',(p:QxPlan)=>p.id,(p:QxPlan)=>({id:p.id,user_id:userId,status:p.status,data:p,next_contribution:p.nextContribution?iso(p.nextContribution):null,created_at:iso(p.created)}),next.plans,prev.plans],
        ['quantx_reports','week',(r:QxReport)=>r.week,(r:QxReport)=>({user_id:userId,week:r.week,perf_pct:r.perfPct,body:r.text,created_at:iso(r.created)}),next.reports,prev.reports],
      ];
      for(const [table,column,key,row,a,b] of lists){
        const d=diff(a as never[],b as never[],key);
        writes.push(upsert(table,d.upsert.map(row)),remove(table,userId,column,d.remove));
      }
      for(const screen of SCREENS)if(next.threads[screen]!==prev.threads[screen])
        writes.push(upsert('quantx_threads',[{user_id:userId,screen,messages:next.threads[screen]??[],updated_at:iso(Date.now())}]));
      await Promise.all(writes);
      return true;
    },

    logo:{
      async get(symbol){const r=await sel<{content_type:string,data:string}>('quantx_logo_cache',`select=content_type,data&symbol=eq.${enc(symbol)}`).catch(()=>[]);return r[0]?{type:r[0].content_type,data:r[0].data}:null},
      async put(symbol,type,data){await upsert('quantx_logo_cache',[{symbol,content_type:type,data,fetched_at:iso(Date.now())}]).catch(()=>undefined)},
    },
  };
}
