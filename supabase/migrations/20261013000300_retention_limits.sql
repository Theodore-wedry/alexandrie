-- Alexandrie — mêmes bornes de conservation que l'espace « Analyse » (server/admin.ts) :
-- journal 7 à 3 650 jours, mesure d'audience 7 à 395 jours (13 mois au plus, recommandation CNIL).
alter table public.app_settings drop constraint app_settings_activity_retention_days_check;
alter table public.app_settings drop constraint app_settings_analytics_retention_days_check;
alter table public.app_settings add constraint app_settings_activity_retention_days_check check (activity_retention_days between 7 and 3650);
alter table public.app_settings add constraint app_settings_analytics_retention_days_check check (analytics_retention_days between 7 and 395);
