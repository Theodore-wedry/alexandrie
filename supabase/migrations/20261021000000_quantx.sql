-- Alexandrie — QuantX : profil d'investisseur, portefeuille DÉMO, stratégies, indicateurs, alertes, comptes reliés (simulés),
-- plans d'Herzig, comptes rendus du lundi et conversations, par utilisateur.
--
-- Écritures : uniquement par le serveur (clé secrète), après vérification de l'accès à QuantX (administrateur ou QUANTX_ACCOUNTS).
-- Le compte administrateur n'a pas de session Supabase : le serveur écrit pour lui avec son profil interne (ensure_admin).
-- Lecture : le propriétaire peut lire ses lignes (RLS), personne d'autre ; aucune écriture n'est ouverte aux rôles anon / authenticated.
-- Aucun ordre réel : chaque ordre porte demo = true, et la contrainte interdit toute autre valeur.

create table public.quantx_profiles (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  first_name  text not null check (char_length(first_name) between 1 and 60),
  last_name   text not null default '' check (char_length(last_name) <= 60),
  sectors     text[] not null default '{}' check (cardinality(sectors) <= 12),
  risk        text not null check (risk in ('prudent','equilibre','dynamique','audacieux')),
  start_band  text not null check (char_length(start_band) <= 40),
  monthly_eur integer not null default 0 check (monthly_eur between 0 and 100000),
  horizon     text not null check (char_length(horizon) <= 20),
  experience  text not null check (char_length(experience) <= 20),
  watchlist   text[] not null default '{}' check (cardinality(watchlist) <= 40),
  ack_at      timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Portefeuille démo : liquidités et capital fictifs, versements programmés, état de l'agent. `version` : verrou optimiste.
create table public.quantx_portfolios (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  version     integer not null default 0,
  initial_eur numeric not null default 10000 check (initial_eur >= 0),
  cash_eur    numeric not null default 10000,
  started_at  timestamptz not null default now(),
  deposits    jsonb not null default '[]' check (jsonb_typeof(deposits) = 'array' and pg_column_size(deposits) <= 200000),
  agent       jsonb not null default '{}' check (jsonb_typeof(agent) = 'object' and pg_column_size(agent) <= 1500000),
  via_app     boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table public.quantx_positions (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  ticker      text not null check (char_length(ticker) <= 16),
  source      text not null check (source in ('agent','manuel','herzig')),
  qty         numeric not null check (qty > 0),
  avg_price   numeric not null check (avg_price >= 0),
  cost_eur    numeric not null check (cost_eur >= 0),
  opened_at   timestamptz not null,
  strategy_id text check (char_length(strategy_id) <= 64),
  reason      text check (char_length(reason) <= 200),
  primary key (user_id, ticker, source)
);

create table public.quantx_orders (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  id          text not null check (char_length(id) <= 80),
  at          timestamptz not null,
  ticker      text not null check (char_length(ticker) <= 16),
  side        text not null check (side in ('achat','vente')),
  qty         numeric not null check (qty > 0),
  price       numeric not null check (price >= 0),
  currency    text not null check (currency in ('EUR','USD')),
  value_eur   numeric not null,
  fee_eur     numeric not null,
  pnl_eur     numeric,
  source      text not null check (source in ('agent','manuel','herzig')),
  reason      text check (char_length(reason) <= 2000),
  strategy_id text check (char_length(strategy_id) <= 64),
  demo        boolean not null default true check (demo),
  primary key (user_id, id)
);
create index quantx_orders_user_at on public.quantx_orders (user_id, at desc);
comment on column public.quantx_orders.demo is 'Toujours vrai : QuantX ne passe aucun ordre réel.';

-- Stratégie complète en JSON (règles validées par le serveur, test sur 6 mois recalculé par le serveur).
create table public.quantx_strategies (
  id         uuid primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  status     text not null check (status in ('brouillon','active','pause')),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quantx_strategies_user on public.quantx_strategies (user_id);

create table public.quantx_indicators (
  id         uuid primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  kind       text not null check (kind in ('ema','sma','high','low')),
  period     integer not null check (period between 2 and 200),
  color      text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);
create index quantx_indicators_user on public.quantx_indicators (user_id);

create table public.quantx_alerts (
  id           uuid primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  ticker       text not null check (char_length(ticker) <= 16),
  kind         text not null check (kind in ('rsi_below','rsi_above','price_below','price_above')),
  value        numeric not null,
  timeframe    text not null check (timeframe in ('1m','5m','15m','1H','4H','1J','1S')),
  created_at   timestamptz not null default now(),
  triggered_at timestamptz
);
create index quantx_alerts_user on public.quantx_alerts (user_id);

-- Comptes reliés : connexion simulée pour l'instant (aucun identifiant, aucun jeton d'accès stocké).
create table public.quantx_accounts (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  provider     text not null check (provider in ('traderepublic','n26','revolut','ibkr','coinbase','binance')),
  connected_at timestamptz not null default now(),
  primary key (user_id, provider)
);

create table public.quantx_plans (
  id                uuid primary key,
  user_id           uuid not null references public.profiles(id) on delete cascade,
  status            text not null check (status in ('actif','pause')),
  data              jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 20000),
  next_contribution timestamptz,
  created_at        timestamptz not null default now()
);
create index quantx_plans_user on public.quantx_plans (user_id);

create table public.quantx_reports (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  week       date not null,
  perf_pct   numeric not null,
  body       text not null check (char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  primary key (user_id, week)
);

create table public.quantx_threads (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  screen     text not null check (screen in ('herzig','graphiques','strategies')),
  messages   jsonb not null default '[]' check (jsonb_typeof(messages) = 'array' and pg_column_size(messages) <= 1000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, screen)
);

-- Cache des logos d'actifs récupérés auprès du fournisseur (images publiques, sans donnée personnelle).
create table public.quantx_logo_cache (
  symbol       text primary key check (char_length(symbol) <= 16),
  content_type text not null check (content_type in ('image/png','image/svg+xml','image/jpeg','image/webp')),
  data         text not null check (char_length(data) <= 400000),
  fetched_at   timestamptz not null default now()
);

create trigger quantx_profiles_updated_at before update on public.quantx_profiles for each row execute function private.touch_updated_at();
create trigger quantx_strategies_updated_at before update on public.quantx_strategies for each row execute function private.touch_updated_at();

-- RLS : lecture par le propriétaire seulement ; aucune écriture pour anon / authenticated (le serveur passe par la clé secrète).
alter table public.quantx_profiles enable row level security;
alter table public.quantx_portfolios enable row level security;
alter table public.quantx_positions enable row level security;
alter table public.quantx_orders enable row level security;
alter table public.quantx_strategies enable row level security;
alter table public.quantx_indicators enable row level security;
alter table public.quantx_alerts enable row level security;
alter table public.quantx_accounts enable row level security;
alter table public.quantx_plans enable row level security;
alter table public.quantx_reports enable row level security;
alter table public.quantx_threads enable row level security;
alter table public.quantx_logo_cache enable row level security;

grant select on public.quantx_profiles, public.quantx_portfolios, public.quantx_positions, public.quantx_orders, public.quantx_strategies,
  public.quantx_indicators, public.quantx_alerts, public.quantx_accounts, public.quantx_plans, public.quantx_reports, public.quantx_threads to authenticated;
create policy quantx_profiles_owner on public.quantx_profiles for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_portfolios_owner on public.quantx_portfolios for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_positions_owner on public.quantx_positions for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_orders_owner on public.quantx_orders for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_strategies_owner on public.quantx_strategies for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_indicators_owner on public.quantx_indicators for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_alerts_owner on public.quantx_alerts for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_accounts_owner on public.quantx_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_plans_owner on public.quantx_plans for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_reports_owner on public.quantx_reports for select to authenticated using (user_id = (select auth.uid()));
create policy quantx_threads_owner on public.quantx_threads for select to authenticated using (user_id = (select auth.uid()));

/*
  quantx_commit : enregistre le portefeuille démo en une transaction (liquidités, versements, agent, positions, nouveaux ordres),
  seulement si personne ne l'a modifié depuis la lecture (p_version). Renvoie la nouvelle version, ou null en cas de conflit.
*/
create or replace function public.quantx_commit(p_user uuid, p_version integer, p_portfolio jsonb, p_positions jsonb, p_orders jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  perform private.assert_service();
  if jsonb_typeof(p_positions) <> 'array' or jsonb_typeof(p_orders) <> 'array' or jsonb_array_length(p_orders) > 500 then
    raise exception 'Portefeuille invalide.' using errcode = '22023';
  end if;
  insert into public.quantx_portfolios (user_id, version) values (p_user, 0) on conflict do nothing;
  update public.quantx_portfolios
     set version = version + 1,
         initial_eur = (p_portfolio->>'initial')::numeric,
         cash_eur = (p_portfolio->>'cash')::numeric,
         started_at = to_timestamp((p_portfolio->>'startedAt')::double precision / 1000),
         deposits = coalesce(p_portfolio->'deposits', '[]'::jsonb),
         agent = coalesce(p_portfolio->'agent', '{}'::jsonb),
         via_app = coalesce((p_portfolio->>'viaApp')::boolean, false),
         updated_at = now()
   where user_id = p_user and version = p_version
  returning version into v;
  if v is null then return null; end if;

  delete from public.quantx_positions where user_id = p_user;
  insert into public.quantx_positions (user_id, ticker, source, qty, avg_price, cost_eur, opened_at, strategy_id, reason)
  select p_user, x.ticker, x.source, x.qty, x.avg, x."costEur", to_timestamp(x."openedAt" / 1000), x.strategy, x.reason
    from jsonb_to_recordset(p_positions) as x(ticker text, source text, qty numeric, avg numeric, "costEur" numeric, "openedAt" double precision, strategy text, reason text);

  insert into public.quantx_orders (user_id, id, at, ticker, side, qty, price, currency, value_eur, fee_eur, pnl_eur, source, reason, strategy_id)
  select p_user, x.id, to_timestamp(x.at / 1000), x.ticker, x.side, x.qty, x.price, x.currency, x."valueEur", x."feeEur", x."pnlEur", x.source, x.reason, x.strategy
    from jsonb_to_recordset(p_orders) as x(id text, at double precision, ticker text, side text, qty numeric, price numeric, currency text,
                                          "valueEur" numeric, "feeEur" numeric, "pnlEur" numeric, source text, reason text, strategy text)
  on conflict do nothing;
  return v;
end $$;

revoke execute on function public.quantx_commit(uuid, integer, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.quantx_commit(uuid, integer, jsonb, jsonb, jsonb) to service_role;
