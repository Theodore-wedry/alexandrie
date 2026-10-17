-- Recrutement : le champ Discord devient un réseau social libre (lien ou @pseudo, 200 caractères au plus).
alter table public.recruitment_candidates rename column discord to social;
alter table public.recruitment_candidates drop constraint if exists recruitment_candidates_discord_check;
alter table public.recruitment_candidates add constraint recruitment_candidates_social_check check (char_length(social) <= 200);
