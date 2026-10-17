-- Alexandrie — surveillance de l'espace Analyse : présence en ligne, tentatives de connexion détaillées,
-- statistiques en temps réel, tableau de bord analytique et journal par catégorie.
--
-- Confidentialité (RGPD) :
-- - aucun mot de passe : seul le résultat de la vérification (correct / incorrect) est gardé ;
-- - l'adresse IP d'une tentative est effacée après 30 jours (la ligne reste, anonymisée), la ligne après 180 jours ;
-- - la présence n'utilise ni cookie ni identifiant stocké sur l'appareil : `visitor` est une empreinte
--   calculée par le serveur (HMAC du jour + IP + navigateur), qui change chaque jour et ne permet pas de suivre
--   quelqu'un d'un jour à l'autre ; gardée 90 jours ;
-- - navigateur et appareil : familles seulement (ex. « Chrome », « macOS », « desktop »), jamais le User-Agent brut.
-- Accès : clé serveur uniquement (aucune politique RLS) ; le serveur vérifie le rôle admin avant chaque lecture.

alter table public.events drop constraint events_type_check;
alter table public.events add constraint events_type_check check (type in (
  'signup','login','login_failed','login_rate_limited','admin_denied',
  'ai_success','ai_error','quota_reached','request_blocked',
  'account_suspended','account_reactivated','account_disabled','account_deleted',
  'quota_changed','settings_changed','budget_alert','admin_granted','admin_revoked','data_exported','export',
  'admin_login','login_suspicious','login_blocked','ip_banned','ip_unbanned','admin_alert','server_error'));

/* ───────── Tentatives de connexion ───────── */

create table if not exists public.login_attempts (
  id               bigint generated always as identity primary key,
  created_at       timestamptz not null default now(),
  email            text check (char_length(email) <= 120),
  ip               text check (char_length(ip) <= 64),
  device_id        text not null default '' check (char_length(device_id) <= 64),
  country          text check (country ~ '^[A-Z]{2}$'),
  browser          text check (char_length(browser) <= 40),
  os               text check (char_length(os) <= 40),
  device           text check (device in ('desktop','mobile','tablet','bot','unknown')),
  -- success : session ouverte · password_ok : mot de passe correct, code de vérification envoyé
  -- wrong_password · wrong_code · suspended (mot de passe correct, compte suspendu) · rate_limited · banned
  outcome          text not null check (outcome in ('success','password_ok','wrong_password','wrong_code','suspended','rate_limited','banned')),
  status           text generated always as (case when outcome in ('success','password_ok') then 'success'
                                                  when outcome in ('rate_limited','banned') then 'blocked' else 'failure' end) stored,
  password_correct boolean,
  admin_target     boolean not null default false,
  -- Échecs consécutifs (même compte et même IP, 24 h, depuis la dernière réussite), celui-ci compris.
  streak           integer not null default 0,
  -- Durée du blocage en secondes : null = pas de blocage, 0 = jusqu'au déblocage manuel.
  block_seconds    integer check (block_seconds >= 0)
);
create index if not exists login_attempts_created on public.login_attempts (created_at desc);
create index if not exists login_attempts_email on public.login_attempts (email, created_at desc);
create index if not exists login_attempts_ip on public.login_attempts (ip, created_at desc);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;
comment on table public.login_attempts is 'Tentatives de connexion (résultat, IP 30 jours, pays, familles de navigateur et d’appareil). Jamais de mot de passe. Serveur uniquement.';

/* ───────── Présence ───────── */

create table if not exists public.presence (
  visitor     text primary key check (char_length(visitor) <= 64),
  user_id     uuid references public.profiles(id) on delete cascade,
  is_admin    boolean not null default false,
  path        text check (char_length(path) <= 60),
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index if not exists presence_last_seen on public.presence (last_seen desc);
alter table public.presence enable row level security;
revoke all on public.presence from anon, authenticated;

create table if not exists public.presence_hours (
  hour      timestamptz not null,
  visitor   text not null check (char_length(visitor) <= 64),
  user_id   uuid references public.profiles(id) on delete set null,
  is_admin  boolean not null default false,
  primary key (hour, visitor)
);
alter table public.presence_hours enable row level security;
revoke all on public.presence_hours from anon, authenticated;
comment on table public.presence is 'Visiteurs en ligne (signal toutes les 60 s). Empreinte quotidienne, sans cookie. Serveur uniquement.';
comment on table public.presence_hours is 'Présence par heure (une ligne par visiteur et par heure), 90 jours. Serveur uniquement.';

create or replace function public.presence_ping(p_visitor text, p_user uuid default null, p_admin boolean default false, p_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  insert into public.presence (visitor, user_id, is_admin, path)
  values (left(p_visitor, 64), p_user, coalesce(p_admin, false), left(p_path, 60))
  on conflict (visitor) do update set last_seen = now(), path = excluded.path,
    user_id = coalesce(excluded.user_id, public.presence.user_id), is_admin = excluded.is_admin or public.presence.is_admin;
  insert into public.presence_hours (hour, visitor, user_id, is_admin)
  values (date_trunc('hour', now()), left(p_visitor, 64), p_user, coalesce(p_admin, false))
  on conflict (hour, visitor) do update set user_id = coalesce(excluded.user_id, public.presence_hours.user_id),
    is_admin = excluded.is_admin or public.presence_hours.is_admin;
end $$;

/* ───────── Enregistrement d'une tentative ───────── */

create or replace function public.record_login_attempt(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := nullif(lower(left(p ->> 'email', 120)), '');
  v_ip text := nullif(left(p ->> 'ip', 64), '');
  v_outcome text := p ->> 'outcome';
  v_failed boolean := v_outcome not in ('success','password_ok');
  v_last_ok timestamptz;
  v_streak integer := 0;
  v_id bigint;
begin
  perform private.assert_service();
  if v_failed then
    select max(created_at) into v_last_ok from public.login_attempts
     where status = 'success' and email is not distinct from v_email and created_at > now() - interval '24 hours';
    select count(*) + 1 into v_streak from public.login_attempts
     where status <> 'success' and email is not distinct from v_email and ip is not distinct from v_ip
       and created_at > greatest(coalesce(v_last_ok, '-infinity'), now() - interval '24 hours');
  end if;
  insert into public.login_attempts (email, ip, device_id, country, browser, os, device, outcome, password_correct, admin_target, streak, block_seconds)
  values (v_email, v_ip, left(coalesce(p ->> 'device_id', ''), 64),
    case when (p ->> 'country') ~ '^[A-Z]{2}$' then p ->> 'country' end,
    left(p ->> 'browser', 40), left(p ->> 'os', 40),
    case when p ->> 'device' in ('desktop','mobile','tablet','bot','unknown') then p ->> 'device' else 'unknown' end,
    v_outcome, (p ->> 'password_correct')::boolean, coalesce((p ->> 'admin_target')::boolean, false), v_streak,
    (p ->> 'block_seconds')::integer)
  returning id into v_id;
  return jsonb_build_object(
    'id', v_id,
    'streak', v_streak,
    -- Échecs sur le compte administrateur : depuis cette IP (15 min) et toutes IP confondues (1 h).
    'adminFailsIp', (select count(*) from public.login_attempts where admin_target and status <> 'success' and ip is not distinct from v_ip and created_at > now() - interval '15 minutes'),
    'adminFails', (select count(*) from public.login_attempts where admin_target and status <> 'success' and created_at > now() - interval '1 hour'),
    -- Comptes différents visés depuis cette IP en 1 h (attaque par liste d'identifiants).
    'ipEmails', (select count(distinct email) from public.login_attempts where status <> 'success' and v_ip is not null and ip = v_ip and created_at > now() - interval '1 hour'));
end $$;

/* ───────── Conservation ───────── */

create or replace function public.security_purge() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a integer; b integer; c integer; d integer; e integer;
begin
  perform private.assert_service();
  update public.login_attempts set ip = null, device_id = '' where ip is not null and created_at < now() - interval '30 days'; get diagnostics a = row_count;
  delete from public.login_attempts where created_at < now() - interval '180 days'; get diagnostics b = row_count;
  delete from public.login_failures where created_at < now() - interval '30 days'; get diagnostics c = row_count;
  delete from public.presence where last_seen < now() - interval '1 day'; get diagnostics d = row_count;
  delete from public.presence_hours where hour < now() - interval '90 days'; get diagnostics e = row_count;
  return jsonb_build_object('anonymized', a, 'attempts', b, 'failures', c, 'presence', d, 'presenceHours', e);
end $$;

/* ───────── Lectures admin (appelées par le serveur après vérification du rôle) ───────── */

-- Statistiques en temps réel. « En ligne » = signal reçu dans les 2 dernières minutes. Administrateurs exclus des comptages.
create or replace function public.admin_live() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t date := private.paris_today();
  w date := date_trunc('week', t)::date;
  m date := date_trunc('month', t)::date;
  day_start timestamptz := (t::timestamp at time zone 'Europe/Paris');
  week_start timestamptz := (w::timestamp at time zone 'Europe/Paris');
  month_start timestamptz := (m::timestamp at time zone 'Europe/Paris');
  r jsonb;
begin
  perform private.assert_service();
  with online as (
    select * from public.presence where last_seen > now() - interval '2 minutes'
  ), chats as (
    select created_at, day from public.ai_requests where kind = 'chat' and status <> 'blocked'
  ), students as (
    select created_at from public.profiles where role = 'student'
  )
  select jsonb_build_object(
    'generatedAt', private.ms(now()),
    'online', jsonb_build_object(
      'visitors', (select count(*) from online where not is_admin),
      'users', (select count(distinct user_id) from online where user_id is not null and not is_admin),
      'admins', (select count(*) from online where is_admin),
      'list', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'name', coalesce(p.display_name, ''), 'path', o.path, 'since', private.ms(o.first_seen), 'lastSeen', private.ms(o.last_seen)) order by o.last_seen desc)
                         from (select distinct on (user_id) * from online where user_id is not null and not is_admin order by user_id, last_seen desc) o
                         join public.profiles p on p.id = o.user_id), '[]'::jsonb)),
    'visitors', jsonb_build_object(
      'today', (select count(distinct visitor) from public.presence_hours where hour >= day_start and not is_admin)),
    'visits', jsonb_build_object(
      'today', (select coalesce(sum(value), 0) from public.analytics_daily where metric = 'visits' and day = t),
      'week', (select coalesce(sum(value), 0) from public.analytics_daily where metric = 'visits' and day >= w),
      'month', (select coalesce(sum(value), 0) from public.analytics_daily where metric = 'visits' and day >= m)),
    'accounts', jsonb_build_object(
      'total', (select count(*) from students),
      'today', (select count(*) from students where created_at >= day_start),
      'week', (select count(*) from students where created_at >= week_start),
      'month', (select count(*) from students where created_at >= month_start)),
    'messages', jsonb_build_object(
      'total', (select count(*) from chats),
      'today', (select count(*) from chats where day = t),
      'week', (select count(*) from chats where day >= w),
      'month', (select count(*) from chats where day >= m)),
    'conversations', jsonb_build_object(
      'total', (select count(*) from public.conversations),
      'today', (select count(*) from public.conversations where created_at >= day_start),
      'week', (select count(*) from public.conversations where created_at >= week_start),
      'month', (select count(*) from public.conversations where created_at >= month_start)),
    'since', jsonb_build_object(
      'presence', (select private.ms(min(hour)) from public.presence_hours),
      'visits', (select min(day) from public.analytics_daily where metric = 'visits'),
      'messages', (select min(day) from public.ai_requests))
  ) into r;
  return r;
end $$;

-- Tableau de bord : '24h' (par heure) ou '7d' / '30d' / '90d' (par jour, heure de Paris).
create or replace function public.admin_dashboard(p_range text default '7d') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t date := private.paris_today();
  n integer := case p_range when '24h' then 1 when '30d' then 30 when '90d' then 90 else 7 end;
  from_day date := t - (n - 1);
  since timestamptz := case when p_range = '24h' then date_trunc('hour', now()) - interval '23 hours' else (from_day::timestamp at time zone 'Europe/Paris') end;
  series jsonb;
begin
  perform private.assert_service();
  if p_range = '24h' then
    select coalesce(jsonb_agg(jsonb_build_object(
      't', private.ms(b.h),
      'visitors', (select count(distinct visitor) from public.presence_hours ph where ph.hour = b.h and not ph.is_admin),
      'online', (select count(distinct visitor) from public.presence_hours ph where ph.hour = b.h and not ph.is_admin),
      'users', (select count(distinct user_id) from public.presence_hours ph where ph.hour = b.h and ph.user_id is not null and not ph.is_admin),
      'signups', (select count(*) from public.profiles p where p.role = 'student' and p.created_at >= b.h and p.created_at < b.h + interval '1 hour'),
      'messages', (select count(*) from public.ai_requests a where a.kind = 'chat' and a.status <> 'blocked' and a.created_at >= b.h and a.created_at < b.h + interval '1 hour'),
      'visits', null) order by b.h), '[]'::jsonb)
      into series
      from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') b(h);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      't', private.ms((d.day::timestamp at time zone 'Europe/Paris')),
      'day', d.day,
      'visitors', (select count(distinct visitor) from public.presence_hours ph where (ph.hour at time zone 'Europe/Paris')::date = d.day and not ph.is_admin),
      -- Pic de présence : le maximum de visiteurs distincts sur une même heure de la journée.
      'online', (select coalesce(max(c), 0) from (select count(distinct visitor) c from public.presence_hours ph where (ph.hour at time zone 'Europe/Paris')::date = d.day and not ph.is_admin group by ph.hour) x),
      'users', (select count(distinct user_id) from public.presence_hours ph where (ph.hour at time zone 'Europe/Paris')::date = d.day and ph.user_id is not null and not ph.is_admin),
      'signups', (select count(*) from public.profiles p where p.role = 'student' and (p.created_at at time zone 'Europe/Paris')::date = d.day),
      'messages', (select count(*) from public.ai_requests a where a.kind = 'chat' and a.status <> 'blocked' and a.day = d.day),
      'visits', (select coalesce(sum(value), 0) from public.analytics_daily ad where ad.metric = 'visits' and ad.day = d.day)) order by d.day), '[]'::jsonb)
      into series
      from generate_series(from_day, t, interval '1 day') d(day);
  end if;
  return jsonb_build_object(
    'range', p_range,
    'series', series,
    -- Heures de forte fréquentation (heure de Paris) sur la période.
    'hours', (select jsonb_agg(jsonb_build_object('hour', h,
        'messages', (select count(*) from public.ai_requests a where a.kind = 'chat' and a.status <> 'blocked' and a.created_at >= since and a.hour = h),
        'visitors', (select count(*) from public.presence_hours ph where ph.hour >= since and not ph.is_admin and extract(hour from ph.hour at time zone 'Europe/Paris') = h)) order by h)
      from generate_series(0, 23) h),
    -- Fonctionnalités : pages vues (mesure d'audience) et modèles utilisés.
    'pages', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'views', v) order by v desc)
      from (select key, sum(value)::bigint v from public.analytics_daily where metric = 'views' and day >= (case when p_range = '24h' then t - 1 else from_day end) group by key) x), '[]'::jsonb),
    'models', coalesce((select jsonb_object_agg(tier, c) from (select tier, count(*) c from public.ai_requests where kind = 'chat' and status <> 'blocked' and tier is not null and created_at >= since group by tier) x), '{}'::jsonb),
    'attachments', (select count(*) from public.messages where role = 'user' and jsonb_array_length(attachments) > 0 and created_at >= since),
    'projects', (select count(*) from public.conversations where project_id is not null and created_at >= since),
    'since', jsonb_build_object('presence', (select private.ms(min(hour)) from public.presence_hours), 'visits', (select min(day) from public.analytics_daily where metric = 'visits'))
  );
end $$;

-- Comptes inscrits : activité et compteurs (jamais le contenu des conversations).
create or replace function public.admin_members() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'email', p.email, 'name', coalesce(p.display_name, ''), 'role', p.role, 'status', p.status,
      'createdAt', private.ms(p.created_at),
      'lastLoginAt', private.ms(coalesce(
        (select max(e.created_at) from public.events e where e.user_id = p.id and e.type in ('login','admin_login')), p.last_sign_in_at)),
      'lastSeenAt', private.ms(greatest(p.last_active_at, (select max(last_seen) from public.presence pr where pr.user_id = p.id))),
      'online', exists (select 1 from public.presence pr where pr.user_id = p.id and pr.last_seen > now() - interval '2 minutes'),
      'logins', (select count(*) from public.events e where e.user_id = p.id and e.type in ('login','admin_login')),
      'conversations', (select count(*) from public.conversations c where c.user_id = p.id),
      'messages', (select count(*) from public.ai_requests a where a.user_id = p.id and a.kind = 'chat' and a.status <> 'blocked'),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('type', x.type, 'at', private.ms(x.created_at), 'detail', x.detail) order by x.created_at desc)
          from (select type, created_at, detail from public.events e where e.user_id = p.id order by created_at desc limit 5) x), '[]'::jsonb)
    ) order by p.created_at desc) from public.profiles p), '[]'::jsonb);
end $$;

-- Tentatives de connexion des p_days derniers jours (500 au plus), regroupements suspects et alertes.
create or replace function public.admin_login_attempts(p_days integer default 7) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 180));
begin
  perform private.assert_service();
  return jsonb_build_object(
    'attempts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'at', private.ms(a.created_at), 'email', a.email, 'ip', a.ip, 'country', a.country,
        'browser', a.browser, 'os', a.os, 'device', a.device, 'outcome', a.outcome, 'status', a.status,
        'passwordCorrect', a.password_correct, 'adminTarget', a.admin_target, 'streak', a.streak, 'blockSeconds', a.block_seconds,
        'banned', exists (select 1 from public.ip_bans b where b.ip = a.ip or (a.device_id <> '' and b.ip = 'dev:' || a.device_id))
      ) order by a.created_at desc)
      from (select * from public.login_attempts where created_at >= since order by created_at desc limit 500) a), '[]'::jsonb),
    'counts', (select jsonb_build_object(
        'total', count(*), 'success', count(*) filter (where status = 'success'), 'failure', count(*) filter (where status = 'failure'),
        'blocked', count(*) filter (where status = 'blocked'), 'adminTargeted', count(*) filter (where admin_target and status <> 'success'),
        'ips', count(distinct ip) filter (where status <> 'success'))
      from public.login_attempts where created_at >= since),
    -- Historique des tentatives suspectes : au moins 2 échecs, ou une tentative ratée sur le compte administrateur.
    'suspicious', coalesce((select jsonb_agg(row_to_json(s)::jsonb order by s."lastAt" desc) from (
        select ip, max(country) as country, count(*) as attempts, count(*) filter (where status = 'failure') as failures,
               count(*) filter (where status = 'blocked') as blocked,
               array_agg(distinct email) filter (where email is not null) as emails,
               bool_or(admin_target) as "adminTarget", max(streak) as "maxStreak",
               private.ms(min(created_at)) as "firstAt", private.ms(max(created_at)) as "lastAt",
               exists (select 1 from public.ip_bans b where b.ip = l.ip) as banned
          from public.login_attempts l where created_at >= since and status <> 'success' and ip is not null
         group by ip having count(*) >= 2 or bool_or(admin_target)) s), '[]'::jsonb),
    -- Alertes : tentatives ratées sur le compte administrateur, dernières 24 h.
    'adminAlerts', jsonb_build_object(
      'last24h', (select count(*) from public.login_attempts where admin_target and status <> 'success' and created_at > now() - interval '24 hours'),
      'lastHour', (select count(*) from public.login_attempts where admin_target and status <> 'success' and created_at > now() - interval '1 hour'),
      'ips', (select count(distinct ip) from public.login_attempts where admin_target and status <> 'success' and created_at > now() - interval '24 hours'),
      'lastAt', (select private.ms(max(created_at)) from public.login_attempts where admin_target and status <> 'success')),
    'bans', coalesce((select jsonb_agg(jsonb_build_object('key', ip, 'email', email, 'reason', reason, 'createdAt', private.ms(created_at)) order by created_at desc) from public.ip_bans), '[]'::jsonb),
    'since', (select private.ms(min(created_at)) from public.login_attempts));
end $$;

-- Journal par catégorie, 50 événements par page.
create or replace function public.admin_events(p_category text default null, p_page integer default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  types text[] := case p_category
    when 'admin' then array['admin_login','account_suspended','account_reactivated','account_disabled','quota_changed','settings_changed','export','data_exported','ip_unbanned']
    when 'suspicious' then array['login_failed','login_suspicious','login_rate_limited','admin_denied','admin_alert']
    when 'blocks' then array['ip_banned','login_blocked','login_rate_limited','quota_reached','request_blocked']
    when 'signups' then array['signup']
    when 'errors' then array['ai_error','server_error']
    when 'security' then array['admin_login','login_failed','login_suspicious','login_rate_limited','login_blocked','admin_denied','ip_banned','ip_unbanned','admin_alert','account_suspended','account_disabled','account_deleted','admin_granted','admin_revoked']
    else null end;
  pg integer := greatest(coalesce(p_page, 1), 1);
begin
  perform private.assert_service();
  return jsonb_build_object(
    'total', (select count(*) from public.events where types is null or type = any (types)),
    'pageSize', 50,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', private.ms(e.created_at), 'type', e.type,
        'user', case when u.id is null then null when coalesce(u.display_name, '') <> '' then u.display_name || ' · ' || u.email else u.email end,
        'userId', e.user_id,
        'actor', case when a.id is null then null else a.email end,
        'resource', e.resource, 'before', e.before_value, 'after', e.after_value, 'detail', e.detail) order by e.created_at desc, e.id desc)
      from (select * from public.events where types is null or type = any (types) order by created_at desc, id desc limit 50 offset (pg - 1) * 50) e
      left join public.profiles u on u.id = e.user_id
      left join public.profiles a on a.id = e.actor_id), '[]'::jsonb));
end $$;

revoke execute on function public.presence_ping(text, uuid, boolean, text), public.record_login_attempt(jsonb), public.security_purge(),
  public.admin_live(), public.admin_dashboard(text), public.admin_members(), public.admin_login_attempts(integer), public.admin_events(text, integer)
  from public, anon, authenticated;
grant execute on function public.presence_ping(text, uuid, boolean, text), public.record_login_attempt(jsonb), public.security_purge(),
  public.admin_live(), public.admin_dashboard(text), public.admin_members(), public.admin_login_attempts(integer), public.admin_events(text, integer)
  to service_role;
