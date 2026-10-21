-- Alexandrie — OpenMind : ALMA ouvert à tous avec un quota propre au plan Gratuit, projets, conversations et revues de code.
--
-- Quota : en plan Gratuit, les requêtes ALMA et les revues de code passent par un compteur dédié
-- (daily_usage.openmind_used, limite app_settings.openmind_free_daily = 4 par jour, remis à zéro à minuit, heure de Paris),
-- et non par le quota du chat. Les autres offres gardent leur quota habituel. Tout est vérifié et réservé dans ai_begin.
-- L'offre (profiles.plan) n'est écrite que par le serveur ou un administrateur : jamais par le navigateur.

alter table public.profiles add column plan text not null default 'gratuit' check (plan in ('gratuit','rat','ramses','max'));
comment on column public.profiles.plan is 'Offre du compte (gratuit, rat = BASIC, ramses = PRO, max). Écrite par le serveur (paiement) ou un administrateur.';
alter table public.app_settings add column openmind_free_daily integer not null default 4 check (openmind_free_daily between 0 and 1000);
alter table public.daily_usage add column openmind_used integer not null default 0 check (openmind_used >= 0);
-- Compteur décrémenté au remboursement : celui qui a été incrémenté par ai_begin.
alter table public.ai_requests add column quota_bucket text not null default 'daily' check (quota_bucket in ('daily','openmind'));

-- Quota du jour, plus le compteur OpenMind (null : pas de limite propre, l'offre utilise son quota habituel).
create or replace function private.quota_json(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  d public.daily_usage;
  lim integer;
  om_lim integer;
begin
  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user;
  if not found then return null; end if;
  select * into d from public.daily_usage x where x.user_id = p_user and x.day = private.paris_today();
  lim := case when p.role = 'admin' and s.admin_unlimited then null else coalesce(p.daily_limit, s.daily_limit) end;
  om_lim := case when (p.role = 'admin' and s.admin_unlimited) or p.plan <> 'gratuit' then null else s.openmind_free_daily end;
  return jsonb_build_object(
    'limit', lim,
    'used', coalesce(d.used, 0),
    'remaining', case when lim is null then null else greatest(0, lim - coalesce(d.used, 0)) end,
    'resetAt', to_char(private.next_paris_midnight() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'openmind', case when om_lim is null then null else jsonb_build_object(
      'limit', om_lim, 'used', coalesce(d.openmind_used, 0), 'remaining', greatest(0, om_lim - coalesce(d.openmind_used, 0))) end
  );
end $$;

/*
  ai_begin : mêmes règles qu'avant. Nouveau : p_kind 'alma' ou 'review' (OpenMind).
  En plan Gratuit (hors admin illimité), ces requêtes sont comptées sur openmind_used (code « openmind_quota » à la limite) ;
  sinon sur le quota habituel. Elles restent enregistrées comme 'chat' : les statistiques de l'espace Analyse les comptent.
*/
create or replace function public.ai_begin(
  p_user uuid,
  p_tier text,
  p_estimate_usd numeric,
  p_kind text default 'chat',
  p_route_score numeric default null,
  p_route_reasons text[] default null,
  p_conversation uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  u public.daily_usage;
  today date := private.paris_today();
  unlimited boolean;
  lim integer;
  code text;
  spent numeric;
  tier_spent numeric;
  tier_cap numeric;
  req_id bigint;
  kind text;
  bucket text;
begin
  perform private.assert_service();
  if p_tier not in ('haiku','sonnet','opus') or p_estimate_usd is null or p_estimate_usd < 0
     or p_kind not in ('chat','title','alma','review') then
    raise exception 'Paramètres de requête invalides.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('alexandrie:ai_begin'));
  perform private.expire_stale_requests();

  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user;
  if not found then raise exception 'Compte inconnu.' using errcode = 'P0002'; end if;

  insert into public.daily_usage (user_id, day) values (p_user, today) on conflict do nothing;
  select * into u from public.daily_usage where user_id = p_user and day = today for update;

  unlimited := p.role = 'admin' and s.admin_unlimited;
  lim := case when unlimited then null else coalesce(p.daily_limit, s.daily_limit) end;
  kind := case when p_kind in ('alma','review') then 'chat' else p_kind end;
  bucket := case when p_kind in ('alma','review') and not unlimited and p.plan = 'gratuit' then 'openmind' else 'daily' end;

  if p.status <> 'active' then
    code := 'account_' || p.status;
  elsif exists (select 1 from public.ai_requests where user_id = p_user and status = 'pending') then
    return jsonb_build_object('ok', false, 'code', 'busy', 'quota', private.quota_json(p_user));
  elsif not (p_tier = any (s.allowed_models)) then
    code := 'model_disabled';
  elsif bucket = 'daily' and lim is not null and u.used >= lim then
    code := 'quota';
  elsif bucket = 'openmind' and u.openmind_used >= s.openmind_free_daily then
    code := 'openmind_quota';
  elsif p_tier = 'opus' and not unlimited and s.opus_daily_per_user is not null and u.opus_used >= s.opus_daily_per_user then
    code := 'opus_limit';
  else
    spent := private.spend_usd();
    if (spent + p_estimate_usd) * s.eur_per_usd > s.budget_eur then
      code := 'budget';
    else
      tier_cap := case p_tier when 'opus' then s.opus_budget_eur when 'haiku' then s.haiku_budget_eur else s.sonnet_budget_eur end;
      if tier_cap is not null then
        tier_spent := private.spend_usd(p_tier);
        if (tier_spent + p_estimate_usd) * s.eur_per_usd > tier_cap then code := p_tier || '_budget'; end if;
      end if;
    end if;
  end if;

  if code is not null then
    insert into public.ai_requests (user_id, kind, status, tier, block_reason, route_score, route_reasons, conversation_id, quota_bucket)
    values (p_user, kind, 'blocked', p_tier, code, p_route_score, p_route_reasons, p_conversation, bucket);
    insert into public.events (type, user_id, detail)
    values (case when code in ('quota','openmind_quota') then 'quota_reached' else 'request_blocked' end, p_user, code);
    return jsonb_build_object('ok', false, 'code', code, 'quota', private.quota_json(p_user));
  end if;

  update public.daily_usage
     set used = used + (bucket = 'daily')::int,
         openmind_used = openmind_used + (bucket = 'openmind')::int,
         opus_used = opus_used + (p_tier = 'opus')::int
   where user_id = p_user and day = today;
  update public.profiles
     set requests_total = requests_total + 1, last_active_at = now()
   where id = p_user;
  insert into public.ai_requests (user_id, kind, status, tier, estimate_usd, route_score, route_reasons, conversation_id, quota_bucket)
  values (p_user, kind, 'pending', p_tier, p_estimate_usd, p_route_score, p_route_reasons, p_conversation, bucket)
  returning id into req_id;

  return jsonb_build_object('ok', true, 'requestId', req_id, 'quota', private.quota_json(p_user));
end $$;

-- ai_finish : identique, mais le remboursement rend la requête au compteur qui l'a comptée.
create or replace function public.ai_finish(
  p_request bigint, p_status text, p_model text default null,
  p_input_tokens integer default 0, p_output_tokens integer default 0,
  p_cache_write_tokens integer default 0, p_cache_read_tokens integer default 0,
  p_cost_usd numeric default 0, p_duration_ms integer default null, p_ttft_ms integer default null,
  p_stop_reason text default null, p_error_code text default null, p_refund boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.ai_requests;
begin
  perform private.assert_service();
  if p_status not in ('success','error','aborted') then
    raise exception 'Statut invalide.' using errcode = '22023';
  end if;

  update public.ai_requests
     set status = p_status, model = p_model,
         input_tokens = greatest(0, coalesce(p_input_tokens, 0)), output_tokens = greatest(0, coalesce(p_output_tokens, 0)),
         cache_write_tokens = greatest(0, coalesce(p_cache_write_tokens, 0)), cache_read_tokens = greatest(0, coalesce(p_cache_read_tokens, 0)),
         cost_usd = greatest(0, coalesce(p_cost_usd, 0)), duration_ms = p_duration_ms, ttft_ms = p_ttft_ms,
         stop_reason = p_stop_reason, error_code = p_error_code, refunded = coalesce(p_refund, false), finished_at = now()
   where id = p_request and status = 'pending'
  returning * into r;
  if not found then return null; end if;

  if p_refund and r.user_id is not null then
    update public.daily_usage
       set used = greatest(0, used - (r.quota_bucket = 'daily')::int),
           openmind_used = greatest(0, openmind_used - (r.quota_bucket = 'openmind')::int),
           opus_used = greatest(0, opus_used - (r.tier = 'opus')::int)
     where user_id = r.user_id and day = r.day;
    update public.profiles set requests_total = greatest(0, requests_total - 1) where id = r.user_id;
  end if;

  insert into public.events (type, user_id, detail)
  values (case when p_status = 'success' then 'ai_success' else 'ai_error' end, r.user_id,
          concat_ws(' · ', r.tier, nullif(p_error_code, ''), case when p_status = 'aborted' then 'arrêtée par l’étudiant' end));

  if r.cost_usd > 0 then perform private.check_budget_alerts(); end if;
  return private.quota_json(r.user_id);
end $$;

-- ───────────────────────── Espace OpenMind ─────────────────────────
-- Propriétaire uniquement (RLS), comme les conversations : aucun accès administrateur au contenu.

create table public.openmind_projects (
  id         uuid primary key,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index openmind_projects_user on public.openmind_projects (user_id, updated_at desc);
create trigger openmind_projects_updated_at before update on public.openmind_projects
  for each row execute function private.touch_updated_at();

-- Conversation OpenMind : messages en JSON (texte et noms d'images ; le contenu des images reste dans le navigateur).
create table public.openmind_threads (
  id         uuid primary key,
  user_id    uuid not null default auth.uid(),
  project_id uuid not null,
  title      text not null default '' check (char_length(title) <= 200),
  mode       text not null default 'alma' check (mode in ('alma','normal')),
  messages   jsonb not null default '[]' check (jsonb_typeof(messages) = 'array' and pg_column_size(messages) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.openmind_projects (id, user_id) on delete cascade
);
create index openmind_threads_project on public.openmind_threads (project_id, user_id);
create index openmind_threads_user on public.openmind_threads (user_id, updated_at desc);

-- Revue de code : figée à sa création (date + heure), pour suivre l'évolution des corrections dans le temps.
create table public.code_reviews (
  id          uuid primary key,
  user_id     uuid not null default auth.uid(),
  project_id  uuid not null,
  title       text not null default '' check (char_length(title) <= 200),
  language    text not null default '' check (char_length(language) <= 40),
  original    text not null check (char_length(original) <= 100000),
  corrected   text not null default '' check (char_length(corrected) <= 150000),
  corrections jsonb not null default '[]' check (jsonb_typeof(corrections) = 'array' and pg_column_size(corrections) <= 500000),
  summary     text not null default '' check (char_length(summary) <= 4000),
  created_at  timestamptz not null default now(),
  foreign key (project_id, user_id) references public.openmind_projects (id, user_id) on delete cascade
);
create index code_reviews_project on public.code_reviews (project_id, user_id);
create index code_reviews_user on public.code_reviews (user_id, created_at desc);

alter table public.openmind_projects enable row level security;
alter table public.openmind_threads enable row level security;
alter table public.code_reviews enable row level security;
grant select, insert, update, delete on public.openmind_projects, public.openmind_threads, public.code_reviews to authenticated;
create policy openmind_projects_owner on public.openmind_projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy openmind_threads_owner on public.openmind_threads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy code_reviews_owner on public.code_reviews for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
