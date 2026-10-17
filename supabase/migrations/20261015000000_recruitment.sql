-- Alexandrie — recrutement : test de connaissances en IA (page publique /rejoindre).
-- Les questions et les critères de correction ne sont PAS en base : ils restent dans le code serveur
-- (server/recruitment-questions.ts), jamais dans le bundle du navigateur.
-- Accès : clé serveur uniquement. Le serveur contrôle le jeton de session du candidat et l'administrateur
-- avant chaque lecture ou écriture. Aucune politique RLS : anon et authenticated n'ont aucun droit.

create table if not exists public.recruitment_candidates (
  id              uuid primary key default gen_random_uuid(),
  first_name      text not null check (char_length(first_name) between 1 and 60),
  last_name       text not null check (char_length(last_name) between 1 and 60),
  email           text not null unique check (char_length(email) <= 120),
  discord         text not null default '' check (char_length(discord) <= 60),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  total_time_s    integer,
  final_score     numeric(5,2),
  -- in_progress → grading → admitted | rejected | manual_review
  status          text not null default 'in_progress'
                  check (status in ('in_progress','grading','admitted','rejected','manual_review')),
  suspicion_level text check (suspicion_level in ('low','medium','high')),
  contacted       boolean not null default false,
  admin_notes     text not null default '' check (char_length(admin_notes) <= 5000),
  -- Empreinte SHA-256 du jeton remis au candidat (le jeton lui-même n'est jamais stocké).
  session_token   text not null unique
);
create index if not exists recruitment_candidates_score on public.recruitment_candidates (final_score desc nulls last);

create table if not exists public.recruitment_answers (
  id                bigint generated always as identity primary key,
  candidate_id      uuid not null references public.recruitment_candidates(id) on delete cascade,
  question_index    smallint not null check (question_index between 0 and 99),
  question_text     text not null,
  answer_text       text not null default '' check (char_length(answer_text) <= 5000),
  sent_at           timestamptz not null default now(),
  answered_at       timestamptz,
  time_spent_s      integer,
  paste_attempts    integer not null default 0,
  tab_switches      integer not null default 0,
  keystrokes        integer not null default 0,
  max_single_insert integer not null default 0,
  score             integer check (score between 0 and 100),
  correct_points    jsonb not null default '[]'::jsonb,
  errors            jsonb not null default '[]'::jsonb,
  ai_comment        text not null default '',
  unique (candidate_id, question_index)
);

alter table public.recruitment_candidates enable row level security;
alter table public.recruitment_answers    enable row level security;
revoke all on public.recruitment_candidates from anon, authenticated;
revoke all on public.recruitment_answers    from anon, authenticated;

comment on table public.recruitment_candidates is 'Candidats au test de recrutement IA (/rejoindre). Lecture : administrateur via le serveur.';
comment on table public.recruitment_answers    is 'Réponses au test de recrutement, signaux anti-triche et correction IA.';
