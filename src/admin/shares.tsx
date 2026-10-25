import {useState} from 'react';
import {Copy, Download, Link2, Plus, Trash2} from 'lucide-react';
import {fmtDateTime, request} from './api';
import {Badge, Card, Confirm, LoadError, Loading, Notice, PageHeader, Stat, StatGrid, useLoad} from './ui';
import {GOAL_LABEL, MAX_INVITES, euros, tierMin} from '../lib/shares/config';

/**
 * Actions Alexandrie : invitations à la page privée /actionnaires et intentions sans engagement.
 * Données de /api/shares/admin, réservées à l’administrateur par le serveur. Aucun paiement n’existe.
 */
type Intent={id:string,firstName:string,email:string,qty:number,amountCents:number,status:'active'|'cancelled',createdAt:number};
type Invite={code:string,email:string|null,usedBy:string|null,usedEmail:string|null,usedAt:number|null,createdAt:number};
type Data={state:{total:number,taken:number,remaining:number,raisedCents:number,goalCents:number,priceCents:number},intents:Intent[],invites:Invite[]};

const BASE='/api/shares/admin';
const link=(code:string)=>`${location.origin}/actionnaires?invite=${code}`;

export function SharesAdminPage(){
  const {data,error,loading,reload}=useLoad(()=>request<Data>('GET',BASE),[]);
  const [count,setCount]=useState(5);
  const [email,setEmail]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [fresh,setFresh]=useState<string[]>([]);
  const [removing,setRemoving]=useState<string|null>(null);

  const create=async()=>{
    setBusy(true);setMessage('');
    try{
      const r=await request<{invites:Invite[]}>('POST',`${BASE}/invites`,email.trim()?{email:email.trim()}:{count});
      setFresh(r.invites.map(i=>i.code));setEmail('');reload();
    }catch(e){setMessage(e instanceof Error?e.message:'Création impossible.')}
    finally{setBusy(false)}
  };
  const copy=(text:string)=>{navigator.clipboard?.writeText(text).then(()=>setMessage('Lien copié.'),()=>setMessage(text))};

  if(loading&&!data)return <Loading/>;
  if(error)return <LoadError error={error} onRetry={reload}/>;
  if(!data)return null;
  const active=data.intents.filter(i=>i.status==='active');
  const used=data.invites.filter(i=>i.usedBy).length;

  return <>
    <PageHeader title="Actionnaires" subtitle={<>Page privée <a className="an-link" href="/actionnaires" target="_blank" rel="noreferrer">/actionnaires</a> : intentions sans engagement, aucun paiement tant que la société n’existe pas.</>}
      actions={<a className="secondary small an-export" href={`${BASE}/export`} download><Download size={14}/>Exporter en CSV</a>}/>
    <div className="an-stack">
    <StatGrid>
      <Stat label="Réservé" value={euros(data.state.raisedCents)} hint={`sur ${GOAL_LABEL}`} tone="good"/>
      <Stat label="Actions prises" value={data.state.taken} hint={`${data.state.remaining} restantes sur ${data.state.total}`}/>
      <Stat label="Réservants" value={active.length} hint={`${data.intents.length-active.length} annulation(s)`}/>
      <Stat label="Invitations" value={`${data.invites.length} / ${MAX_INVITES}`} hint={`${used} utilisée(s)`}/>
    </StatGrid>

    <Card title="Inviter" subtitle="Un lien par personne : il ne sert qu’une fois. Avec une adresse, l’invitation est réservée à ce compte (pas besoin de lien).">
      <div className="an-invite-form">
        <label>Nombre de liens<input type="number" min={1} max={20} value={count} disabled={Boolean(email.trim())} onChange={e=>setCount(Number(e.target.value))}/></label>
        <label>ou une adresse<input type="email" placeholder="prenom@exemple.fr" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <button className="primary small" onClick={create} disabled={busy||data.invites.length>=MAX_INVITES}><Plus size={14}/>Créer</button>
      </div>
      {message&&<Notice>{message}</Notice>}
      {fresh.length>0&&<div className="an-invite-fresh">{fresh.map(c=><button key={c} className="secondary small" onClick={()=>copy(link(c))}><Copy size={13}/>{link(c)}</button>)}</div>}
    </Card>

    <Card title="Réservations" subtitle="Prénom affiché aux autres invités ; l’adresse n’est visible qu’ici.">
      {data.intents.length?<div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Prénom</th><th>Email</th><th className="num">Actions</th><th className="num">Montant</th><th>Palier</th><th>Statut</th><th>Date</th></tr></thead>
        <tbody>{data.intents.map(i=><tr key={i.id}>
          <td>{i.firstName}</td><td>{i.email}</td><td className="num">{i.qty}</td><td className="num">{euros(i.amountCents)}</td>
          <td>{tierMin(i.qty)?`${tierMin(i.qty)} action${tierMin(i.qty)>1?'s':''}`:'—'}</td>
          <td>{i.status==='active'?<Badge tone="good">Active</Badge>:<Badge>Annulée</Badge>}</td><td>{fmtDateTime(i.createdAt)}</td>
        </tr>)}</tbody>
      </table></div>:<p className="an-muted">Aucune réservation pour l’instant.</p>}
    </Card>

    <Card title="Invitations">
      {data.invites.length?<div className="an-table-wrap"><table className="an-table">
        <thead><tr><th>Code</th><th>Réservée à</th><th>Utilisée par</th><th>Créée</th><th/></tr></thead>
        <tbody>{[...data.invites].reverse().map(i=><tr key={i.code}>
          <td><code>{i.code}</code></td><td>{i.email??'—'}</td>
          <td>{i.usedBy?<>{i.usedEmail}<br/><small className="an-muted">{i.usedAt?fmtDateTime(i.usedAt):''}</small></>:<span className="an-muted">Pas encore</span>}</td>
          <td>{fmtDateTime(i.createdAt)}</td>
          <td className="num">{!i.email&&!i.usedBy&&<button className="icon-button" aria-label="Copier le lien" onClick={()=>copy(link(i.code))}><Link2 size={15}/></button>}
            <button className="icon-button" aria-label="Supprimer l’invitation" onClick={()=>setRemoving(i.code)}><Trash2 size={15}/></button></td>
        </tr>)}</tbody>
      </table></div>:<p className="an-muted">Aucune invitation.</p>}
    </Card>
    </div>

    {removing&&<Confirm danger title="Supprimer cette invitation ?" body="Le lien ne fonctionnera plus. Si quelqu’un l’a déjà utilisé, il perd l’accès à la page (sa réservation reste enregistrée)." confirm="Supprimer"
      onConfirm={async()=>{await request('DELETE',`${BASE}/invites/${removing}`);reload()}} onClose={()=>setRemoving(null)}/>}
  </>;
}
