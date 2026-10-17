-- Alexandrie — historique des demandes consultable par l'administrateur.
-- Chaque requête IA garde le texte de la demande et le début de la réponse, pendant une durée réglable
-- (90 jours par défaut). Les lignes plus anciennes sont supprimées automatiquement à chaque écriture et
-- à chaque consultation : aucune tâche planifiée n'est nécessaire.
-- Accès : clé serveur uniquement (le serveur vérifie l'administrateur avant chaque lecture). Aucune politique RLS :
-- ni les utilisateurs ni le rôle « authenticated » ne peuvent lire cette table.

alter table public.app_settings
  add column if not exists request_log_retention_days integer not null default 90
  check (request_log_retention_days between 1 and 3650);

create table if not exists public.ai_request_logs (
  request_id  bigint primary key references public.ai_requests(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  status      text not null check (status in ('success','error','aborted')),
  prompt      text not null default '' check (char_length(prompt) <= 20000),
  response    text not null default '' check (char_length(response) <= 4000)
);
create index if not exists ai_request_logs_created on public.ai_request_logs (created_at desc);
create index if not exists ai_request_logs_user_created on public.ai_request_logs (user_id, created_at desc);
alter table public.ai_request_logs enable row level security;
revoke all on public.ai_request_logs from anon, authenticated;

comment on table public.ai_request_logs is 'Texte des demandes et début des réponses, pour l''administrateur. Conservé request_log_retention_days jours.';

-- Suppression des lignes trop anciennes.
create or replace function private.purge_request_logs() returns void
language plpgsql security definer set search_path = '' as $$
declare days integer;
begin
  select request_log_retention_days into days from public.app_settings where id;
  delete from public.ai_request_logs where created_at < now() - make_interval(days => coalesce(days, 90));
end $$;
revoke execute on function private.purge_request_logs() from public, anon, authenticated;

-- Écrit (ou complète) la ligne d'une requête. Appelée par le serveur à la fin de chaque requête IA.
create or replace function public.log_request_content(p_request bigint, p_user uuid, p_status text, p_prompt text, p_response text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  insert into public.ai_request_logs (request_id, user_id, status, prompt, response)
  values (p_request, p_user, p_status, left(coalesce(p_prompt, ''), 20000), left(coalesce(p_response, ''), 4000))
  on conflict (request_id) do update set status = excluded.status, prompt = excluded.prompt, response = excluded.response;
  perform private.purge_request_logs();
end $$;
revoke execute on function public.log_request_content(bigint, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.log_request_content(bigint, uuid, text, text, text) to service_role;

-- Liste paginée, de la plus récente à la plus ancienne. p_user : un seul utilisateur ; p_query : mot-clé (demande ou réponse).
create or replace function public.admin_request_logs(p_user uuid default null, p_query text default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q text := nullif(lower(trim(coalesce(p_query, ''))), '');
  lim integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  off integer := least(greatest(coalesce(p_offset, 0), 0), 100000);
  pattern text;
  result jsonb;
begin
  perform private.assert_service();
  perform private.purge_request_logs();
  -- Les caractères spéciaux de LIKE sont neutralisés : le mot-clé est cherché tel quel.
  pattern := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with filtered as (
    select l.*, p.email, coalesce(p.display_name, '') as name
      from public.ai_request_logs l
      join public.profiles p on p.id = l.user_id
     where (p_user is null or l.user_id = p_user)
       and (q is null or lower(l.prompt) like pattern or lower(l.response) like pattern)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'retentionDays', (select request_log_retention_days from public.app_settings where id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.request_id, 'userId', f.user_id, 'email', f.email, 'name', f.name,
        'at', (extract(epoch from f.created_at) * 1000)::bigint, 'status', f.status,
        'prompt', f.prompt, 'response', f.response) order by f.created_at desc, f.request_id desc)
      from (select * from filtered order by created_at desc, request_id desc limit lim offset off) f), '[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke execute on function public.admin_request_logs(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_request_logs(uuid, text, integer, integer) to service_role;

-- Lit (p_days null) ou change la durée de conservation, puis applique la purge.
create or replace function public.admin_request_log_retention(p_days integer default null, p_actor uuid default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare before integer; after integer;
begin
  perform private.assert_service();
  select request_log_retention_days into before from public.app_settings where id;
  if p_days is not null then
    if p_days < 1 or p_days > 3650 then
      raise exception 'La conservation des demandes doit être comprise entre 1 et 3 650 jours.' using errcode = '22023';
    end if;
    update public.app_settings set request_log_retention_days = p_days where id;
    if p_days <> before then
      insert into public.events (type, actor_id, resource, before_value, after_value)
      values ('settings_changed', p_actor, 'Préférence requestLogRetentionDays', before::text, p_days::text);
    end if;
    perform private.purge_request_logs();
  end if;
  select request_log_retention_days into after from public.app_settings where id;
  return after;
end $$;
revoke execute on function public.admin_request_log_retention(integer, uuid) from public, anon, authenticated;
grant execute on function public.admin_request_log_retention(integer, uuid) to service_role;
