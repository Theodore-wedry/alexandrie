-- Alexandrie — schéma de base (Supabase / PostgreSQL).
-- Comptes : Supabase Auth (auth.users) + profil applicatif (public.profiles).
-- Journées et quotas : fuseau Europe/Paris.
-- Les fonctions internes vivent dans le schéma `private`, qui n'est pas exposé par l'API REST.

create schema if not exists private;
revoke all on schema private from public;

-- Jour courant à Paris (remise à zéro logique des quotas à minuit, heure de Paris).
create or replace function private.paris_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Paris')::date
$$;

-- Prochain minuit à Paris (gère les changements d'heure).
create or replace function private.next_paris_midnight() returns timestamptz
language sql stable set search_path = '' as $$
  select ((private.paris_today() + 1)::timestamp at time zone 'Europe/Paris')
$$;

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────── Comptes ─────────────────────────

create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  email           text not null,
  display_name    text check (char_length(display_name) <= 60),
  role            text not null default 'student' check (role in ('student','admin')),
  status          text not null default 'active' check (status in ('active','suspended','disabled')),
  -- Quota individuel ; null = quota par défaut de app_settings.
  daily_limit     integer check (daily_limit between 0 and 1000),
  requests_total  bigint not null default 0 check (requests_total >= 0),
  created_at      timestamptz not null default now(),
  last_sign_in_at timestamptz,
  last_active_at  timestamptz,
  updated_at      timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_created_at on public.profiles (created_at);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.touch_updated_at();

comment on table public.profiles is 'Profil applicatif de chaque compte (1–1 avec auth.users). Rôle, statut et quota ne sont modifiables que par le serveur ou un administrateur.';

-- ───────────────────────── Réglages ─────────────────────────
-- Une seule ligne. Mêmes réglages que server/config.ts, appliqués par le serveur.

create table public.app_settings (
  id                   boolean primary key default true check (id),
  daily_limit          integer not null default 4 check (daily_limit between 0 and 1000),
  admin_unlimited      boolean not null default true,
  budget_eur           numeric(12,2) not null default 5 check (budget_eur between 0 and 100000),
  eur_per_usd          numeric(8,4) not null default 0.95 check (eur_per_usd between 0.1 and 10),
  allowed_models       text[] not null default '{haiku,sonnet,opus}'
                         check (cardinality(allowed_models) > 0 and allowed_models <@ array['haiku','sonnet','opus']),
  default_tier         text not null default 'sonnet' check (default_tier in ('haiku','sonnet','opus')),
  opus_max_share       numeric(5,4) not null default 0.10 check (opus_max_share between 0 and 1),
  opus_budget_eur      numeric(12,2) not null default 1.5 check (opus_budget_eur between 0 and 100000),
  haiku_budget_eur     numeric(12,2) check (haiku_budget_eur between 0 and 100000),
  sonnet_budget_eur    numeric(12,2) check (sonnet_budget_eur between 0 and 100000),
  -- Requêtes Opus par étudiant et par jour ; null = pas de limite individuelle.
  opus_daily_per_user  integer check (opus_daily_per_user between 0 and 1000),
  opus_threshold       numeric(5,2) not null default 4 check (opus_threshold between 1 and 20),
  extra_opus_keywords  text[] not null default '{}' check (cardinality(extra_opus_keywords) <= 200),
  extra_haiku_keywords text[] not null default '{}' check (cardinality(extra_haiku_keywords) <= 200),
  max_tokens_haiku     integer not null default 3000  check (max_tokens_haiku  between 500  and 64000),
  max_tokens_sonnet    integer not null default 8000  check (max_tokens_sonnet between 1000 and 64000),
  max_tokens_opus      integer not null default 16000 check (max_tokens_opus   between 1000 and 64000),
  effort_haiku         text not null default 'low'    check (effort_haiku  in ('low','medium','high','xhigh','max')),
  effort_sonnet        text not null default 'medium' check (effort_sonnet in ('low','medium','high','xhigh','max')),
  effort_opus          text not null default 'high'   check (effort_opus   in ('low','medium','high','xhigh','max')),
  history_messages     integer not null default 6    check (history_messages between 0 and 40),
  history_chars        integer not null default 2500 check (history_chars between 200 and 50000),
  prompt_caching       boolean not null default true,
  fallbacks            boolean not null default true,
  max_attachment_mb    numeric(5,2) not null default 5 check (max_attachment_mb between 0.1 and 30),
  -- Inscriptions : domaines autorisés (vide = tous) et emails administrateurs (synchronisés depuis ADMIN_EMAILS).
  signup_domains       text[] not null default '{}',
  admin_emails         text[] not null default '{}',
  updated_at           timestamptz not null default now(),
  updated_by           uuid references public.profiles(id) on delete set null,
  constraint default_tier_allowed check (default_tier = any (allowed_models))
);
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function private.touch_updated_at();
insert into public.app_settings default values;

-- ───────────────────────── Conversations ─────────────────────────

create table public.conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title       text not null default '' check (char_length(title) <= 200),
  pinned      boolean not null default false,
  project_id  text check (char_length(project_id) <= 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Cible de la clé étrangère composite de messages : un message appartient toujours au propriétaire de sa conversation.
  unique (id, user_id)
);
create index conversations_user_updated on public.conversations (user_id, updated_at desc);
create trigger conversations_updated_at before update on public.conversations
  for each row execute function private.touch_updated_at();

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity,
  conversation_id uuid not null,
  user_id         uuid not null default auth.uid(),
  role            text not null check (role in ('user','assistant')),
  content         text not null default '' check (char_length(content) <= 200000),
  -- Noms et types des fichiers joints uniquement : jamais leur contenu.
  attachments     jsonb not null default '[]' check (jsonb_typeof(attachments) = 'array'),
  effort          text check (effort in ('faible','moyen','fort')),
  status          text not null default 'done' check (status in ('done','stopped','error')),
  error           text check (char_length(error) <= 500),
  feedback        text check (feedback in ('up','down')),
  created_at      timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.conversations(id, user_id) on delete cascade
);
create index messages_conversation_seq on public.messages (conversation_id, seq);
create index messages_user on public.messages (user_id);

-- Un nouveau message remonte la conversation dans l'historique.
create or replace function private.touch_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return new;
end $$;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function private.touch_conversation();

-- ───────────────────────── Requêtes IA et quotas ─────────────────────────

create table public.ai_requests (
  id                 bigint generated always as identity primary key,
  user_id            uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  day                date not null default private.paris_today(),
  hour               smallint not null default extract(hour from now() at time zone 'Europe/Paris')::smallint,
  kind               text not null default 'chat' check (kind in ('chat','title')),
  status             text not null default 'pending' check (status in ('pending','success','error','aborted','blocked')),
  tier               text check (tier in ('haiku','sonnet','opus')),
  model              text,
  input_tokens       integer not null default 0 check (input_tokens >= 0),
  output_tokens      integer not null default 0 check (output_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  cache_read_tokens  integer not null default 0 check (cache_read_tokens >= 0),
  -- Coût réel (USD) une fois terminée ; tant qu'elle est en cours, le pire cas est réservé dans estimate_usd.
  cost_usd           numeric(14,6) not null default 0 check (cost_usd >= 0),
  estimate_usd       numeric(14,6) not null default 0 check (estimate_usd >= 0),
  duration_ms        integer check (duration_ms >= 0),
  ttft_ms            integer check (ttft_ms >= 0),
  stop_reason        text,
  error_code         text,
  block_reason       text,
  route_score        numeric(6,2),
  route_reasons      text[],
  finished_at        timestamptz
);
create index ai_requests_day on public.ai_requests (day);
create index ai_requests_user_day on public.ai_requests (user_id, day);
create index ai_requests_tier_day on public.ai_requests (tier, day);
create index ai_requests_pending on public.ai_requests (created_at) where status = 'pending';

-- Compteur quotidien par étudiant : une ligne par (étudiant, jour de Paris).
create table public.daily_usage (
  user_id   uuid not null references public.profiles(id) on delete cascade,
  day       date not null,
  used      integer not null default 0 check (used >= 0),
  opus_used integer not null default 0 check (opus_used >= 0),
  primary key (user_id, day)
);
create index daily_usage_day on public.daily_usage (day);

-- ───────────────────────── Journal d'activité ─────────────────────────
-- Strict nécessaire : type, date, identifiants internes. Jamais de contenu de message, de mot de passe ni d'adresse IP.

create table public.events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day        date not null default private.paris_today(),
  type       text not null check (type in (
               'signup','login','login_failed','ai_success','ai_error','quota_reached','request_blocked',
               'account_suspended','account_reactivated','account_disabled','account_deleted',
               'quota_changed','settings_changed','budget_alert','admin_granted','admin_revoked','data_exported')),
  user_id    uuid references public.profiles(id) on delete set null,
  actor_id   uuid references public.profiles(id) on delete set null,
  detail     text check (char_length(detail) <= 500)
);
create index events_day on public.events (day);
create index events_type_day on public.events (type, day);
create index events_user on public.events (user_id);

-- ───────────────────────── Création automatique du profil ─────────────────────────

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  is_admin boolean;
  domain text := lower(split_part(new.email, '@', 2));
begin
  select * into s from public.app_settings where id;
  is_admin := lower(new.email) = any (s.admin_emails);
  -- Filet de sécurité : même en appelant Supabase Auth directement, seuls les domaines de l'école peuvent s'inscrire.
  if not is_admin and cardinality(s.signup_domains) > 0 and not (domain = any (s.signup_domains)) then
    raise exception 'Inscription réservée aux adresses de l''école.' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id, lower(new.email),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60), ''),
    case when is_admin then 'admin' else 'student' end
  );
  insert into public.events (type, user_id) values ('signup', new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Dernière connexion et changement d'email, recopiés depuis Supabase Auth.
create or replace function private.handle_user_updated() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set last_sign_in_at = new.last_sign_in_at,
         email = lower(new.email)
   where id = new.id
     and (last_sign_in_at is distinct from new.last_sign_in_at or email is distinct from lower(new.email));
  return new;
end $$;
create trigger on_auth_user_updated after update of last_sign_in_at, email on auth.users
  for each row execute function private.handle_user_updated();
