import {useState, type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {useAccount} from '../../lib/account';
import {EXPERIENCES, HORIZONS, RISK_PROFILES, SECTORS, START_BANDS, type RiskProfile} from '../../lib/quantx/model';
import {qx} from '../../lib/quantx/qx-client';
import {HerzigMark, HerzigName, Wordmark} from './ui';

const PERKS=['Un plan construit pour toi, selon tes goûts et ton budget','Herzig prend les positions en démo et t’explique pourquoi','Un compte rendu clair chaque lundi'];

/**
 * Premier passage dans QuantX : le profil d’investisseur, enregistré par le serveur, sert de contexte à Herzig.
 * Le compte Alexandrie existe déjà : pas de nouvel e-mail ni de mot de passe à créer.
 */
export function Inscription({nav}:{nav:(p:string)=>void}){
  const account=useAccount().user;
  const [first,...rest]=(account?.name??'').trim().split(/\s+/);
  const [f,setF]=useState({firstName:first??'',lastName:rest.join(' '),sectors:['Tech'] as string[],risk:'equilibre' as RiskProfile,startBand:START_BANDS[1] as string,monthly:'',horizon:'5 ans',experience:'Un peu',ack:false});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const set=<K extends keyof typeof f>(k:K,v:(typeof f)[K])=>setF(x=>({...x,[k]:v}));
  const ready=f.firstName.trim()!==''&&f.sectors.length>0&&f.ack;
  const label=!f.firstName.trim()?'Indique ton prénom':!f.sectors.length?'Choisis au moins un secteur':!f.ack?'Coche la case pour continuer':'Créer mon profil et parler à Herzig';

  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(!ready||busy)return;
    setBusy(true);setError('');
    try{
      await qx.saveProfile({firstName:f.firstName.trim(),lastName:f.lastName.trim(),sectors:f.sectors,risk:f.risk,startBand:f.startBand,monthly:Number(f.monthly)||0,horizon:f.horizon,experience:f.experience,ack:f.ack});
      nav('/quantx/herzig');
    }catch(err){setError(err instanceof Error?err.message:String(err));setBusy(false)}
  };

  return <div className="qx-signup">
    <aside className="qx-signup-aside">
      <Wordmark/>
      <div className="qx-signup-who"><HerzigMark size={56}/><div><b><HerzigName/></b><small>Ton trader</small></div></div>
      <h1>Un trader qui investit avec toi.</h1>
      <p>Dis à Herzig qui tu es et comment tu veux investir. Il construit ton plan, prend les positions en démo et t’explique chaque décision.</p>
      <div className="qx-perks">{PERKS.map(p=><div key={p}><span aria-hidden="true"><Check size={12} strokeWidth={3}/></span>{p}</div>)}</div>
    </aside>

    <form className="qx-form" aria-label="Créer ton profil QuantX" onSubmit={submit}>
      <section aria-label="Toi">
        <div className="qx-step"><span>1</span><h2>Toi</h2></div>
        <div className="qx-grid2">
          <label className="qx-field">Prénom<input className="qx-input" value={f.firstName} onChange={e=>set('firstName',e.target.value)} autoComplete="given-name" maxLength={60}/></label>
          <label className="qx-field">Nom<input className="qx-input" value={f.lastName} onChange={e=>set('lastName',e.target.value)} autoComplete="family-name" maxLength={60}/></label>
        </div>
        {account?.email&&<p>Profil rattaché à ton compte Alexandrie ({account.email}) : rien d’autre à créer.</p>}
      </section>

      <section aria-label="Secteurs préférés">
        <div className="qx-step"><span>2</span><h2>Les secteurs que tu préfères</h2></div>
        <p>Choisis-en autant que tu veux. Herzig s’en sert pour orienter ton plan.</p>
        <div role="group" aria-label="Secteurs" className="qx-choices">
          {SECTORS.map(s=>{const on=f.sectors.includes(s);return <button key={s} type="button" aria-pressed={on} className={`qx-choice ${on?'on':''}`}
            onClick={()=>set('sectors',on?f.sectors.filter(x=>x!==s):[...f.sectors,s])}>{s}</button>})}
        </div>
      </section>

      <section aria-label="Ta façon d’investir">
        <div className="qx-step"><span>3</span><h2>Comment tu veux jouer avec ton argent</h2></div>
        <div role="radiogroup" aria-label="Profil" className="qx-grid2">
          {RISK_PROFILES.map(p=>{const on=f.risk===p.id;return <button key={p.id} type="button" role="radio" aria-checked={on} className={`qx-profile ${on?'on':''}`} onClick={()=>set('risk',p.id)}>
            <b>{p.label}</b><span>{p.desc}</span>
            <span className="qx-gauge" aria-label={`Risque ${p.level} sur 4`}>{[1,2,3,4].map(i=><i key={i} className={i<=p.level?'on':''}/>)}</span>
          </button>})}
        </div>
      </section>

      <section aria-label="Ton budget">
        <div className="qx-step"><span>4</span><h2>Ton budget</h2></div>
        <div className="qx-field">Pour démarrer
          <div role="radiogroup" aria-label="Montant de départ" className="qx-choices">
            {START_BANDS.map(b=><button key={b} type="button" role="radio" aria-checked={f.startBand===b} className={`qx-choice ${f.startBand===b?'on':''}`} onClick={()=>set('startBand',b)}>{b}</button>)}
          </div>
        </div>
        <div className="qx-grid2">
          <label className="qx-field">Chaque mois (facultatif)
            <span className="qx-input-wrap"><input inputMode="numeric" value={f.monthly} placeholder="0" onChange={e=>set('monthly',e.target.value.replace(/[^0-9]/g,'').slice(0,6))}/><span className="qx-muted">€</span></span>
          </label>
          <div className="qx-field">Pour dans
            <div role="radiogroup" aria-label="Horizon" className="qx-horizons">
              {HORIZONS.map(h=><button key={h} type="button" role="radio" aria-checked={f.horizon===h} className={`qx-choice ${f.horizon===h?'on':''}`} onClick={()=>set('horizon',h)}>{h}</button>)}
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Ton expérience">
        <div className="qx-step"><span>5</span><h2>Tu as déjà investi ?</h2></div>
        <div role="radiogroup" aria-label="Expérience" className="qx-choices">
          {EXPERIENCES.map(x=><button key={x} type="button" role="radio" aria-checked={f.experience===x} className={`qx-choice ${f.experience===x?'on':''}`} onClick={()=>set('experience',x)}>{x}</button>)}
        </div>
      </section>

      <div className="qx-form-end">
        <label className="qx-ack"><input type="checkbox" checked={f.ack} onChange={e=>set('ack',e.target.checked)}/>
          J’ai compris que QuantX est en version test : Herzig prend les positions en démo, et ses propositions ne sont pas un conseil en investissement.</label>
        {error&&<p className="qx-error" role="alert">{error}</p>}
        <button type="submit" className="qx-submit" disabled={!ready||busy}>{busy?'Création…':label}</button>
        <p className="qx-form-note">Tu pourras changer ces réponses plus tard en parlant à Herzig.</p>
      </div>
    </form>
  </div>;
}
