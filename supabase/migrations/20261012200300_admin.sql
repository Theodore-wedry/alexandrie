-- Alexandrie — espace administrateur.
-- Chaque fonction vérifie elle-même le rôle (private.assert_admin) : le serveur les appelle avec le jeton
-- de l'administrateur connecté, si bien qu'une erreur côté serveur ne pourrait pas exposer ces données à un étudiant.
-- Formes JSON identiques aux types de src/admin/api.ts. Montants en euros (taux eur_per_usd des réglages).
-- Aucune de ces fonctions ne lit les conversations ou les messages.

create or replace function private.rate() returns numeric
language sql stable security definer set search_path = '' as $$
  select eur_per_usd from public.app_settings where id
$$;

create or replace function private.eur(p_usd numeric) returns numeric
language sql stable set search_path = '' as $$
  select round(coalesce(p_usd, 0) * private.rate(), 6)
$$;

create or replace function private.ms(p_ts timestamptz) returns bigint
language sql immutable set search_path = '' as $$
  select (extract(epoch from p_ts) * 1000)::bigint
$$;

-- Bornes de période validées : par défaut les 30 derniers jours, au plus 400 jours.
create or replace function private.range_from(p_from date, p_to date) returns date
language sql stable set search_path = '' as $$
  select greatest(coalesce(p_from, coalesce(p_to, private.paris_today()) - 29), coalesce(p_to, private.paris_today()) - 399)
$$;

-- Requêtes « réelles » : tout sauf les requêtes refusées avant appel (quota, budget…).
-- Série quotidienne : DaySeries[]
create or replace function private.day_series(p_from date, p_to date, p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  ), req as (
    select day,
           count(*) filter (where status <> 'blocked') as requests,
           count(*) filter (where status = 'error') as failed,
           count(*) filter (where status = 'blocked') as blocked,
           count(distinct user_id) filter (where status <> 'blocked') as active,
           sum(cost_usd) as cost,
           count(*) filter (where status <> 'blocked' and tier = 'haiku') as haiku,
           count(*) filter (where status <> 'blocked' and tier = 'sonnet') as sonnet,
           count(*) filter (where status <> 'blocked' and tier = 'opus') as opus
      from public.ai_requests
     where day between p_from and p_to and (p_user is null or user_id = p_user)
     group by day
  ), sig as (
    select (created_at at time zone 'Europe/Paris')::date as day, count(*) as signups
      from public.profiles
     where (created_at at time zone 'Europe/Paris')::date between p_from and p_to and (p_user is null or id = p_user)
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', to_char(days.day, 'YYYY-MM-DD'),
           'signups', coalesce(sig.signups, 0),
           'requests', coalesce(req.requests, 0),
           'failed', coalesce(req.failed, 0),
           'blocked', coalesce(req.blocked, 0),
           'active', coalesce(req.active, 0),
           'costEur', private.eur(req.cost),
           'models', jsonb_build_object('haiku', coalesce(req.haiku, 0), 'sonnet', coalesce(req.sonnet, 0), 'opus', coalesce(req.opus, 0))
         ) order by days.day), '[]'::jsonb)
    from days left join req using (day) left join sig using (day)
$$;

-- Requêtes par heure de Paris (0–23) sur la période.
create or replace function private.hourly(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(coalesce(c.n, 0) order by h)
    from generate_series(0, 23) h
    left join (
      select hour, count(*) as n from public.ai_requests
       where day between p_from and p_to and status <> 'blocked' group by hour
    ) c on c.hour = h
$$;

-- Seuils d'alerte budget (50, 80, 95 %) : atteints ou non, et à quel moment.
create or replace function private.budget_alerts() returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select budget_eur, eur_per_usd from public.app_settings where id),
  cum as (
    select coalesce(finished_at, created_at) as at,
           sum(cost_usd) over (order by coalesce(finished_at, created_at), id) * (select eur_per_usd from s) as eur
      from public.ai_requests where cost_usd > 0
  ),
  total as (select coalesce(sum(cost_usd), 0) * (select eur_per_usd from s) as eur from public.ai_requests)
  select jsonb_agg(jsonb_build_object(
           'threshold', t,
           'reached', (select eur from total) >= (select budget_eur from s) * t / 100.0,
           'reachedAt', case when (select eur from total) >= (select budget_eur from s) * t / 100.0 then
             (select to_char(min(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from cum where eur >= (select budget_eur from s) * t / 100.0)
           end
         ) order by t)
    from unnest(array[50, 80, 95]) t
$$;

-- Ligne utilisateur : UserRow
create or replace function private.user_row(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'name', coalesce(p.display_name, ''),
    'email', p.email,
    'role', p.role,
    'status', p.status,
    'createdAt', private.ms(p.created_at),
    'lastActiveAt', private.ms(greatest(p.last_sign_in_at, p.last_active_at)),
    'totalRequests', p.requests_total,
    'todayRequests', coalesce((q ->> 'used')::int, 0),
    'dailyLimit', q -> 'limit',
    'customLimit', p.daily_limit,
    'remainingToday', q -> 'remaining',
    'costEur', private.eur((select sum(cost_usd) from public.ai_requests where user_id = p.id))
  )
  from public.profiles p, lateral (select private.quota_json(p.id) as q) quota
  where p.id = p_user
$$;

create or replace function private.event_row(e public.events) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id,
    'at', private.ms(e.created_at),
    'type', e.type,
    'user', (select email from public.profiles where id = e.user_id),
    'actor', (select email from public.profiles where id = e.actor_id),
    'detail', e.detail
  )
$$;

-- ───────── Vue d'ensemble : Overview ─────────
create or replace function public.admin_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t date := private.paris_today();
  f date;
  e date := coalesce(p_to, private.paris_today());
  s public.app_settings;
  spent numeric;
  range_requests bigint;
  range_active bigint;
begin
  perform private.assert_admin();
  f := private.range_from(p_from, p_to);
  if f > e then raise exception 'Période invalide.' using errcode = '22023'; end if;
  select * into s from public.app_settings where id;
  spent := private.eur((select sum(cost_usd) from public.ai_requests));
  select count(*) filter (where status <> 'blocked'), count(distinct user_id) filter (where status <> 'blocked')
    into range_requests, range_active
    from public.ai_requests where day between f and e;

  return jsonb_build_object(
    'generatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'collectedSince', (select to_char(least(
        (select min(day) from public.ai_requests),
        (select min((created_at at time zone 'Europe/Paris')::date) from public.profiles)), 'YYYY-MM-DD')),
    'users', (select jsonb_build_object(
        'total', count(*),
        'newToday', count(*) filter (where (created_at at time zone 'Europe/Paris')::date = t),
        'new7', count(*) filter (where (created_at at time zone 'Europe/Paris')::date > t - 7),
        'new30', count(*) filter (where (created_at at time zone 'Europe/Paris')::date > t - 30),
        'activeToday', (select count(distinct user_id) from public.ai_requests where status <> 'blocked' and day = t),
        'active7', (select count(distinct user_id) from public.ai_requests where status <> 'blocked' and day > t - 7),
        'active30', (select count(distinct user_id) from public.ai_requests where status <> 'blocked' and day > t - 30))
      from public.profiles),
    'requests', (select jsonb_build_object(
        'total', count(*) filter (where status <> 'blocked'),
        'today', count(*) filter (where status <> 'blocked' and day = t),
        'last7', count(*) filter (where status <> 'blocked' and day > t - 7),
        'last30', count(*) filter (where status <> 'blocked' and day > t - 30),
        'failed', count(*) filter (where status = 'error' and day between f and e),
        'blocked', count(*) filter (where status = 'blocked' and day between f and e),
        'avgPerUser', case when range_active > 0 then round(range_requests::numeric / range_active, 2) else 0 end)
      from public.ai_requests),
    'cost', (select jsonb_build_object(
        'totalEur', spent,
        'todayEur', private.eur(sum(cost_usd) filter (where day = t)),
        'last7Eur', private.eur(sum(cost_usd) filter (where day > t - 7)),
        'last30Eur', private.eur(sum(cost_usd) filter (where day > t - 30)),
        'budgetEur', s.budget_eur,
        'remainingEur', greatest(0, s.budget_eur - spent),
        'usedPct', case when s.budget_eur > 0 then round(spent / s.budget_eur, 4) else 1 end)
      from public.ai_requests),
    'series', private.day_series(f, e),
    'hourly', private.hourly(f, e),
    'alerts', private.budget_alerts()
  );
end $$;

-- ───────── Étudiants ─────────
create or replace function public.admin_users(p_q text default null, p_status text default null, p_sort text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(lower(trim(coalesce(p_q, ''))), '');
begin
  perform private.assert_admin();
  return jsonb_build_object('users', coalesce((
    select jsonb_agg(r order by
             case when p_sort = 'name' then lower(coalesce(nullif(r ->> 'name', ''), r ->> 'email')) end,
             case when p_sort = 'email' then r ->> 'email' end,
             case when p_sort = 'requests' then (r ->> 'totalRequests')::bigint end desc,
             case when p_sort = 'today' then (r ->> 'todayRequests')::bigint end desc,
             case when p_sort = 'cost' then (r ->> 'costEur')::numeric end desc,
             case when p_sort = 'active' then coalesce((r ->> 'lastActiveAt')::bigint, 0) end desc,
             (r ->> 'createdAt')::bigint desc)
      from (
        select private.user_row(p.id) as r
          from public.profiles p
         where (q is null or lower(p.email) like '%' || q || '%' or lower(coalesce(p.display_name, '')) like '%' || q || '%')
           and (p_status is null or p_status = '' or p_status = 'all' or p.status = p_status
                or (p_status = 'admin' and p.role = 'admin') or (p_status = 'student' and p.role = 'student'))
         limit 2000
      ) rows), '[]'::jsonb));
end $$;

create or replace function public.admin_user(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t date := private.paris_today();
begin
  perform private.assert_admin();
  if not exists (select 1 from public.profiles where id = p_id) then return null; end if;
  return jsonb_build_object(
    'user', private.user_row(p_id),
    'series', (select jsonb_agg(jsonb_build_object('day', d ->> 'day', 'requests', (d ->> 'requests')::int, 'costEur', (d ->> 'costEur')::numeric))
                 from jsonb_array_elements(private.day_series(t - 29, t, p_id)) d),
    'byModel', (select jsonb_agg(jsonb_build_object(
                   'model', m,
                   'requests', (select count(*) from public.ai_requests where user_id = p_id and tier = m and status <> 'blocked'),
                   'costEur', private.eur((select sum(cost_usd) from public.ai_requests where user_id = p_id and tier = m))) order by o)
                 from unnest(array['haiku','sonnet','opus']) with ordinality as x(m, o)),
    'events', coalesce((select jsonb_agg(private.event_row(e) order by e.id desc)
                 from (select * from public.events where user_id = p_id order by id desc limit 50) e), '[]'::jsonb)
  );
end $$;

-- PATCH { status?, dailyLimit? } — dailyLimit null : retour au quota par défaut.
create or replace function public.admin_update_user(p_id uuid, p_patch jsonb, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  actor uuid := coalesce((select auth.uid()), p_actor);
  new_status text;
  new_limit integer;
begin
  perform private.assert_admin();
  select * into p from public.profiles where id = p_id for update;
  if not found then raise exception 'Compte introuvable.' using errcode = 'P0002'; end if;

  if p_patch ? 'status' then
    new_status := p_patch ->> 'status';
    if new_status not in ('active','suspended','disabled') then raise exception 'Statut invalide.' using errcode = '22023'; end if;
    if p_id = actor and new_status <> 'active' then raise exception 'Tu ne peux pas suspendre ton propre compte.' using errcode = '22023'; end if;
    if new_status <> p.status then
      update public.profiles set status = new_status where id = p_id;
      insert into public.events (type, user_id, actor_id)
      values (case new_status when 'active' then 'account_reactivated' when 'suspended' then 'account_suspended' else 'account_disabled' end, p_id, actor);
    end if;
  end if;

  if p_patch ? 'dailyLimit' then
    if jsonb_typeof(p_patch -> 'dailyLimit') = 'null' then new_limit := null;
    elsif jsonb_typeof(p_patch -> 'dailyLimit') = 'number' then new_limit := round((p_patch ->> 'dailyLimit')::numeric)::int;
    else raise exception 'Quota invalide.' using errcode = '22023';
    end if;
    if new_limit is distinct from p.daily_limit then
      update public.profiles set daily_limit = new_limit where id = p_id;
      insert into public.events (type, user_id, actor_id, detail)
      values ('quota_changed', p_id, actor, coalesce(p.daily_limit::text, 'défaut') || ' → ' || coalesce(new_limit::text, 'défaut'));
    end if;
  end if;

  return private.user_row(p_id);
end $$;

-- ───────── Utilisation de l'IA : AiUsage ─────────
create or replace function public.admin_ai_usage(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  f date;
  e date := coalesce(p_to, private.paris_today());
begin
  perform private.assert_admin();
  f := private.range_from(p_from, p_to);
  return jsonb_build_object(
    'totals', (select jsonb_build_object(
        'requests', count(*),
        'inputTokens', coalesce(sum(input_tokens + cache_write_tokens + cache_read_tokens), 0),
        'outputTokens', coalesce(sum(output_tokens), 0),
        'errors', count(*) filter (where status = 'error'),
        'errorRate', case when count(*) > 0 then round((count(*) filter (where status = 'error'))::numeric / count(*), 4) else 0 end,
        'avgCostEur', case when count(*) > 0 then private.eur(sum(cost_usd) / count(*)) else 0 end,
        'costEur', private.eur(sum(cost_usd)))
      from public.ai_requests where day between f and e and status <> 'blocked'),
    'byModel', (select jsonb_agg(jsonb_build_object(
        'model', m,
        'requests', coalesce(st.requests, 0),
        'inputTokens', coalesce(st.input_tokens, 0),
        'outputTokens', coalesce(st.output_tokens, 0),
        'errors', coalesce(st.errors, 0),
        'avgLatencyMs', st.latency,
        'costEur', private.eur(st.cost),
        'avgCostEur', case when coalesce(st.requests, 0) > 0 then private.eur(st.cost / st.requests) else 0 end) order by o)
      from unnest(array['haiku','sonnet','opus']) with ordinality as x(m, o)
      left join lateral (
        select count(*) as requests,
               sum(input_tokens + cache_write_tokens + cache_read_tokens) as input_tokens,
               sum(output_tokens) as output_tokens,
               count(*) filter (where status = 'error') as errors,
               round(avg(duration_ms) filter (where status = 'success')) as latency,
               sum(cost_usd) as cost
          from public.ai_requests where day between f and e and status <> 'blocked' and tier = m
      ) st on true),
    'series', private.day_series(f, e),
    'hourly', private.hourly(f, e),
    'topUsers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, ''), 'email', p.email, 'requests', u.requests, 'costEur', private.eur(u.cost)) order by u.requests desc, u.cost desc)
      from (select user_id, count(*) as requests, sum(cost_usd) as cost from public.ai_requests
             where day between f and e and status <> 'blocked' and user_id is not null
             group by user_id order by count(*) desc, sum(cost_usd) desc limit 10) u
      join public.profiles p on p.id = u.user_id), '[]'::jsonb),
    'latencyCollected', exists (select 1 from public.ai_requests where duration_ms is not null)
  );
end $$;

-- ───────── Budget ─────────
create or replace function public.admin_budget(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t date := private.paris_today();
  f date;
  e date := coalesce(p_to, private.paris_today());
  s public.app_settings;
  spent numeric;
  before_range numeric;
begin
  perform private.assert_admin();
  f := private.range_from(p_from, p_to);
  select * into s from public.app_settings where id;
  spent := private.eur((select sum(cost_usd) from public.ai_requests));
  before_range := private.eur((select sum(cost_usd) from public.ai_requests where day < f));
  return jsonb_build_object(
    'budgetEur', s.budget_eur,
    'eurPerUsd', s.eur_per_usd,
    'spentEur', spent,
    'remainingEur', greatest(0, s.budget_eur - spent),
    'usedPct', case when s.budget_eur > 0 then round(spent / s.budget_eur, 4) else 1 end,
    'todayEur', private.eur((select sum(cost_usd) from public.ai_requests where day = t)),
    'last7Eur', private.eur((select sum(cost_usd) from public.ai_requests where day > t - 7)),
    'last30Eur', private.eur((select sum(cost_usd) from public.ai_requests where day > t - 30)),
    'avgPerStudentEur', coalesce((select private.eur(sum(cost_usd) / nullif(count(distinct user_id), 0)) from public.ai_requests where status <> 'blocked'), 0),
    'avgPerRequestEur', coalesce((select private.eur(sum(cost_usd) / nullif(count(*), 0)) from public.ai_requests where status not in ('blocked','pending')), 0),
    'byModel', (select jsonb_agg(jsonb_build_object(
        'model', m,
        'costEur', private.eur((select sum(cost_usd) from public.ai_requests where tier = m)),
        'capEur', case m when 'opus' then s.opus_budget_eur when 'haiku' then s.haiku_budget_eur else s.sonnet_budget_eur end) order by o)
      from unnest(array['haiku','sonnet','opus']) with ordinality as x(m, o)),
    'series', (select jsonb_agg(jsonb_build_object('day', day, 'costEur', cost, 'cumulativeEur', before_range + cum) order by day)
               from (select d ->> 'day' as day, (d ->> 'costEur')::numeric as cost,
                            sum((d ->> 'costEur')::numeric) over (order by d ->> 'day') as cum
                       from jsonb_array_elements(private.day_series(f, e)) d) x),
    'alerts', private.budget_alerts(),
    'blocked', spent >= s.budget_eur
  );
end $$;

-- ───────── Limites et quotas : Limits ─────────
create or replace function public.admin_limits() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t date := private.paris_today();
  s public.app_settings;
begin
  perform private.assert_admin();
  select * into s from public.app_settings where id;
  return jsonb_build_object(
    'dailyLimit', s.daily_limit,
    'adminUnlimited', s.admin_unlimited,
    'opusDailyPerUser', s.opus_daily_per_user,
    'overrides', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', coalesce(display_name, ''), 'email', email, 'dailyLimit', daily_limit) order by email)
                   from public.profiles where daily_limit is not null), '[]'::jsonb),
    'reachedToday', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, ''), 'email', p.email, 'used', d.used, 'limit', coalesce(p.daily_limit, s.daily_limit)) order by p.email)
                   from public.daily_usage d join public.profiles p on p.id = d.user_id
                  where d.day = t and not (p.role = 'admin' and s.admin_unlimited) and d.used >= coalesce(p.daily_limit, s.daily_limit)), '[]'::jsonb),
    'blocked', (select jsonb_build_object(
        'today', count(*) filter (where day = t),
        'last7', count(*) filter (where day > t - 7),
        'last30', count(*),
        'byReason', coalesce((select jsonb_object_agg(block_reason, n) from (
            select block_reason, count(*) as n from public.ai_requests
             where status = 'blocked' and day > t - 30 group by block_reason) r), '{}'::jsonb))
      from public.ai_requests where status = 'blocked' and day > t - 30)
  );
end $$;

-- ───────── Journal : Activity (50 par page) ─────────
create or replace function public.admin_activity(p_type text default null, p_from date default null, p_to date default null, p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pg integer := greatest(1, coalesce(p_page, 1));
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'events', coalesce((select jsonb_agg(private.event_row(e) order by e.id desc) from (
        select * from public.events
         where (p_type is null or p_type = '' or type = p_type)
           and (p_from is null or day >= p_from) and (p_to is null or day <= p_to)
         order by id desc limit 50 offset (pg - 1) * 50) e), '[]'::jsonb),
    'total', (select count(*) from public.events
               where (p_type is null or p_type = '' or type = p_type)
                 and (p_from is null or day >= p_from) and (p_to is null or day <= p_to)),
    'collectedSince', (select to_char(min(day), 'YYYY-MM-DD') from public.events)
  );
end $$;

-- ───────── Réglages : Settings (mêmes champs que server/config.ts) ─────────
create or replace function private.settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'dailyLimit', daily_limit,
    'adminUnlimited', admin_unlimited,
    'budgetEur', budget_eur,
    'eurPerUsd', eur_per_usd,
    'haikuEnabled', 'haiku' = any (allowed_models),
    'sonnetEnabled', 'sonnet' = any (allowed_models),
    'opusEnabled', 'opus' = any (allowed_models),
    'defaultTier', default_tier,
    'opusMaxShare', opus_max_share,
    'opusBudgetEur', opus_budget_eur,
    'haikuBudgetEur', haiku_budget_eur,
    'sonnetBudgetEur', sonnet_budget_eur,
    'opusDailyPerUser', opus_daily_per_user,
    'opusThreshold', opus_threshold,
    'extraOpusKeywords', to_jsonb(extra_opus_keywords),
    'extraHaikuKeywords', to_jsonb(extra_haiku_keywords),
    'maxTokens', jsonb_build_object('haiku', max_tokens_haiku, 'sonnet', max_tokens_sonnet, 'opus', max_tokens_opus),
    'effort', jsonb_build_object('haiku', effort_haiku, 'sonnet', effort_sonnet, 'opus', effort_opus),
    'historyMessages', history_messages,
    'historyChars', history_chars,
    'promptCaching', prompt_caching,
    'fallbacks', fallbacks,
    'maxAttachmentMb', max_attachment_mb
  ) from public.app_settings where id
$$;

-- Le serveur lit les réglages avec sa clé ; un administrateur peut aussi les lire.
create or replace function public.get_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return private.settings_json();
end $$;

-- Mise à jour partielle. Les contraintes de la table rejettent toute valeur hors limites.
create or replace function public.admin_update_settings(p jsonb, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  models text[];
  actor uuid := coalesce((select auth.uid()), p_actor);
  words_opus text[];
  words_haiku text[];
begin
  perform private.assert_admin();
  if jsonb_typeof(p) <> 'object' then raise exception 'Réglages invalides.' using errcode = '22023'; end if;
  select * into s from public.app_settings where id for update;

  models := array(select m from unnest(array['haiku','sonnet','opus']) m
                   where coalesce((p ->> (m || 'Enabled'))::boolean, m = any (s.allowed_models)));
  if cardinality(models) = 0 then raise exception 'Au moins un modèle doit rester autorisé.' using errcode = '22023'; end if;
  if p ? 'extraOpusKeywords' then
    words_opus := array(select distinct lower(trim(w)) from jsonb_array_elements_text(p -> 'extraOpusKeywords') w where trim(w) <> '' limit 200);
  end if;
  if p ? 'extraHaikuKeywords' then
    words_haiku := array(select distinct lower(trim(w)) from jsonb_array_elements_text(p -> 'extraHaikuKeywords') w where trim(w) <> '' limit 200);
  end if;

  update public.app_settings set
    daily_limit          = coalesce(round((p ->> 'dailyLimit')::numeric)::int, daily_limit),
    admin_unlimited      = coalesce((p ->> 'adminUnlimited')::boolean, admin_unlimited),
    budget_eur           = coalesce((p ->> 'budgetEur')::numeric, budget_eur),
    eur_per_usd          = coalesce((p ->> 'eurPerUsd')::numeric, eur_per_usd),
    allowed_models       = models,
    default_tier         = coalesce(p ->> 'defaultTier', case when default_tier = any (models) then default_tier else models[1] end),
    opus_max_share       = coalesce((p ->> 'opusMaxShare')::numeric, opus_max_share),
    opus_budget_eur      = coalesce((p ->> 'opusBudgetEur')::numeric, opus_budget_eur),
    haiku_budget_eur     = case when p ? 'haikuBudgetEur' then (p ->> 'haikuBudgetEur')::numeric else haiku_budget_eur end,
    sonnet_budget_eur    = case when p ? 'sonnetBudgetEur' then (p ->> 'sonnetBudgetEur')::numeric else sonnet_budget_eur end,
    opus_daily_per_user  = case when p ? 'opusDailyPerUser' then round((p ->> 'opusDailyPerUser')::numeric)::int else opus_daily_per_user end,
    opus_threshold       = coalesce((p ->> 'opusThreshold')::numeric, opus_threshold),
    extra_opus_keywords  = coalesce(words_opus, extra_opus_keywords),
    extra_haiku_keywords = coalesce(words_haiku, extra_haiku_keywords),
    max_tokens_haiku     = coalesce(round((p #>> '{maxTokens,haiku}')::numeric)::int, max_tokens_haiku),
    max_tokens_sonnet    = coalesce(round((p #>> '{maxTokens,sonnet}')::numeric)::int, max_tokens_sonnet),
    max_tokens_opus      = coalesce(round((p #>> '{maxTokens,opus}')::numeric)::int, max_tokens_opus),
    effort_haiku         = coalesce(p #>> '{effort,haiku}', effort_haiku),
    effort_sonnet        = coalesce(p #>> '{effort,sonnet}', effort_sonnet),
    effort_opus          = coalesce(p #>> '{effort,opus}', effort_opus),
    history_messages     = coalesce(round((p ->> 'historyMessages')::numeric)::int, history_messages),
    history_chars        = coalesce(round((p ->> 'historyChars')::numeric)::int, history_chars),
    prompt_caching       = coalesce((p ->> 'promptCaching')::boolean, prompt_caching),
    fallbacks            = coalesce((p ->> 'fallbacks')::boolean, fallbacks),
    max_attachment_mb    = coalesce((p ->> 'maxAttachmentMb')::numeric, max_attachment_mb),
    updated_by           = actor
  where id;

  insert into public.events (type, actor_id, detail)
  values ('settings_changed', actor, left((select string_agg(k, ', ' order by k) from jsonb_object_keys(p) k), 500));
  return private.settings_json();
end $$;

-- Droits : authenticated (la fonction vérifie le rôle admin) et service_role.
do $$
declare fn text;
begin
  foreach fn in array array[
    'public.admin_overview(date, date)', 'public.admin_users(text, text, text)', 'public.admin_user(uuid)',
    'public.admin_update_user(uuid, jsonb, uuid)', 'public.admin_ai_usage(date, date)', 'public.admin_budget(date, date)',
    'public.admin_limits()', 'public.admin_activity(text, date, date, integer)', 'public.get_settings()',
    'public.admin_update_settings(jsonb, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;
