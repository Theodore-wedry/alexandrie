-- Alexandrie — espace « Analyse » branché sur la base.
-- server/admin.ts calcule tous ses écrans à partir de deux structures (store + journal). En mode Supabase, le serveur
-- les reconstruit à chaque requête admin à partir de admin_snapshot() : une seule logique de calcul, des données réelles.

-- 1. Requête rendue au quota (échec avant le premier mot) : à distinguer des requêtes comptées.
alter table public.ai_requests add column refunded boolean not null default false;

-- 2. Budget initial des alertes et des prévisions (préférence de l'espace Analyse).
alter table public.app_settings add column initial_budget_eur numeric(12,2) not null default 5 check (initial_budget_eur between 0 and 100000);

-- ai_finish : marque les requêtes rendues.
create or replace function public.ai_finish(
  p_request bigint, p_status text, p_model text default null,
  p_input_tokens integer default 0, p_output_tokens integer default 0,
  p_cache_write_tokens integer default 0, p_cache_read_tokens integer default 0,
  p_cost_usd numeric default 0, p_duration_ms integer default null, p_ttft_ms integer default null,
  p_stop_reason text default null, p_error_code text default null, p_refund boolean default false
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
       set used = greatest(0, used - 1), opus_used = greatest(0, opus_used - (r.tier = 'opus')::int)
     where user_id = r.user_id and day = r.day;
    update public.profiles set requests_total = greatest(0, requests_total - 1) where id = r.user_id;
  end if;

  insert into public.events (type, user_id, detail)
  values (case when p_status = 'success' then 'ai_success' else 'ai_error' end, r.user_id,
          concat_ws(' · ', r.tier, nullif(p_error_code, ''), case when p_status = 'aborted' then 'arrêtée par l’étudiant' end));

  after_eur := private.spend_usd() * s.eur_per_usd;
  if s.initial_budget_eur > 0 then
    foreach t in array array[50, 80, 95] loop
      if before_eur < s.initial_budget_eur * t / 100 and after_eur >= s.initial_budget_eur * t / 100 then
        insert into public.events (type, detail)
        values ('budget_alert', t || ' % du budget consommé (' || round(after_eur, 2) || ' € sur ' || s.initial_budget_eur || ' €)');
      end if;
    end loop;
  end if;

  return private.quota_json(r.user_id);
end $$;

-- 3. Passer d'Opus à Sonnet (limite Opus du jour) n'est pas un refus : pas de ligne « blocked ».
do $$
declare src text; old text;
begin
  select pg_get_functiondef('public.ai_begin(uuid, text, numeric, text, numeric, text[], uuid)'::regprocedure) into old;
  src := replace(old,
    $old$    code := 'opus_limit';$old$,
    $new$    return jsonb_build_object('ok', false, 'code', 'opus_limit', 'quota', private.quota_json(p_user));$new$);
  if src = old then raise exception 'ai_begin : motif opus_limit introuvable'; end if;
  execute src;
end $$;

-- 4. Le serveur journalise lui-même chaque réglage modifié (valeur avant / après) : plus d'événement global ici.
do $$
declare src text; old text;
begin
  select pg_get_functiondef('public.admin_update_settings(jsonb, uuid)'::regprocedure) into old;
  src := replace(old,
    $old$  insert into public.events (type, actor_id, detail)
  values ('settings_changed', actor, left((select string_agg(k, ', ' order by k) from jsonb_object_keys(p) k), 500));
$old$, '');
  if src = old then raise exception 'admin_update_settings : motif settings_changed introuvable'; end if;
  execute src;
end $$;

-- 5. Statut et quota d'un compte, journalisés comme dans server/admin.ts (ressource, avant, après, motif).
create or replace function public.admin_update_user(p_id uuid, p_patch jsonb, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  s public.app_settings;
  actor uuid := coalesce((select auth.uid()), p_actor);
  new_status text;
  new_limit integer;
  reason text := nullif(left(trim(coalesce(p_patch ->> 'reason', '')), 200), '');
  fmt_limit text;
begin
  perform private.assert_admin();
  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_id for update;
  if not found then raise exception 'Étudiant introuvable.' using errcode = 'P0002'; end if;

  if p_patch ? 'status' then
    new_status := p_patch ->> 'status';
    if new_status not in ('active','suspended','disabled') then raise exception 'Statut invalide.' using errcode = '22023'; end if;
    if p_id = actor and new_status <> 'active' then raise exception 'Tu ne peux pas suspendre ton propre compte.' using errcode = '22023'; end if;
    if new_status <> p.status then
      update public.profiles
         set status = new_status,
             status_reason = case when new_status = 'active' then null else reason end,
             status_changed_at = now(), status_changed_by = actor
       where id = p_id;
      insert into public.events (type, user_id, actor_id, resource, before_value, after_value, detail)
      values (case new_status when 'active' then 'account_reactivated' when 'suspended' then 'account_suspended' else 'account_disabled' end,
              p_id, actor, 'Compte étudiant', p.status, new_status, reason);
    end if;
  end if;

  if p_patch ? 'dailyLimit' then
    if jsonb_typeof(p_patch -> 'dailyLimit') = 'null' then new_limit := null;
    elsif jsonb_typeof(p_patch -> 'dailyLimit') = 'number' and (p_patch ->> 'dailyLimit')::numeric = round((p_patch ->> 'dailyLimit')::numeric) then
      new_limit := (p_patch ->> 'dailyLimit')::int;
    else raise exception 'Le quota doit être un nombre entier entre 0 et 1 000.' using errcode = '22023';
    end if;
    if new_limit is distinct from p.daily_limit then
      update public.profiles set daily_limit = new_limit where id = p_id;
      fmt_limit := 'par défaut (' || s.daily_limit || ')';
      insert into public.events (type, user_id, actor_id, resource, before_value, after_value)
      values ('quota_changed', p_id, actor, 'Quota individuel', coalesce(p.daily_limit::text, fmt_limit), coalesce(new_limit::text, fmt_limit));
    end if;
  end if;

  return private.user_row(p_id);
end $$;

-- 6. Préférences de l'espace Analyse.
create or replace function public.admin_update_preferences(p jsonb, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.app_settings; actor uuid := coalesce((select auth.uid()), p_actor);
begin
  perform private.assert_admin();
  select * into s from public.app_settings where id for update;
  update public.app_settings set
    initial_budget_eur = coalesce((p ->> 'initialBudgetEur')::numeric, initial_budget_eur),
    activity_retention_days = coalesce(round((p ->> 'activityRetentionDays')::numeric)::int, activity_retention_days),
    analytics_retention_days = coalesce(round((p ->> 'analyticsRetentionDays')::numeric)::int, analytics_retention_days)
  where id;
  insert into public.events (type, actor_id, resource, before_value, after_value)
  select 'settings_changed', actor, 'Préférence ' || k, b, a from (values
    ('initialBudgetEur', s.initial_budget_eur::text, (select initial_budget_eur::text from public.app_settings where id)),
    ('activityRetentionDays', s.activity_retention_days::text, (select activity_retention_days::text from public.app_settings where id)),
    ('analyticsRetentionDays', s.analytics_retention_days::text, (select analytics_retention_days::text from public.app_settings where id))) v(k, b, a)
  where b is distinct from a;
  return (select jsonb_build_object('initialBudgetEur', initial_budget_eur, 'activityRetentionDays', activity_retention_days, 'analyticsRetentionDays', analytics_retention_days)
            from public.app_settings where id);
end $$;

-- 7. Photographie des données pour l'espace Analyse (tableaux compacts ; aucun contenu de conversation).
create or replace function public.admin_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.app_settings;
  events_from date;
  analytics_from date;
begin
  perform private.assert_admin();
  select * into s from public.app_settings where id;
  events_from := private.paris_today() - s.activity_retention_days;
  analytics_from := private.paris_today() - s.analytics_retention_days;
  return jsonb_build_object(
    'settings', private.settings_json(),
    'prefs', jsonb_build_object('initialBudgetEur', s.initial_budget_eur, 'activityRetentionDays', s.activity_retention_days, 'analyticsRetentionDays', s.analytics_retention_days),
    'users', coalesce((select jsonb_agg(jsonb_build_array(
        p.id, p.email, coalesce(p.display_name, ''), p.role, p.status, p.daily_limit, private.ms(p.created_at),
        p.status_reason, private.ms(p.status_changed_at), p.status_changed_by,
        private.ms(greatest(p.last_sign_in_at, p.last_active_at)))) from public.profiles p), '[]'::jsonb),
    -- Requêtes comptées (réponse partie, même interrompue), par jour, étudiant et modèle.
    'requests', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), user_id, tier, n, inp, outp, cw, cr, cost)) from (
        select day, user_id, tier, count(*) n, sum(input_tokens) inp, sum(output_tokens) outp, sum(cache_write_tokens) cw, sum(cache_read_tokens) cr, sum(cost_usd) cost
          from public.ai_requests where status in ('success','aborted','error') and not refunded and tier is not null
         group by 1, 2, 3) x), '[]'::jsonb),
    'usage', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), user_id, used)) from public.daily_usage where used > 0), '[]'::jsonb),
    -- Par jour et modèle : échecs comptés, échecs avant réponse, succès et temps de réponse.
    'outcomes', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), tier, failed, failed_before, lat_sum, lat_n)) from (
        select day, tier,
               count(*) filter (where status = 'error' and not refunded) failed,
               count(*) filter (where status = 'error' and refunded) failed_before,
               coalesce(sum(duration_ms) filter (where status in ('success','aborted') and duration_ms is not null), 0) lat_sum,
               count(*) filter (where status in ('success','aborted') and duration_ms is not null) lat_n
          from public.ai_requests where status in ('success','aborted','error') group by 1, 2) x), '[]'::jsonb),
    'hourly', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), hour, n)) from (
        select day, hour, count(*) n from public.ai_requests where status in ('success','aborted') and not refunded group by 1, 2) x), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), reason, n)) from (
        select day, case when block_reason = 'quota' then 'quota' when block_reason like 'account_%' then 'suspended' else 'budget' end reason, count(*) n
          from public.ai_requests where status = 'blocked' group by 1, 2) x), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_array(private.ms(created_at), to_char(day, 'YYYY-MM-DD'), user_id, tier, model, input_tokens, output_tokens,
          cache_write_tokens, cache_read_tokens, cost_usd, coalesce(route_score, 0), coalesce(route_reasons, '{}'),
          case status when 'success' then 'ok' when 'aborted' then 'stopped' else 'error' end) order by id) from (
        select * from public.ai_requests where status in ('success','aborted','error') and not refunded and tier is not null order by id desc limit 5000) x), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_array(id, private.ms(created_at), to_char(day, 'YYYY-MM-DD'), type, user_id, actor_id, resource, before_value, after_value, detail) order by id) from (
        select * from public.events where day >= events_from order by id desc limit 20000) x), '[]'::jsonb),
    'analytics', coalesce((select jsonb_agg(jsonb_build_array(to_char(day, 'YYYY-MM-DD'), metric, key, value)) from public.analytics_daily where day >= analytics_from), '[]'::jsonb),
    'alerts', (select jsonb_object_agg(t, (
        select private.ms(min(at)) from (
          select coalesce(finished_at, created_at) at,
                 sum(cost_usd) over (order by coalesce(finished_at, created_at), id) * s.eur_per_usd cum
            from public.ai_requests where cost_usd > 0) c
         where s.initial_budget_eur > 0 and cum >= s.initial_budget_eur * t / 100.0))
      from unnest(array[50, 80, 95]) t),
    'since', private.ms(least((select min(created_at) from public.events), (select min(created_at) from public.ai_requests), now())),
    'analyticsSince', (select private.ms(min(day)::timestamp at time zone 'Europe/Paris') from public.analytics_daily)
  );
end $$;

revoke execute on function public.admin_snapshot(), public.admin_update_preferences(jsonb, uuid), public.admin_update_user(uuid, jsonb, uuid) from public, anon;
grant execute on function public.admin_snapshot(), public.admin_update_preferences(jsonb, uuid), public.admin_update_user(uuid, jsonb, uuid) to authenticated, service_role;
revoke execute on function public.ai_finish(bigint, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, boolean),
  public.ai_begin(uuid, text, numeric, text, numeric, text[], uuid) from public, anon, authenticated;
grant execute on function public.ai_finish(bigint, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, boolean),
  public.ai_begin(uuid, text, numeric, text, numeric, text[], uuid) to service_role;
