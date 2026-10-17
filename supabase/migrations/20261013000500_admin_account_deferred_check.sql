-- Alexandrie — création du compte interne de l'admin.
-- Supabase Auth (POST /auth/v1/admin/users) insère d'abord l'utilisateur, PUIS écrit app_metadata dans la même
-- transaction. Le contrôle « adresse admin sans app_metadata.alexandrie_admin » fait à l'insertion refusait donc
-- toujours le compte de l'admin, et la connexion admin échouait.
-- Le contrôle est déplacé dans un trigger de contrainte différé : il s'exécute à la fin de la transaction, quand
-- app_metadata est écrit. Une inscription publique avec l'adresse de l'admin reste refusée (toute la transaction est annulée).

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  is_admin boolean;
  domain text := lower(split_part(new.email, '@', 2));
begin
  select * into s from public.app_settings where id;
  is_admin := lower(new.email) = any (s.admin_emails);
  if not is_admin and cardinality(s.signup_domains) > 0 and not (domain = any (s.signup_domains)) then
    raise exception 'Inscription réservée aux adresses de l''école.' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id, lower(new.email),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60), ''),
    case when is_admin then 'admin' else 'student' end
  );
  if not is_admin then
    insert into public.events (type, user_id) values ('signup', new.id);
  end if;
  return new;
end $$;

create or replace function private.check_admin_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  v_email text;
  v_flagged boolean;
begin
  select * into s from public.app_settings where id;
  -- Valeurs relues à la fin de la transaction (et non celles de l'insertion).
  select lower(u.email), coalesce(u.raw_app_meta_data ->> 'alexandrie_admin', '') = 'true'
    into v_email, v_flagged
    from auth.users u where u.id = new.id;
  if not found then return null; end if;
  if v_email = any (s.admin_emails) and not v_flagged then
    raise exception 'Cette adresse ne peut pas être utilisée pour un compte étudiant.' using errcode = 'P0001';
  end if;
  return null;
end $$;

revoke execute on function private.handle_new_user() from public, anon, authenticated, service_role;
revoke execute on function private.check_admin_account() from public, anon, authenticated, service_role;

drop trigger if exists on_auth_user_admin_check on auth.users;
create constraint trigger on_auth_user_admin_check after insert on auth.users
  deferrable initially deferred
  for each row execute function private.check_admin_account();
