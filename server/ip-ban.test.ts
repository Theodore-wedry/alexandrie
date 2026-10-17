import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createIpBanAdmin, RESTRICTED_REASON, WATCH_REASON} from './ip-ban.ts';
import type {Supabase} from './supabase.ts';

/** Faux Supabase : deux tables en mémoire, filtres `eq` et `in` suffisants pour ces routes. */
function fakeSb(){
  const tables:Record<string,Record<string,unknown>[]>={
    ip_bans:[{ip:'1.2.3.4',email:'theo@x.fr',linked:'dev:AAAAAAAAAAAAAAAAAAAAAAAA',reason:'3 mots de passe différents',created_at:'2026-10-17T10:00:00Z'},
      {ip:'dev:AAAAAAAAAAAAAAAAAAAAAAAA',email:'theo@x.fr',linked:'1.2.3.4',reason:'3 mots de passe différents',created_at:'2026-10-17T10:00:00Z'}],
    login_failures:[
      {ip:'1.2.3.4',device:'AAAAAAAAAAAAAAAAAAAAAAAA',email:'theo@x.fr',pw_hash:'a',created_at:new Date().toISOString()},
      {ip:'1.2.3.4',device:'AAAAAAAAAAAAAAAAAAAAAAAA',email:'theo@x.fr',pw_hash:'b',created_at:new Date().toISOString()},
      {ip:'9.9.9.9',device:'',email:'theo@x.fr',pw_hash:'a',created_at:new Date().toISOString()},
    ],
  };
  const match=(q:string)=>(r:Record<string,unknown>)=>decodeURIComponent(q).split('&').every(p=>{
    const m=/^(ip|device)=(eq|in)\.(.*)$/.exec(p);if(!m)return true;
    const vals=m[2]==='eq'?[m[3]]:m[3].slice(1,-1).split(',').map(v=>v.replace(/"/g,''));
    return vals.includes(String(r[m[1]]));
  });
  const sb={rest:{
    select:async(t:string,q:string)=>tables[t].filter(match(q)),
    insert:async(t:string,rows:Record<string,unknown>|Record<string,unknown>[])=>{
      for(const row of Array.isArray(rows)?rows:[rows]){const prev=tables[t].find(r=>r.ip===row.ip);tables[t]=tables[t].filter(r=>r.ip!==row.ip);tables[t].push({email:null,linked:null,created_at:new Date().toISOString(),...prev,...row})}// upsert : fusion comme Supabase
      return []},
    delete:async(t:string,q:string)=>{const m=match(q);tables[t]=tables[t].filter(r=>!m(r));return []},
  }} as unknown as Supabase;
  return {sb,tables};
}

async function setup(admin=true){
  const {sb,tables}=fakeSb();
  let forgot=0;
  const h=createIpBanAdmin({sb,ipBan:{isBanned:async()=>false,isRestricted:async()=>false,recordFailure:async()=>false,forget:()=>{forgot++}},
    requireAdmin:()=>{if(!admin)throw Object.assign(new Error('Accès réservé à l’administrateur.'),{status:403})}});
  const server=createServer(async(req,res)=>{if(!await h.handle(req,res,{ip:'5.5.5.5',device:'BBBBBBBBBBBBBBBBBBBBBBBB'})){res.statusCode=404;res.end()}});
  await new Promise<void>(r=>server.listen(0,r));
  const base=`http://localhost:${(server.address() as AddressInfo).port}`;
  const call=(method:string,path:string,body?:unknown)=>fetch(base+path,{method,headers:{origin:base,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  return {call,tables,forgot:()=>forgot,close:()=>server.close()};
}

test('liste les IP qui ont raté des connexions et les bannissements', async()=>{
  const t=await setup();
  const r=await (await t.call('GET','/api/admin/ip-bans')).json() as {me:string,attempts:{ip:string,failures:number,passwords:number,banned:boolean}[],bans:{key:string,auto:boolean}[]};
  assert.equal(r.me,'5.5.5.5');
  assert.deepEqual(r.attempts.map(a=>[a.ip,a.failures,a.passwords,a.banned]).sort(),[['1.2.3.4',2,2,true],['9.9.9.9',1,1,false]]);
  assert.equal(r.bans.length,2);
  assert.ok(r.bans.every(b=>b.auto),'bannissement automatique reconnu (email visé présent)');
  t.close();
});

test('bloquer une IP, refuser sa propre IP', async()=>{
  const t=await setup();
  assert.equal((await t.call('POST','/api/admin/ip-bans',{ip:'9.9.9.9'})).status,200);
  assert.ok(t.tables.ip_bans.some(b=>b.ip==='9.9.9.9'));
  const listed=await (await t.call('GET','/api/admin/ip-bans')).json() as {bans:{key:string,auto:boolean}[]};
  assert.equal(listed.bans.find(b=>b.key==='9.9.9.9')?.auto,false);
  assert.equal(t.forgot(),1);
  assert.equal((await t.call('POST','/api/admin/ip-bans',{ip:'5.5.5.5'})).status,400);
  assert.equal((await t.call('POST','/api/admin/ip-bans',{ip:'pas une ip; drop'})).status,400);
  t.close();
});

test('débloquer lève aussi l’appareil lié et efface ses échecs', async()=>{
  const t=await setup();
  const r=await (await t.call('DELETE','/api/admin/ip-bans/1.2.3.4')).json() as {unblocked:string[]};
  assert.deepEqual(r.unblocked.sort(),['1.2.3.4','dev:AAAAAAAAAAAAAAAAAAAAAAAA']);
  // L'adresse reste listée en bas, sans bloquer, pour pouvoir la rebloquer.
  assert.ok(t.tables.ip_bans.every(b=>b.reason===WATCH_REASON));
  const listed=await (await t.call('GET','/api/admin/ip-bans')).json() as {bans:unknown[],restricted:{key:string}[]};
  assert.equal(listed.bans.length,0);assert.equal(listed.restricted.length,2);
  assert.deepEqual(t.tables.login_failures.map(f=>f.ip),['9.9.9.9']);
  // Rebloquer : l'IP et son appareil lié.
  assert.equal((await t.call('POST','/api/admin/ip-bans',{ip:'1.2.3.4'})).status,200);
  assert.ok(t.tables.ip_bans.every(b=>b.reason!==WATCH_REASON));
  // Retirer de la liste : effacé pour de bon.
  await t.call('DELETE','/api/admin/ip-bans/1.2.3.4?forget=1');
  assert.equal(t.tables.ip_bans.length,0);
  t.close();
});

test('faire revenir : débloquée partout, gardée en restriction sur les comptes admin', async()=>{
  const t=await setup();
  assert.equal((await t.call('DELETE','/api/admin/ip-bans/1.2.3.4?restrict=1')).status,200);
  assert.deepEqual(t.tables.ip_bans.map(b=>[b.ip,b.reason]).sort(),[['1.2.3.4',RESTRICTED_REASON],['dev:AAAAAAAAAAAAAAAAAAAAAAAA',RESTRICTED_REASON]]);
  const r=await (await t.call('GET','/api/admin/ip-bans')).json() as {bans:unknown[],restricted:{key:string}[],attempts:{ip:string,banned:boolean}[]};
  assert.equal(r.bans.length,0);
  assert.equal(r.restricted.length,2);
  assert.ok(r.attempts.every(a=>!a.banned));
  // Accès complet : la restriction est levée, l'adresse reste à surveiller.
  await t.call('DELETE','/api/admin/ip-bans/1.2.3.4');
  assert.ok(t.tables.ip_bans.every(b=>b.reason===WATCH_REASON));
  t.close();
});

test('réservé à l’administrateur', async()=>{
  const t=await setup(false);
  assert.equal((await t.call('GET','/api/admin/ip-bans')).status,403);
  t.close();
});
