-- Alexandrie — Row Level Security et droits.
-- Principe : tout est fermé par défaut, puis on ouvre le strict nécessaire.
--   anon           : aucun accès aux tables.
--   authenticated  : ses propres conversations, messages, profil (lecture), quota et requêtes (lecture).
--                    Un administrateur lit en plus les profils, requêtes, quotas, journal et réglages —
--                    mais JAMAIS les conversations ni les messages des étudiants.
--   service_role   : serveur Alexandrie uniquement (clé secrète, jamais dans le navigateur).

-- ───────── Fonctions d'autorisation (schéma private, non exposé) ─────────

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and role = 'admin' and status = 'active'
  )
$$;

-- Appel du serveur avec la clé secrète (ou d'un opérateur connecté directement à la base).
create or replace function private.is_service() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.role(), '') = 'service_role'
      or (coalesce(current_setting('request.jwt.claims', true), '') = '' and session_user in ('postgres', 'supabase_admin'))
$$;

create or replace function private.assert_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not (private.is_service() or private.is_admin()) then
    raise exception 'Accès réservé à l''administrateur.' using errcode = '42501';
  end if;
end $$;

create or replace function private.assert_service() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_service() then
    raise exception 'Réservé au serveur.' using errcode = '42501';
  end if;
end $$;

grant usage on schema private to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_admin(), private.paris_today() to authenticated, service_role;

-- ───────── RLS sur toutes les tables ─────────

alter table public.profiles      enable row level security;
alter table public.app_settings  enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.ai_requests   enable row level security;
alter table public.daily_usage   enable row level security;
alter table public.events        enable row level security;

-- Supabase accorde par défaut tous les droits à anon et authenticated : on repart de zéro.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Profils : lecture de son propre profil (ou de tous pour un admin) ; seul le pseudonyme est modifiable.
-- Rôle, statut, quota et compteurs ne sont pas dans les colonnes accordées : un étudiant ne peut pas les changer.
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Conversations et messages : propriétaire uniquement, aucune exception admin.
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
create policy conversations_owner on public.conversations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy messages_owner on public.messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Requêtes IA et compteurs : lecture seule (les siens ; tous pour un admin). Écriture : serveur seulement.
grant select on public.ai_requests, public.daily_usage to authenticated;
create policy ai_requests_select on public.ai_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy daily_usage_select on public.daily_usage for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- Réglages et journal : administrateurs uniquement, en lecture. Les modifications passent par des fonctions contrôlées.
grant select on public.app_settings, public.events to authenticated;
create policy app_settings_admin on public.app_settings for select to authenticated
  using ((select private.is_admin()));
create policy events_admin on public.events for select to authenticated
  using ((select private.is_admin()));

-- Le serveur (service_role) contourne la RLS ; on lui donne explicitement les droits.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
