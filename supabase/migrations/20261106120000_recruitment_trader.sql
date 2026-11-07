-- Alexandrie — recrutement : second test, « Test trader » (/recrutement/trader), sur les mêmes tables que le test IA.
-- Les questions, les bonnes réponses et les grilles restent dans le code serveur (server/recruitment-trader.ts).
-- Accès : clé serveur uniquement, comme les autres tables du recrutement (aucun droit pour anon / authenticated).

alter table public.recruitment_candidates
  add column if not exists test        text  not null default 'ia' check (test in ('ia','trader')),
  -- Chiffres tirés au hasard pour ce candidat (Q1, Q2 du test trader) : la bonne réponse est recalculée par le serveur.
  add column if not exists variant     jsonb not null default '{}'::jsonb,
  -- Empreinte SHA-256 de l'adresse IP (jamais l'IP en clair) : une tentative publique par IP au test trader.
  add column if not exists ip_hash     text  check (char_length(ip_hash) <= 64),
  add column if not exists invite_code text  check (char_length(invite_code) <= 40);

-- Une tentative par email et par test (avant : par email, tous tests confondus).
alter table public.recruitment_candidates drop constraint if exists recruitment_candidates_email_key;
create unique index if not exists recruitment_candidates_email_test on public.recruitment_candidates (email, test);
-- Une tentative publique par IP au test trader (les invitations et les tests rapides de l'admin n'y sont pas soumis).
create unique index if not exists recruitment_candidates_trader_ip on public.recruitment_candidates (ip_hash)
  where test = 'trader' and quiz = 'main' and invite_code is null and ip_hash is not null;

-- Verdict du test trader : ≥ 70 entretien (admitted), 50-69 à discuter (discuss), < 50 non (rejected).
alter table public.recruitment_candidates drop constraint if exists recruitment_candidates_status_check;
alter table public.recruitment_candidates add constraint recruitment_candidates_status_check
  check (status in ('in_progress','grading','admitted','rejected','manual_review','discuss'));

alter table public.recruitment_answers
  -- Temps avant la première frappe (ou le premier clic d'un QCM), mesuré par le navigateur : un signal, pas une preuve.
  add column if not exists first_input_ms integer check (first_input_ms >= 0),
  -- Caractères collés (le test trader mesure les collages sans les bloquer).
  add column if not exists pasted_chars   integer not null default 0;

create table if not exists public.recruitment_invites (
  code         text primary key check (char_length(code) between 8 and 40),
  test         text not null default 'trader' check (test in ('ia','trader')),
  note         text not null default '' check (char_length(note) <= 200),
  created_at   timestamptz not null default now(),
  used_at      timestamptz,
  candidate_id uuid references public.recruitment_candidates(id) on delete set null
);
alter table public.recruitment_invites enable row level security;
revoke all on public.recruitment_invites from anon, authenticated;
comment on table public.recruitment_invites is 'Invitations à usage unique au test de recrutement (lien /recrutement/trader?invite=CODE). Lecture et écriture : serveur seulement.';
