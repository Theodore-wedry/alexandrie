import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, KeyRound, MailCheck} from 'lucide-react';
import {resendTwoFactor, verifyTwoFactor} from '../lib/account';

/** Code personnel : 20 caractères (lettres et chiffres), tirets et espaces ignorés. */
const PERSONAL_LENGTH=20;
const cleanPersonal=(v:string)=>v.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,PERSONAL_LENGTH);

/**
 * Double authentification : code à 6 chiffres reçu par email, ou code personnel de 20 caractères
 * (comptes theowedry et wedrytheo). Le serveur ouvre la session seulement si le code est bon (10 minutes, 5 essais).
 */

export function TwoFactorStep({challenge,email,method='email',onDone,onCancel}:{challenge:string,email:string,method?:'email'|'personal',onDone:()=>void,onCancel:()=>void}){
  const personal=method==='personal';
  const length=personal?PERSONAL_LENGTH:6;
  const [id,setId]=useState(challenge);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [cooldown,setCooldown]=useState(30);
  const input=useRef<HTMLInputElement>(null);

  useEffect(()=>{input.current?.focus()},[]);
  useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return()=>clearTimeout(t)},[cooldown]);

  const verify=async(value=code)=>{
    if(value.length!==length||busy)return;
    setBusy(true);setMessage('');
    const r=await verifyTwoFactor(id,value).catch(()=>({status:'error' as const,message:'Vérification impossible. Réessaie.'}));
    setBusy(false);
    if(r.status==='authenticated'){onDone();return}
    setCode('');input.current?.focus();
    setMessage(r.status==='error'||r.status==='unavailable'?r.message:'Vérification impossible.');
  };
  const resend=async()=>{
    if(cooldown>0)return;
    setMessage('');
    const r=await resendTwoFactor(id).catch(()=>({status:'error' as const,message:'Envoi impossible. Réessaie.'}));
    if(r.status==='twoFactor'){setId(r.challenge);setCooldown(30);setMessage('Nouveau code envoyé.')}
    else if(r.status==='error'||r.status==='unavailable')setMessage(r.message);
  };

  return <div className="two-factor">
    <span className="two-factor-icon">{personal?<KeyRound size={22}/>:<MailCheck size={22}/>}</span>
    <h1>Vérifie ta connexion</h1>
    {personal?<p>Entre ton <strong>code personnel</strong> de 20 caractères (lettres et chiffres).</p>
      :<p>On a envoyé un code à 6 chiffres à <strong>{email}</strong>. Il est valable 10 minutes.</p>}
    <form onSubmit={e=>{e.preventDefault();verify()}}>
      <label htmlFor="two-factor-code" className="sr-only">Code reçu par email</label>
      {personal
        ?<input id="two-factor-code" ref={input} className="two-factor-code is-personal" value={code.replace(/(.{5})(?=.)/g,'$1-')} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          onChange={e=>setCode(cleanPersonal(e.target.value))}/>
        :<input id="two-factor-code" ref={input} className="two-factor-code" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000"
          onChange={e=>{const v=e.target.value.replace(/\D/g,'').slice(0,6);setCode(v);if(v.length===6)verify(v)}}/>}
      <button className="primary" disabled={busy||code.length!==length}>{busy?'Vérification…':'Valider'}<ArrowRight size={16}/></button>
    </form>
    {message&&<div role="status" className="signup-message">{message}</div>}
    <div className="two-factor-links">
      <button type="button" onClick={onCancel}><ArrowLeft size={14}/>Retour</button>
      {!personal&&<button type="button" onClick={resend} disabled={cooldown>0}>{cooldown>0?`Renvoyer le code (${cooldown} s)`:'Renvoyer le code'}</button>}
    </div>
  </div>;
}
