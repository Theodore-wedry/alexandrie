-- Recrutement : questionnaire utilisé par le candidat. « main » = test complet (20 questions) ;
-- « quick » = test rapide de l'administrateur (3 questions simples), pour vérifier le parcours.
alter table public.recruitment_candidates
  add column if not exists quiz text not null default 'main' check (quiz in ('main','quick'));
