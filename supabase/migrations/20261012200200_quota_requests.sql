-- Alexandrie — quotas quotidiens et journal des requêtes IA.
-- Ces fonctions sont réservées au serveur (service_role). Elles rendent la vérification du quota,
-- la réservation du budget et l'enregistrement de la requête atomiques : impossible de dépasser
-- son quota ou le budget en envoyant plusieurs requêtes simultanées.

-- Les fonctions du schéma private ne sont exécutables par personne par défaut.
alter default privileges in schema private revoke execute on functions from public;

-- Dépense comptée pour le budget : coût réel des requêtes terminées + pire cas des requêtes en cours.
-- Une requête « en cours » depuis plus de 15 minutes est considérée comme perdue (serveur arrêté).
create or replace function private.expire_stale_requests() returns void
language sql security definer set search_path = '' as $$
  update public.ai_requests
     set status = 'error', error_code = 'timeout', finished_at = now()
   where status = 'pending' and created_at < now() - interval '15 minutes'
$$;

create or replace function private.spend_usd(p_tier text default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when status = 'pending' then estimate_usd else cost_usd end), 0)
    from public.ai_requests
   where status <> 'blocked' and (p_tier is null or tier = p_tier)
$$;

-- Quota du jour d'un compte (limite null = illimité).
create or replace function private.quota_json(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  used integer;
  lim integer;
begin
  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user;
  if not found then return null; end if;
  select coalesce(d.used, 0) into used from public.daily_usage d where d.user_id = p_user and d.day = private.paris_today();
  used := coalesce(used, 0);
  lim := case when p.role = 'admin' and s.admin_unlimited then null else coalesce(p.daily_limit, s.daily_limit) end;
  return jsonb_build_object(
    'limit', lim,
    'used', used,
    'remaining', case when lim is null then null else greatest(0, lim - used) end,
    'resetAt', to_char(private.next_paris_midnight() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end $$;

-- Profil public + quota : ce que le serveur renvoie au navigateur (/api/auth/me).
create or replace function public.user_context(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  perform private.assert_service();
  select * into p from public.profiles where id = p_user;
  if not found then return null; end if;
  return jsonb_build_object(
    'user', jsonb_build_object('id', p.id, 'email', p.email, 'name', coalesce(p.display_name, ''), 'role', p.role, 'status', p.status),
    'quota', private.quota_json(p_user)
  );
end $$;

-- Après chaque connexion réussie : rôle aligné sur ADMIN_EMAILS, date de connexion, journal.
create or replace function public.after_sign_in(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  wanted text;
begin
  perform private.assert_service();
  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user for update;
  if not found then return null; end if;
  wanted := case when p.email = any (s.admin_emails) then 'admin'
                 when p.role = 'admin' and cardinality(s.admin_emails) > 0 then 'student'
                 else p.role end;
  update public.profiles set role = wanted, last_sign_in_at = now() where id = p_user;
  if wanted <> p.role then
    insert into public.events (type, user_id, detail) values (case when wanted = 'admin' then 'admin_granted' else 'admin_revoked' end, p_user, 'ADMIN_EMAILS');
  end if;
  insert into public.events (type, user_id) values ('login', p_user);
  return public.user_context(p_user);
end $$;

-- Liste des administrateurs et des domaines d'inscription, depuis les variables d'environnement du serveur.
create or replace function public.sync_auth_config(p_admin_emails text[], p_signup_domains text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  update public.app_settings
     set admin_emails = coalesce((select array_agg(distinct lower(trim(e))) from unnest(p_admin_emails) e where trim(e) <> ''), '{}'),
         signup_domains = coalesce((select array_agg(distinct lower(trim(d))) from unnest(p_signup_domains) d where trim(d) <> ''), '{}')
   where id;
end $$;

-- État du budget pour le choix du modèle (server/budget.ts → decide()).
create or replace function public.ai_budget_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  perform private.expire_stale_requests();
  return (
    select jsonb_build_object(
      'spentUsd',        coalesce(sum(cost_usd) filter (where status not in ('pending','blocked')), 0),
      'reservedUsd',     coalesce(sum(estimate_usd) filter (where status = 'pending'), 0),
      'opusSpentUsd',    coalesce(sum(cost_usd) filter (where tier = 'opus' and status not in ('pending','blocked')), 0),
      'opusReservedUsd', coalesce(sum(estimate_usd) filter (where tier = 'opus' and status = 'pending'), 0),
      'opusRequests',    count(*) filter (where tier = 'opus' and status not in ('blocked','pending')),
      'totalRequests',   count(*) filter (where status not in ('blocked','pending')),
      'byTierUsd', jsonb_build_object(
        'haiku',  coalesce(sum(case when status = 'pending' then estimate_usd else cost_usd end) filter (where tier = 'haiku'  and status <> 'blocked'), 0),
        'sonnet', coalesce(sum(case when status = 'pending' then estimate_usd else cost_usd end) filter (where tier = 'sonnet' and status <> 'blocked'), 0),
        'opus',   coalesce(sum(case when status = 'pending' then estimate_usd else cost_usd end) filter (where tier = 'opus'   and status <> 'blocked'), 0))
    )
    from public.ai_requests
  );
end $$;

/*
  Réserve une requête, de façon atomique :
    1. compte actif, modèle autorisé ;
    2. quota du jour (verrou sur la ligne daily_usage de l'étudiant) ;
    3. limite Opus individuelle ;
    4. budget global et budget du modèle (verrou consultatif global : les réservations sont sérialisées).
  En cas de succès : compteur +1 et ligne ai_requests « pending » avec le pire cas réservé.
  En cas de refus : ligne ai_requests « blocked » (pour les statistiques) et code explicite.
*/
create or replace function public.ai_begin(
  p_user uuid,
  p_tier text,
  p_estimate_usd numeric,
  p_kind text default 'chat',
  p_route_score numeric default null,
  p_route_reasons text[] default null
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
begin
  perform private.assert_service();
  if p_tier not in ('haiku','sonnet','opus') or p_estimate_usd is null or p_estimate_usd < 0 then
    raise exception 'Paramètres de requête invalides.' using errcode = '22023';
  end if;

  -- Sérialise les réservations : le budget ne peut pas être dépassé par des requêtes simultanées.
  perform pg_advisory_xact_lock(hashtext('alexandrie:ai_begin'));
  perform private.expire_stale_requests();

  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user;
  if not found then raise exception 'Compte inconnu.' using errcode = 'P0002'; end if;

  insert into public.daily_usage (user_id, day) values (p_user, today) on conflict do nothing;
  select * into u from public.daily_usage where user_id = p_user and day = today for update;

  unlimited := p.role = 'admin' and s.admin_unlimited;
  lim := case when unlimited then null else coalesce(p.daily_limit, s.daily_limit) end;

  if p.status <> 'active' then
    code := 'account_' || p.status;
  elsif not (p_tier = any (s.allowed_models)) then
    code := 'model_disabled';
  elsif lim is not null and u.used >= lim then
    code := 'quota';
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
    insert into public.ai_requests (user_id, kind, status, tier, block_reason, route_score, route_reasons)
    values (p_user, p_kind, 'blocked', p_tier, code, p_route_score, p_route_reasons);
    insert into public.events (type, user_id, detail)
    values (case when code = 'quota' then 'quota_reached' else 'request_blocked' end, p_user, code);
    return jsonb_build_object('ok', false, 'code', code, 'quota', private.quota_json(p_user));
  end if;

  update public.daily_usage
     set used = used + 1, opus_used = opus_used + (p_tier = 'opus')::int
   where user_id = p_user and day = today;
  update public.profiles
     set requests_total = requests_total + 1, last_active_at = now()
   where id = p_user;
  insert into public.ai_requests (user_id, kind, status, tier, estimate_usd, route_score, route_reasons)
  values (p_user, p_kind, 'pending', p_tier, p_estimate_usd, p_route_score, p_route_reasons)
  returning id into req_id;

  return jsonb_build_object('ok', true, 'requestId', req_id, 'quota', private.quota_json(p_user));
end $$;

/*
  Termine une requête réservée par ai_begin : modèle réellement utilisé, jetons, coût, durée, statut.
  p_refund = true (échec avant toute réponse) : la requête n'est pas décomptée du quota.
  Écrit une alerte budget quand la dépense franchit 50 %, 80 % ou 95 % du budget.
*/
create or replace function public.ai_finish(
  p_request bigint,
  p_status text,
  p_model text default null,
  p_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_cache_write_tokens integer default 0,
  p_cache_read_tokens integer default 0,
  p_cost_usd numeric default 0,
  p_duration_ms integer default null,
  p_ttft_ms integer default null,
  p_stop_reason text default null,
  p_error_code text default null,
  p_refund boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.ai_requests;
  s public.app_settings;
  before_eur numeric;
  after_eur numeric;
  t integer;
begin
  perform private.assert_service();
  if p_status not in ('success','error','aborted') then
    raise exception 'Statut invalide.' using errcode = '22023';
  end if;
  select * into s from public.app_settings where id;
  before_eur := (private.spend_usd() - coalesce((select estimate_usd from public.ai_requests where id = p_request and status = 'pending'), 0)) * s.eur_per_usd;

  update public.ai_requests
     set status = p_status,
         model = p_model,
         input_tokens = greatest(0, coalesce(p_input_tokens, 0)),
         output_tokens = greatest(0, coalesce(p_output_tokens, 0)),
         cache_write_tokens = greatest(0, coalesce(p_cache_write_tokens, 0)),
         cache_read_tokens = greatest(0, coalesce(p_cache_read_tokens, 0)),
         cost_usd = case when p_refund then 0 else greatest(0, coalesce(p_cost_usd, 0)) end,
         duration_ms = p_duration_ms,
         ttft_ms = p_ttft_ms,
         stop_reason = p_stop_reason,
         error_code = p_error_code,
         finished_at = now()
   where id = p_request and status = 'pending'
  returning * into r;
  if not found then return null; end if;

  if p_refund and r.user_id is not null then
    update public.daily_usage
       set used = greatest(0, used - 1), opus_used = greatest(0, opus_used - (r.tier = 'opus')::int)
     where user_id = r.user_id and day = r.day;
    update public.profiles set requests_total = greatest(0, requests_total - 1) where id = r.user_id;
  end if;

  insert into public.events (type, user_id, detail)
  values (case when p_status = 'success' then 'ai_success' else 'ai_error' end, r.user_id,
          concat_ws(' · ', r.tier, nullif(p_error_code, ''), case when p_status = 'aborted' then 'interrompue' end));

  after_eur := private.spend_usd() * s.eur_per_usd;
  if s.budget_eur > 0 then
    foreach t in array array[50, 80, 95] loop
      if before_eur < s.budget_eur * t / 100 and after_eur >= s.budget_eur * t / 100 then
        insert into public.events (type, detail) values ('budget_alert', t || ' %');
      end if;
    end loop;
  end if;

  return private.quota_json(r.user_id);
end $$;

-- Quota du jour pour l'étudiant connecté (lecture seule).
create or replace function public.my_quota() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.quota_json((select auth.uid()))
$$;

-- Journal applicatif écrit par le serveur (connexions échouées, suppression de compte…).
create or replace function public.log_event(p_type text, p_user uuid default null, p_actor uuid default null, p_detail text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  insert into public.events (type, user_id, actor_id, detail) values (p_type, p_user, p_actor, left(p_detail, 500));
end $$;

revoke execute on function
  public.user_context(uuid), public.after_sign_in(uuid), public.sync_auth_config(text[], text[]),
  public.ai_budget_state(), public.ai_begin(uuid, text, numeric, text, numeric, text[]),
  public.ai_finish(bigint, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, boolean),
  public.log_event(text, uuid, uuid, text)
from public, anon, authenticated;
grant execute on function
  public.user_context(uuid), public.after_sign_in(uuid), public.sync_auth_config(text[], text[]),
  public.ai_budget_state(), public.ai_begin(uuid, text, numeric, text, numeric, text[]),
  public.ai_finish(bigint, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, boolean),
  public.log_event(text, uuid, uuid, text)
to service_role;

revoke execute on function public.my_quota() from public, anon;
grant execute on function public.my_quota() to authenticated;
