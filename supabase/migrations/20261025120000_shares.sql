-- Actions Alexandrie (page privée /actionnaires) : intentions de souscription SANS ENGAGEMENT, invitations, historique du prix.
-- Aucun paiement : la société n'existe pas encore. Tables lues et écrites uniquement par le serveur (clé secrète) :
-- RLS activée sans aucune politique, donc rien n'est lisible avec la clé publique ou la session d'un utilisateur.

create table public.share_invites (
  code        text primary key check (code ~ '^[A-Z0-9]{6,20}$'),
  email       text check (email is null or char_length(email) <= 200),
  used_by     uuid references auth.users(id) on delete set null,
  used_email  text,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index share_invites_used_by on public.share_invites (used_by);

create table public.share_intents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  email         text not null,
  first_name    text not null check (char_length(first_name) <= 30),
  qty           integer not null check (qty > 0),
  amount_cents  integer not null check (amount_cents > 0),
  status        text not null default 'active' check (status in ('active','cancelled')),
  created_at    timestamptz not null default now(),
  cancelled_at  timestamptz
);
-- Une seule intention active par compte.
create unique index share_intents_one_active on public.share_intents (user_id) where status = 'active';
create index share_intents_created on public.share_intents (created_at);

create table public.share_price_history (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  taken        integer not null check (taken >= 0),
  price_cents  integer not null check (price_cents > 0)
);
create index share_price_history_at on public.share_price_history (at);

alter table public.share_invites enable row level security;
alter table public.share_intents enable row level security;
alter table public.share_price_history enable row level security;
revoke all on public.share_invites, public.share_intents, public.share_price_history from anon, authenticated;

/*
  shares_reserve : intention sous verrou (jamais plus de p_total actions, même avec des demandes simultanées),
  prix figé = somme, action par action, de round(p_base + p_step × rang). Même formule que src/lib/shares/config.ts.
  Renvoie {intent} ou {error:'exists'|'sold_out', left}.
*/
create or replace function public.shares_reserve(p_user uuid, p_email text, p_first_name text, p_qty integer, p_total integer, p_base numeric, p_step numeric)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_taken integer; v_amount integer; v_row public.share_intents;
begin
  perform private.assert_service();
  perform pg_advisory_xact_lock(hashtext('alexandrie_shares'));
  if exists (select 1 from public.share_intents where user_id = p_user and status = 'active') then
    return jsonb_build_object('error', 'exists');
  end if;
  select coalesce(sum(qty), 0) into v_taken from public.share_intents where status = 'active';
  if p_qty < 1 or v_taken + p_qty > p_total then
    return jsonb_build_object('error', 'sold_out', 'left', greatest(0, p_total - v_taken));
  end if;
  select sum(round(p_base + p_step * g))::integer into v_amount from generate_series(v_taken, v_taken + p_qty - 1) g;
  insert into public.share_intents (user_id, email, first_name, qty, amount_cents)
    values (p_user, p_email, p_first_name, p_qty, v_amount) returning * into v_row;
  insert into public.share_price_history (taken, price_cents)
    values (v_taken + p_qty, round(p_base + p_step * least(v_taken + p_qty, p_total - 1))::integer);
  return jsonb_build_object('intent', to_jsonb(v_row));
end $$;

/* shares_cancel : annule l'intention active du compte (les actions repartent) et note le nouveau prix. */
create or replace function public.shares_cancel(p_user uuid, p_total integer, p_base numeric, p_step numeric)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_taken integer;
begin
  perform private.assert_service();
  perform pg_advisory_xact_lock(hashtext('alexandrie_shares'));
  update public.share_intents set status = 'cancelled', cancelled_at = now() where user_id = p_user and status = 'active';
  if not found then return false; end if;
  select coalesce(sum(qty), 0) into v_taken from public.share_intents where status = 'active';
  insert into public.share_price_history (taken, price_cents)
    values (v_taken, round(p_base + p_step * least(v_taken, p_total - 1))::integer);
  return true;
end $$;

revoke execute on function public.shares_reserve(uuid, text, text, integer, integer, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.shares_cancel(uuid, integer, numeric, numeric) from public, anon, authenticated;
grant execute on function public.shares_reserve(uuid, text, text, integer, integer, numeric, numeric) to service_role;
grant execute on function public.shares_cancel(uuid, integer, numeric, numeric) to service_role;
