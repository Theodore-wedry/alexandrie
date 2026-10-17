-- Alexandrie — RGPD : export, suppression, conservation limitée.
--   Export (droit d'accès / portabilité) : export_my_data(), appelée avec le jeton de l'étudiant.
--   Suppression du compte (droit à l'effacement) : le serveur supprime l'utilisateur via l'API Admin de Supabase Auth ;
--     les clés étrangères en cascade effacent profil, conversations, messages et compteurs.
--     Les lignes ai_requests et events sont conservées sans lien vers la personne (user_id → null) : statistiques anonymes.
--   Conservation : purge_old_data() supprime le journal et les métadonnées de requêtes au-delà de la durée choisie.

create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Connecte-toi pour exporter tes données.' using errcode = '42501'; end if;
  insert into public.events (type, user_id) values ('data_exported', uid);
  return jsonb_build_object(
    'application', 'Alexandrie',
    'exportedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'profile', (select jsonb_build_object('id', id, 'email', email, 'displayName', display_name, 'role', role, 'status', status,
                  'dailyLimit', daily_limit, 'requestsTotal', requests_total, 'createdAt', created_at, 'lastSignInAt', last_sign_in_at)
                from public.profiles where id = uid),
    'conversations', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title, 'pinned', c.pinned, 'projectId', c.project_id, 'createdAt', c.created_at, 'updatedAt', c.updated_at,
        'messages', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'attachments', m.attachments,
                        'effort', m.effort, 'status', m.status, 'feedback', m.feedback, 'createdAt', m.created_at) order by m.seq)
                      from public.messages m where m.conversation_id = c.id), '[]'::jsonb)) order by c.created_at)
      from public.conversations c where c.user_id = uid), '[]'::jsonb),
    'aiRequests', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'status', status, 'tier', tier, 'model', model,
        'inputTokens', input_tokens, 'outputTokens', output_tokens, 'durationMs', duration_ms) order by id)
      from public.ai_requests where user_id = uid), '[]'::jsonb),
    'dailyUsage', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'used', used) order by day)
      from public.daily_usage where user_id = uid), '[]'::jsonb)
  );
end $$;

-- Supprime toutes les conversations de l'étudiant connecté (« Supprimer l'historique »).
create or replace function public.delete_my_conversations() returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  delete from public.conversations where user_id = (select auth.uid());
  get diagnostics n = row_count;
  return n;
end $$;

-- Durées par défaut : 13 mois pour le journal et les métadonnées de requêtes, 90 jours pour les compteurs quotidiens.
create or replace function public.purge_old_data(p_events_days integer default 395, p_requests_days integer default 395, p_usage_days integer default 90) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a integer; b integer; c integer;
begin
  perform private.assert_service();
  delete from public.events where day < private.paris_today() - greatest(30, p_events_days); get diagnostics a = row_count;
  delete from public.ai_requests where day < private.paris_today() - greatest(30, p_requests_days) and status <> 'pending'; get diagnostics b = row_count;
  delete from public.daily_usage where day < private.paris_today() - greatest(7, p_usage_days); get diagnostics c = row_count;
  return jsonb_build_object('events', a, 'aiRequests', b, 'dailyUsage', c);
end $$;

revoke execute on function public.export_my_data(), public.delete_my_conversations() from public, anon;
grant execute on function public.export_my_data(), public.delete_my_conversations() to authenticated;
revoke execute on function public.purge_old_data(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.purge_old_data(integer, integer, integer) to service_role;
