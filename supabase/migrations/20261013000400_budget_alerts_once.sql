-- Alexandrie — alertes budget 50 / 80 / 95 % : émises une seule fois, réarmées comme dans server/admin.ts.
-- Avant : détection « avant / après » dans ai_finish, qui pouvait doubler l'alerte (deux requêtes finies en même temps)
-- ou la manquer (budget initial abaissé sous la dépense). Désormais un seuil atteint est inscrit dans une table :
-- l'insertion atomique garantit un seul événement ; le seuil est réarmé si la dépense repasse dessous (budget relevé).
-- La dépense comptée est la dépense réelle (requêtes terminées), pas les réservations en cours.

create table private.budget_alerts_sent (
  threshold  integer primary key check (threshold in (50, 80, 95)),
  reached_at timestamptz not null default now()
);

create or replace function private.check_budget_alerts() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  spent_eur numeric;
  t integer;
  inserted integer;
begin
  select * into s from public.app_settings where id;
  spent_eur := coalesce((select sum(cost_usd) from public.ai_requests where status <> 'pending'), 0) * s.eur_per_usd;
  foreach t in array array[50, 80, 95] loop
    if (s.initial_budget_eur > 0 and spent_eur >= s.initial_budget_eur * t / 100.0) or (s.initial_budget_eur = 0 and spent_eur > 0) then
      insert into private.budget_alerts_sent (threshold) values (t) on conflict do nothing;
      get diagnostics inserted = row_count;
      if inserted > 0 then
        insert into public.events (type, detail)
        values ('budget_alert', t || ' % du budget consommé (' || round(spent_eur, 2) || ' € sur ' || s.initial_budget_eur || ' €)');
      end if;
    else
      delete from private.budget_alerts_sent where threshold = t;
    end if;
  end loop;
end $$;
revoke execute on function private.check_budget_alerts() from public, anon, authenticated, service_role;

-- ai_finish : même comportement, avec la nouvelle vérification des alertes.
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
       set used = greatest(0, used - 1), opus_used = greatest(0, opus_used - (r.tier = 'opus')::int)
     where user_id = r.user_id and day = r.day;
    update public.profiles set requests_total = greatest(0, requests_total - 1) where id = r.user_id;
  end if;

  insert into public.events (type, user_id, detail)
  values (case when p_status = 'success' then 'ai_success' else 'ai_error' end, r.user_id,
          concat_ws(' · ', r.tier, nullif(p_error_code, ''), case when p_status = 'aborted' then 'arrêtée par l’étudiant' end));

  if r.cost_usd > 0 then perform private.check_budget_alerts(); end if;
  return private.quota_json(r.user_id);
end $$;

-- Changer le budget initial ou le taux de conversion déclenche ou réarme les alertes immédiatement.
create or replace function private.after_budget_settings_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.initial_budget_eur is distinct from old.initial_budget_eur or new.eur_per_usd is distinct from old.eur_per_usd then
    perform private.check_budget_alerts();
  end if;
  return new;
end $$;
revoke execute on function private.after_budget_settings_change() from public, anon, authenticated, service_role;
create trigger app_settings_budget_alerts after update of initial_budget_eur, eur_per_usd on public.app_settings
  for each row execute function private.after_budget_settings_change();

-- Date d'atteinte des seuils pour l'espace Analyse : celle de l'alerte en cours (réarmée si le budget a été relevé).
do $$
declare src text; old text;
begin
  select pg_get_functiondef('public.admin_snapshot()'::regprocedure) into old;
  src := replace(old,
    $old$    'alerts', (select jsonb_object_agg(t, (
        select private.ms(min(at)) from (
          select coalesce(finished_at, created_at) at,
                 sum(cost_usd) over (order by coalesce(finished_at, created_at), id) * s.eur_per_usd cum
            from public.ai_requests where cost_usd > 0) c
         where s.initial_budget_eur > 0 and cum >= s.initial_budget_eur * t / 100.0))
      from unnest(array[50, 80, 95]) t),$old$,
    $new$    'alerts', (select jsonb_object_agg(t, (select private.ms(reached_at) from private.budget_alerts_sent a where a.threshold = t))
      from unnest(array[50, 80, 95]) t),$new$);
  if src = old then raise exception 'admin_snapshot : motif alerts introuvable'; end if;
  execute src;
end $$;
