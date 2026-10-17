-- Double authentification par email (administrateur et adresses « theo… ») : connexions en attente du code.
-- `payload` est chiffré par le serveur (AES-256-GCM) : la session mise en attente n'est jamais lisible en base.
-- Accès : clé serveur uniquement, aucune politique RLS.
create table if not exists public.login_challenges (
  id            uuid primary key,
  email         text not null check (char_length(email) <= 120),
  code_hash     text not null,
  payload       text not null,
  expires_at    timestamptz not null,
  attempts      integer not null default 0,
  sends         integer not null default 1,
  last_sent_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);
create index if not exists login_challenges_email_created on public.login_challenges (email, created_at desc);
create index if not exists login_challenges_expires on public.login_challenges (expires_at);
alter table public.login_challenges enable row level security;
revoke all on public.login_challenges from anon, authenticated;

comment on table public.login_challenges is 'Connexions en attente du code de double authentification (10 minutes). Lecture et écriture : serveur uniquement.';
