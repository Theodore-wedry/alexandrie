-- Alexandrie — recrutement : test « Pupitre trading » (/rejoindre/trading), en complément du test IA et du test
-- trader existants (server/recruitment*.ts). Moteur entièrement déterministe (20 QCM, aucun appel au modèle) :
-- table dédiée plutôt qu'une réutilisation de recruitment_candidates/recruitment_answers, pensées pour un barème
-- noté par l'IA question par question. Les questions, les bonnes réponses et les explications restent dans le
-- code serveur (server/trading-test.ts), jamais en base.
-- Accès : clé serveur uniquement. Aucune politique RLS : anon et authenticated n'ont aucun droit.

create table if not exists public.trading_test_attempts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null check (char_length(email) <= 120),
  -- Graine du mélange des 4 propositions de chaque question (jamais envoyée au navigateur).
  seed          text not null check (char_length(seed) <= 64),
  started_at    timestamptz not null default now(),
  deadline_at   timestamptz not null,
  submitted_at  timestamptz,
  -- Hors délai (> 26 min sans réponse) : compte comme non admis pour le délai de 90 jours avant de repasser le test.
  expired       boolean not null default false,
  -- Index affiché (0-3) choisi par question, ou null si sans réponse ; null tant que non soumis.
  answers       jsonb,
  -- Score par thème (0-100), score global (0-100) et nombre de bonnes réponses parmi les 5 questions coef. 4.
  theme_scores  jsonb,
  final_score   integer check (final_score between 0 and 100),
  elite         smallint check (elite between 0 and 5),
  admitted      boolean,
  grade         text check (grade in ('A','B')),
  -- Formulaire « Rejoindre l'équipe » rempli après l'admission (prénom, nom, email, lien, phrase libre).
  candidacy     jsonb
);
-- Dernière tentative par adresse : pas de contrainte unique (un repassage après 90 jours crée une nouvelle ligne).
create index if not exists trading_test_attempts_email on public.trading_test_attempts (email, started_at desc);
create index if not exists trading_test_attempts_score on public.trading_test_attempts (final_score desc nulls last);

alter table public.trading_test_attempts enable row level security;
revoke all on public.trading_test_attempts from anon, authenticated;

comment on table public.trading_test_attempts is 'Tentatives au test de recrutement « Pupitre trading » (/rejoindre/trading). Lecture et écriture : serveur seulement.';
