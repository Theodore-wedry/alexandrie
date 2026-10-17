-- Blocage par appareil et par IP : 3 mots de passe différents refusés pour un même email depuis un même appareil
-- (cookie alx_dev) ou une même IP → l'appareil ET l'IP sont bannis. Clés de ban : l'IP, ou 'dev:<id>' pour l'appareil.
-- `pw_hash` est une empreinte HMAC calculée par le serveur : le mot de passe essayé n'est jamais stocké.
-- Débloquer : delete from public.ip_bans where ip in ('<ip>', 'dev:<id>');  (ou delete from public.ip_bans; pour tout lever)
-- Accès : clé serveur uniquement, aucune politique RLS.
create table if not exists public.login_failures (
  id          bigint generated always as identity primary key,
  ip          text not null check (char_length(ip) <= 64),
  device      text not null default '' check (char_length(device) <= 64),
  email       text not null check (char_length(email) <= 120),
  pw_hash     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists login_failures_ip_email on public.login_failures (ip, email, created_at desc);
create index if not exists login_failures_device_email on public.login_failures (device, email, created_at desc);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from anon, authenticated;

create table if not exists public.ip_bans (
  ip          text primary key check (char_length(ip) <= 80),
  email       text,
  linked      text,
  reason      text not null default '3 mots de passe différents',
  created_at  timestamptz not null default now()
);
alter table public.ip_bans enable row level security;
revoke all on public.ip_bans from anon, authenticated;

comment on table public.ip_bans is 'Adresses IP bloquées (toute l’API répond 403). Supprimer la ligne pour débloquer.';
comment on table public.login_failures is 'Échecs de connexion (empreinte du mot de passe, jamais le mot de passe). Serveur uniquement.';
