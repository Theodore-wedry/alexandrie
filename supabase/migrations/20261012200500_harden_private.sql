-- Alexandrie — durcissement : Supabase accorde par défaut EXECUTE à anon/authenticated sur toute nouvelle fonction.
-- Les fonctions internes (schéma private) ne doivent être exécutables que par leur propriétaire,
-- sauf is_admin() (utilisée par les politiques RLS) et paris_today() (valeur par défaut de colonnes).
-- Rappel : le schéma private n'est pas exposé par l'API REST ; ceci est une défense en profondeur.

revoke execute on all functions in schema private from public, anon, authenticated, service_role;
grant execute on function private.is_admin(), private.paris_today() to authenticated, service_role;
