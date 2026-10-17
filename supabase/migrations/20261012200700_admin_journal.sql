-- Alexandrie — accueil du journal de l'espace « Analyse » (server/admin.ts) dans la base.
-- Heures, latences, échecs, connexions et consommation par étudiant se déduisent déjà de ai_requests et events ;
-- on ajoute ici ce qui manquait : types d'événements, valeurs avant/après des actions admin, motif de suspension,
-- mesure d'audience agrégée par jour (aucune donnée personnelle) et durées de conservation.

alter table public.events drop constraint events_type_check;
alter table public.events add constraint events_type_check check (type in (
  'signup','login','login_failed','login_rate_limited','admin_denied',
  'ai_success','ai_error','quota_reached','request_blocked',
  'account_suspended','account_reactivated','account_disabled','account_deleted',
  'quota_changed','settings_changed','budget_alert','admin_granted','admin_revoked','data_exported','export'));
alter table public.events
  add column resource text check (char_length(resource) <= 120),
  add column before_value text check (char_length(before_value) <= 500),
  add column after_value text check (char_length(after_value) <= 500);

alter table public.profiles
  add column status_reason text check (char_length(status_reason) <= 300),
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references public.profiles(id) on delete set null;

alter table public.app_settings
  add column activity_retention_days integer not null default 365 check (activity_retention_days between 30 and 3650),
  add column analytics_retention_days integer not null default 395 check (analytics_retention_days between 30 and 3650);

-- Mesure d'audience : compteurs agrégés par jour (pages vues, appareils, navigateurs, erreurs, performances, parcours).
-- Exemple : (2026-10-12, 'views', '/chat', 42). Jamais d'identifiant d'étudiant, d'IP ni de User-Agent brut.
create table public.analytics_daily (
  day    date not null,
  metric text not null check (char_length(metric) <= 40),
  key    text not null check (char_length(key) <= 120),
  value  numeric not null default 0,
  primary key (day, metric, key)
);
alter table public.analytics_daily enable row level security;
revoke all on public.analytics_daily from anon, authenticated;
grant select on public.analytics_daily to authenticated;
grant all on public.analytics_daily to service_role;
create policy analytics_admin on public.analytics_daily for select to authenticated using ((select private.is_admin()));

-- Incrémente plusieurs compteurs du jour en une fois : [{"metric":"views","key":"/chat","value":1}, …]
create or replace function public.analytics_bump(p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'Mesures invalides.' using errcode = '22023';
  end if;
  insert into public.analytics_daily (day, metric, key, value)
  select private.paris_today(), left(r ->> 'metric', 40), left(r ->> 'key', 120), sum(coalesce((r ->> 'value')::numeric, 1))
    from jsonb_array_elements(p_rows) r
   where coalesce(r ->> 'metric', '') <> '' and coalesce(r ->> 'key', '') <> ''
   group by 1, 2, 3
  on conflict (day, metric, key) do update set value = public.analytics_daily.value + excluded.value;
end $$;

-- Journal écrit par le serveur, avec les champs avant/après des actions admin.
create or replace function public.log_event(
  p_type text, p_user uuid default null, p_actor uuid default null, p_detail text default null,
  p_resource text default null, p_before text default null, p_after text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  insert into public.events (type, user_id, actor_id, detail, resource, before_value, after_value)
  values (p_type, p_user, p_actor, left(p_detail, 500), left(p_resource, 120), left(p_before, 500), left(p_after, 500));
end $$;
drop function if exists public.log_event(text, uuid, uuid, text);

-- La purge respecte aussi la mesure d'audience.
create or replace function public.purge_old_data(p_events_days integer default null, p_requests_days integer default 395, p_usage_days integer default 90) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a integer; b integer; c integer; d integer; s public.app_settings;
begin
  perform private.assert_service();
  select * into s from public.app_settings where id;
  delete from public.events where day < private.paris_today() - greatest(30, coalesce(p_events_days, s.activity_retention_days)); get diagnostics a = row_count;
  delete from public.ai_requests where day < private.paris_today() - greatest(30, p_requests_days) and status <> 'pending'; get diagnostics b = row_count;
  delete from public.daily_usage where day < private.paris_today() - greatest(7, p_usage_days); get diagnostics c = row_count;
  delete from public.analytics_daily where day < private.paris_today() - greatest(30, s.analytics_retention_days); get diagnostics d = row_count;
  return jsonb_build_object('events', a, 'aiRequests', b, 'dailyUsage', c, 'analytics', d);
end $$;

revoke execute on function public.analytics_bump(jsonb), public.log_event(text, uuid, uuid, text, text, text, text),
  public.purge_old_data(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.analytics_bump(jsonb), public.log_event(text, uuid, uuid, text, text, text, text),
  public.purge_old_data(integer, integer, integer) to service_role;
