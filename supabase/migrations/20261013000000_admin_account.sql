-- Alexandrie — compte de l'administrateur.
-- L'admin se connecte avec ADMIN_EMAIL + ADMIN_PASSWORD_HASH (.env.local), jamais via Supabase Auth.
-- Le serveur lui crée un compte Auth interne (mot de passe aléatoire jamais utilisé) pour que ses requêtes IA
-- soient comptées comme les autres. Ce compte porte app_metadata.alexandrie_admin = true, champ que seule
-- la clé serveur peut écrire : une inscription publique avec l'adresse de l'admin est donc refusée par la base.

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  is_admin boolean;
  domain text := lower(split_part(new.email, '@', 2));
begin
  select * into s from public.app_settings where id;
  is_admin := lower(new.email) = any (s.admin_emails);
  if is_admin and coalesce(new.raw_app_meta_data ->> 'alexandrie_admin', '') <> 'true' then
    raise exception 'Cette adresse ne peut pas être utilisée pour un compte étudiant.' using errcode = 'P0001';
  end if;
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

-- Rôle aligné sur ADMIN_EMAIL, et seulement pour le compte interne créé par le serveur.
create or replace function public.after_sign_in(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  flagged boolean;
  wanted text;
begin
  perform private.assert_service();
  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user for update;
  if not found then return null; end if;
  select coalesce(raw_app_meta_data ->> 'alexandrie_admin', '') = 'true' into flagged from auth.users where id = p_user;
  wanted := case when p.email = any (s.admin_emails) and flagged then 'admin' else 'student' end;
  update public.profiles set role = wanted, last_sign_in_at = now() where id = p_user;
  if wanted <> p.role then
    insert into public.events (type, user_id, detail) values (case when wanted = 'admin' then 'admin_granted' else 'admin_revoked' end, p_user, 'ADMIN_EMAIL');
  end if;
  if wanted = 'student' then
    insert into public.events (type, user_id) values ('login', p_user);
  end if;
  return public.user_context(p_user);
end $$;

revoke execute on function private.handle_new_user() from public, anon, authenticated, service_role;
revoke execute on function public.after_sign_in(uuid) from public, anon, authenticated;
grant execute on function public.after_sign_in(uuid) to service_role;
