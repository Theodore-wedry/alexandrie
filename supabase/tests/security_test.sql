-- Alexandrie — tests d'accès et de sécurité (RLS, droits, quotas, RGPD).
-- Exécution : coller dans l'éditeur SQL de Supabase (ou via l'outil execute_sql), en tant que postgres.
-- Tout se déroule dans un seul bloc qui se termine TOUJOURS par une exception : la transaction est annulée,
-- aucune donnée de test ne reste en base. Le message final donne le bilan :
--   « TESTS OK : n/n »  ou  « TESTS EN ÉCHEC : … ».

do $$
declare
  a uuid := gen_random_uuid();      -- étudiant A
  b uuid := gen_random_uuid();      -- étudiant B
  adm uuid := gen_random_uuid();    -- administrateur
  conv uuid := gen_random_uuid();
  passed int := 0;
  failures text[] := '{}';
  n int;
  j jsonb;
  r1 bigint; r2 bigint;
begin
  -- ── Préparation (postgres) ──
  update public.app_settings set admin_emails = '{admin@test.invalid}', signup_domains = '{ecole.test}',
    daily_limit = 4, budget_eur = 5, admin_unlimited = true, allowed_models = '{haiku,sonnet,opus}', default_tier = 'sonnet' where id;
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@ecole.test', '{"display_name":"Alice"}', 'authenticated', 'authenticated'),
    (b, 'b@ecole.test', '{}', 'authenticated', 'authenticated');
  -- T01b : personne ne peut réserver l'adresse de l'admin par une inscription publique.
  -- Le contrôle est différé à la validation (migration admin_account_deferred_check) : on le force ici, ce bloc ne valide jamais.
  begin
    insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'admin@test.invalid', 'authenticated', 'authenticated');
    set constraints all immediate;
    failures := array_append(failures, 'T01b inscription publique avec l''adresse admin');
  exception when raise_exception then passed := passed + 1;
  end;
  set constraints all deferred;
  -- Compte interne de l'admin : créé par le serveur avec app_metadata.alexandrie_admin (champ réservé à la clé serveur).
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role) values
    (adm, 'admin@test.invalid', '{}', '{"alexandrie_admin":true}', 'authenticated', 'authenticated');

  -- T01 : inscription hors domaine refusée par la base, même sans passer par le serveur.
  begin
    insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'intrus@gmail.com', 'authenticated', 'authenticated');
    failures := array_append(failures, 'T01 inscription hors domaine acceptée');
  exception when raise_exception then passed := passed + 1;
  end;

  -- T02 : profils créés automatiquement, rôle admin selon ADMIN_EMAILS.
  if (select role from public.profiles where id = adm) = 'admin' and (select role from public.profiles where id = a) = 'student'
     and (select display_name from public.profiles where id = a) = 'Alice'
  then passed := passed + 1; else failures := array_append(failures, 'T02 profils / rôles'); end if;

  -- ══════════ Étudiant A ══════════
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- T03 : A crée sa conversation et ses messages.
  insert into public.conversations (id, title) values (conv, 'Révisions');
  insert into public.messages (conversation_id, role, content) values (conv, 'user', 'Bonjour'), (conv, 'assistant', 'Salut !');
  if (select count(*) from public.messages where conversation_id = conv) = 2 then passed := passed + 1; else failures := array_append(failures, 'T03 écriture propre'); end if;

  -- T04 : A ne peut pas créer une conversation au nom de B.
  begin
    insert into public.conversations (user_id, title) values (b, 'usurpation');
    failures := array_append(failures, 'T04 conversation au nom d''un autre');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- T05 : A ne peut pas changer son rôle, son statut, son quota ni son compteur.
  begin
    update public.profiles set role = 'admin' where id = a;
    failures := array_append(failures, 'T05 élévation de rôle');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    update public.profiles set daily_limit = 1000 where id = a;
    failures := array_append(failures, 'T05b modification du quota');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    update public.profiles set requests_total = 0, status = 'active' where id = a;
    failures := array_append(failures, 'T05c modification compteur/statut');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  -- … mais peut changer son pseudonyme.
  update public.profiles set display_name = 'Alice D.' where id = a;
  if (select display_name from public.profiles where id = a) = 'Alice D.' then passed := passed + 1; else failures := array_append(failures, 'T05d pseudonyme'); end if;

  -- T06 : A ne peut pas écrire dans les compteurs ni dans le journal des requêtes.
  begin
    insert into public.daily_usage (user_id, day, used) values (a, current_date, 0);
    failures := array_append(failures, 'T06 écriture daily_usage');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    update public.daily_usage set used = 0 where user_id = a;
    failures := array_append(failures, 'T06b remise à zéro du quota');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    insert into public.ai_requests (user_id, status) values (a, 'success');
    failures := array_append(failures, 'T06c écriture ai_requests');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- T07 : A ne peut pas appeler les fonctions du serveur (quota, budget).
  begin
    perform public.ai_begin(a, 'sonnet', 0);
    failures := array_append(failures, 'T07 ai_begin par un étudiant');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.ai_finish(1, 'success', p_refund => true);
    failures := array_append(failures, 'T07b ai_finish par un étudiant');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- T08 : A ne peut pas lire les statistiques admin ni modifier un quota.
  begin
    perform public.admin_overview();
    failures := array_append(failures, 'T08 stats admin lues par un étudiant');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.admin_update_user(a, '{"dailyLimit": 999}');
    failures := array_append(failures, 'T08b quota modifié par un étudiant');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.admin_update_settings('{"dailyLimit": 999}');
    failures := array_append(failures, 'T08c réglages modifiés par un étudiant');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- T09 : A ne voit ni les réglages, ni le journal, ni les autres profils.
  if (select count(*) from public.app_settings) = 0 and (select count(*) from public.events) = 0
     and (select count(*) from public.profiles) = 1
  then passed := passed + 1; else failures := array_append(failures, 'T09 lectures interdites'); end if;

  -- T10 : A lit son quota.
  j := public.my_quota();
  if (j ->> 'limit')::int = 4 and (j ->> 'used')::int = 0 then passed := passed + 1; else failures := array_append(failures, 'T10 my_quota ' || j::text); end if;

  -- ══════════ Étudiant B ══════════
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- T11 : B ne voit, ne modifie ni ne supprime les conversations de A.
  if (select count(*) from public.conversations) = 0 and (select count(*) from public.messages) = 0 then passed := passed + 1; else failures := array_append(failures, 'T11 lecture croisée'); end if;
  update public.conversations set title = 'piraté' where id = conv; get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, 'T11b modification croisée'); end if;
  delete from public.messages where conversation_id = conv; get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, 'T11c suppression croisée'); end if;

  -- T12 : B ne peut pas glisser un message dans la conversation de A.
  begin
    insert into public.messages (conversation_id, role, content) values (conv, 'user', 'intrusion');
    failures := array_append(failures, 'T12 message dans la conversation d''autrui');
  exception when foreign_key_violation or insufficient_privilege then passed := passed + 1;
  end;
  begin
    insert into public.messages (conversation_id, user_id, role, content) values (conv, a, 'user', 'intrusion');
    failures := array_append(failures, 'T12b message au nom d''autrui');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- T13 : l'export RGPD de B ne contient rien de A.
  j := public.export_my_data();
  if jsonb_array_length(j -> 'conversations') = 0 and j #>> '{profile,email}' = 'b@ecole.test' then passed := passed + 1; else failures := array_append(failures, 'T13 export'); end if;

  -- ══════════ Administrateur ══════════
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- T14 : l'admin ne lit PAS les conversations des étudiants.
  if (select count(*) from public.conversations) = 0 and (select count(*) from public.messages) = 0 then passed := passed + 1; else failures := array_append(failures, 'T14 admin lit les conversations'); end if;

  -- T15 : l'admin lit les statistiques et la liste des comptes.
  j := public.admin_overview();
  if (j #>> '{users,total}')::int >= 3 and jsonb_array_length(j -> 'series') = 30 and jsonb_array_length(j -> 'hourly') = 24 then passed := passed + 1; else failures := array_append(failures, 'T15 overview'); end if;
  j := public.admin_users('ecole.test');
  if jsonb_array_length(j -> 'users') = 2 then passed := passed + 1; else failures := array_append(failures, 'T15b liste'); end if;

  -- T16 : l'admin modifie un quota individuel (journalisé).
  j := public.admin_update_user(a, '{"dailyLimit": 2}');
  if (j ->> 'customLimit')::int = 2 and (j ->> 'dailyLimit')::int = 2 then passed := passed + 1; else failures := array_append(failures, 'T16 quota individuel'); end if;

  -- T17 : l'admin ne peut pas suspendre son propre compte.
  begin
    perform public.admin_update_user(adm, '{"status": "suspended"}');
    failures := array_append(failures, 'T17 auto-suspension');
  exception when invalid_parameter_value then passed := passed + 1;
  end;

  -- T18 : réglages validés par la base.
  begin
    perform public.admin_update_settings('{"dailyLimit": 5000}');
    failures := array_append(failures, 'T18 quota hors limites accepté');
  exception when check_violation then passed := passed + 1;
  end;
  begin
    perform public.admin_update_settings('{"haikuEnabled": false, "sonnetEnabled": false, "opusEnabled": false}');
    failures := array_append(failures, 'T18b aucun modèle autorisé');
  exception when invalid_parameter_value then passed := passed + 1;
  end;
  j := public.admin_update_settings('{"opusEnabled": false, "maxTokens": {"sonnet": 6000}}');
  if (j ->> 'opusEnabled')::boolean = false and (j #>> '{maxTokens,sonnet}')::int = 6000 then passed := passed + 1; else failures := array_append(failures, 'T18c réglages'); end if;

  -- T19 : l'admin ne peut pas appeler directement les fonctions du serveur.
  begin
    perform public.ai_begin(a, 'sonnet', 0);
    failures := array_append(failures, 'T19 ai_begin par un admin');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- ══════════ Anonyme ══════════
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    perform count(*) from public.profiles;
    failures := array_append(failures, 'T20 anonyme lit les profils');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.my_quota();
    failures := array_append(failures, 'T20b anonyme appelle une fonction');
  exception when insufficient_privilege then passed := passed + 1;
  end;

  -- ══════════ Serveur (service_role) : quotas ══════════
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';

  -- T21 : une seule requête en cours par étudiant (« busy »), sans ligne de refus.
  j := public.ai_begin(a, 'sonnet', 0.01, p_conversation => conv); r1 := (j ->> 'requestId')::bigint;
  j := public.ai_begin(a, 'sonnet', 0.01);
  if r1 is not null and j ->> 'code' = 'busy' then passed := passed + 1; else failures := array_append(failures, 'T21 busy ' || j::text); end if;

  -- T22 : une requête réussie enregistre jetons, coût et durée ; une requête échouée avant réponse est remboursée.
  perform public.ai_finish(r1, 'success', 'claude-sonnet-5-5', 1000, 500, 0, 0, 0.007, 1200, 300, 'end_turn');
  if (select input_tokens = 1000 and output_tokens = 500 and cost_usd = 0.007 and status = 'success' and duration_ms = 1200 from public.ai_requests where id = r1)
  then passed := passed + 1; else failures := array_append(failures, 'T22 enregistrement'); end if;
  j := public.ai_begin(a, 'sonnet', 0.01); r2 := (j ->> 'requestId')::bigint;
  j := public.ai_finish(r2, 'error', p_error_code => 'upstream', p_refund => true);
  if (j ->> 'used')::int = 1 and (j ->> 'remaining')::int = 1 then passed := passed + 1; else failures := array_append(failures, 'T22b remboursement ' || j::text); end if;

  -- T22c : quota de 2 pour A (fixé en T16) : la 2e passe, la 3e est refusée.
  j := public.ai_begin(a, 'sonnet', 0.01); r2 := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r2, 'success', 'claude-sonnet-5-5', 10, 10, 0, 0, 0.0001);
  j := public.ai_begin(a, 'sonnet', 0.01);
  if r2 is not null and (j ->> 'ok')::boolean = false and j ->> 'code' = 'quota' then passed := passed + 1; else failures := array_append(failures, 'T22c quota ' || j::text); end if;

  -- T22d : le routage retrouve le niveau précédent de la conversation.
  j := public.ai_route_context(a, conv);
  if j ->> 'previousTier' = 'sonnet' and (j ->> 'busy')::boolean = false and (j ->> 'spentUsd')::numeric > 0 then passed := passed + 1; else failures := array_append(failures, 'T22d contexte de routage ' || j::text); end if;

  -- T23 : modèle désactivé (Opus coupé en T18c) refusé côté serveur.
  j := public.ai_begin(b, 'opus', 0.01);
  if j ->> 'code' = 'model_disabled' then passed := passed + 1; else failures := array_append(failures, 'T23 modèle désactivé ' || j::text); end if;

  -- T24 : budget global : une réservation qui dépasserait le budget est refusée.
  j := public.ai_begin(b, 'sonnet', 100);
  if j ->> 'code' = 'budget' then passed := passed + 1; else failures := array_append(failures, 'T24 budget ' || j::text); end if;

  -- T25 : compte suspendu refusé.
  update public.profiles set status = 'suspended' where id = b;
  j := public.ai_begin(b, 'sonnet', 0.01);
  if j ->> 'code' = 'account_suspended' then passed := passed + 1; else failures := array_append(failures, 'T25 suspension ' || j::text); end if;

  -- T26 : l'admin est illimité.
  for n in 1..6 loop
    j := public.ai_begin(adm, 'haiku', 0.0001);
    perform public.ai_finish((j ->> 'requestId')::bigint, 'success', 'claude-haiku-5-5', 1, 1, 0, 0, 0);
  end loop;
  if (j ->> 'ok')::boolean and j #> '{quota,limit}' = 'null'::jsonb then passed := passed + 1; else failures := array_append(failures, 'T26 admin illimité ' || j::text); end if;

  -- T27 : les requêtes refusées sont comptées dans les statistiques (sans être facturées).
  if (select count(*) from public.ai_requests where status = 'blocked' and user_id in (a, b)) = 4 then passed := passed + 1; else failures := array_append(failures, 'T27 refus comptés'); end if;

  -- ══════════ RGPD : suppression ══════════
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  -- T28 : supprimer le compte de A efface profil, conversations, messages, compteurs ; les stats restent anonymes.
  delete from auth.users where id = a;
  if not exists (select 1 from public.profiles where id = a)
     and not exists (select 1 from public.conversations where id = conv)
     and not exists (select 1 from public.messages where conversation_id = conv)
     and not exists (select 1 from public.daily_usage where user_id = a)
     and exists (select 1 from public.ai_requests where id = r1 and user_id is null)
  then passed := passed + 1; else failures := array_append(failures, 'T28 suppression RGPD'); end if;

  -- Bilan : l'exception annule TOUT ce que le test a écrit.
  if cardinality(failures) = 0 then
    raise exception 'TESTS OK : %/%', passed, passed;
  else
    raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | ');
  end if;
end $$;

-- ── Historique : save_conversation (même principe : tout est annulé à la fin) ──
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  conv uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  passed int := 0; failures text[] := '{}';
begin
  update public.app_settings set signup_domains = '{}' where id;
  insert into auth.users (id, email, aud, role) values (a, 'a@ecole.test', 'authenticated', 'authenticated'), (b, 'b@ecole.test', 'authenticated', 'authenticated');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  -- T29 : ordre conservé, pièces jointes réduites au nom et au type (l'image en base64 n'est pas stockée).
  perform public.save_conversation(jsonb_build_object('id', conv, 'title', 'Maths', 'pinned', true, 'createdAt', 1760000000000,
    'messages', jsonb_build_array(
      jsonb_build_object('id', m1, 'role', 'user', 'text', 'Q1', 'attachments', jsonb_build_array(jsonb_build_object('name', 'img.png', 'type', 'image/png', 'url', 'data:image/png;base64,AAAA'))),
      jsonb_build_object('id', m2, 'role', 'assistant', 'text', 'R1', 'effort', 'moyen', 'feedback', 'up'),
      jsonb_build_object('id', m3, 'role', 'assistant', 'text', '', 'stopped', true))));
  if (select count(*) from public.messages where conversation_id = conv) = 3
     and (select attachments from public.messages where id = m1) = '[{"name":"img.png","type":"image/png"}]'::jsonb
     and (select status from public.messages where id = m3) = 'stopped'
     and (select array_agg(id order by seq) from public.messages where conversation_id = conv) = array[m1, m2, m3]
  then passed := passed + 1; else failures := array_append(failures, 'T29 sauvegarde'); end if;

  -- T30 : réécriture (message modifié, messages retirés supprimés, titre mis à jour).
  perform public.save_conversation(jsonb_build_object('id', conv, 'title', 'Maths 2', 'messages', jsonb_build_array(
      jsonb_build_object('id', m1, 'role', 'user', 'text', 'Q1 modifiée'))));
  if (select count(*) from public.messages where conversation_id = conv) = 1 and (select content from public.messages where id = m1) = 'Q1 modifiée'
     and (select title from public.conversations where id = conv) = 'Maths 2'
  then passed := passed + 1; else failures := array_append(failures, 'T30 réécriture'); end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  -- T31 : B ne peut pas écraser la conversation de A en réutilisant son identifiant.
  begin
    perform public.save_conversation(jsonb_build_object('id', conv, 'title', 'piraté', 'messages', '[]'::jsonb));
    failures := array_append(failures, 'T31 écrasement de la conversation d''autrui');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  -- T32 : réutiliser l'identifiant d'un message de A n'a aucun effet sur ce message (vérifié en T33).
  begin
    perform public.save_conversation(jsonb_build_object('id', gen_random_uuid(), 'title', 'x', 'messages', jsonb_build_array(jsonb_build_object('id', m1, 'role', 'user', 'text', 'vol'))));
  exception when insufficient_privilege or unique_violation then null;
  end;
  passed := passed + 1;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  -- T33 : les données de A sont intactes.
  if (select content from public.messages where id = m1) = 'Q1 modifiée' and (select title from public.conversations where id = conv) = 'Maths 2'
     and (select user_id from public.messages where id = m1) = a
  then passed := passed + 1; else failures := array_append(failures, 'T33 données de A modifiées'); end if;

  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── Journal admin et mesure d'audience ──
do $$
declare a uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); passed int := 0; failures text[] := '{}';
begin
  update public.app_settings set admin_emails = '{admin@test.invalid}', signup_domains = '{}' where id;
  insert into auth.users (id, email, aud, role) values (a, 'a@ecole.test', 'authenticated', 'authenticated');
  insert into auth.users (id, email, aud, role, raw_app_meta_data) values (adm, 'admin@test.invalid', 'authenticated', 'authenticated', '{"alexandrie_admin":true}');
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  perform public.analytics_bump('[{"metric":"views","key":"/chat"},{"metric":"views","key":"/chat","value":2},{"metric":"devices","key":"mobile"}]');
  perform public.log_event('settings_changed', null, adm, null, 'Réglage dailyLimit', '4', '6');
  execute 'reset role';
  -- T34–T35 : compteurs agrégés, journal avec valeurs avant/après.
  if (select value from public.analytics_daily where metric = 'views' and key = '/chat') = 3 then passed := passed + 1; else failures := array_append(failures, 'T34 analytics_bump'); end if;
  if exists (select 1 from public.events where resource = 'Réglage dailyLimit' and before_value = '4' and after_value = '6') then passed := passed + 1; else failures := array_append(failures, 'T35 journal avant/après'); end if;
  -- T36–T37 : un étudiant ne lit ni n'écrit la mesure d'audience.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.analytics_daily) = 0 then passed := passed + 1; else failures := array_append(failures, 'T36 étudiant lit l''audience'); end if;
  begin perform public.analytics_bump('[]'); failures := array_append(failures, 'T37 étudiant écrit l''audience');
  exception when insufficient_privilege then passed := passed + 1; end;
  -- T38 : l'admin la lit.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.analytics_daily) = 2 then passed := passed + 1; else failures := array_append(failures, 'T38 admin lit l''audience'); end if;
  execute 'reset role';
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── Espace Analyse : photographie, écritures admin, limite Opus, remboursement ──
do $$
declare a uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); passed int := 0; failures text[] := '{}'; j jsonb; r1 bigint; r2 bigint;
begin
  update public.app_settings set admin_emails = '{admin@test.invalid}', signup_domains = '{}', opus_daily_per_user = 0 where id;
  insert into auth.users (id, email, aud, role) values (a, 'a@ecole.test', 'authenticated', 'authenticated');
  insert into auth.users (id, email, aud, role, raw_app_meta_data) values (adm, 'admin@test.invalid', 'authenticated', 'authenticated', '{"alexandrie_admin":true}');
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  -- S1 : passer d'Opus à Sonnet (limite Opus du jour) n'est pas compté comme un refus.
  j := public.ai_begin(a, 'opus', 0.01);
  if j ->> 'code' = 'opus_limit' and not exists (select 1 from public.ai_requests where user_id = a) then passed := passed + 1; else failures := array_append(failures, 'S1 opus_limit ' || j::text); end if;
  j := public.ai_begin(a, 'sonnet', 0.01); r1 := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r1, 'success', 'claude-sonnet-5-5', 100, 50, 0, 0, 0.002, 900, 200, 'end_turn');
  -- S2 : une requête rendue au quota garde son coût (budget exact).
  j := public.ai_begin(a, 'sonnet', 0.01); r2 := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r2, 'error', 'claude-sonnet-5-5', 100, 0, 0, 0, 0.0002, p_error_code => 'upstream', p_refund => true);
  if (select refunded from public.ai_requests where id = r2) and (select cost_usd from public.ai_requests where id = r2) = 0.0002 then passed := passed + 1; else failures := array_append(failures, 'S2 remboursé mais coût gardé'); end if;
  -- S3 : actions admin journalisées avec ressource, avant, après et motif.
  perform public.admin_update_user(a, '{"status":"suspended","reason":"Abus","dailyLimit":2}', adm);
  if exists (select 1 from public.events where type = 'account_suspended' and resource = 'Compte étudiant' and before_value = 'active' and after_value = 'suspended' and detail = 'Abus' and actor_id = adm)
     and exists (select 1 from public.events where type = 'quota_changed' and before_value = 'par défaut (4)' and after_value = '2')
     and (select status_reason from public.profiles where id = a) = 'Abus'
  then passed := passed + 1; else failures := array_append(failures, 'S3 journal admin'); end if;
  -- S4 : les réglages sont journalisés valeur par valeur par le serveur, pas en bloc par la base.
  perform public.admin_update_settings('{"dailyLimit": 5}', adm);
  if not exists (select 1 from public.events where type = 'settings_changed') then passed := passed + 1; else failures := array_append(failures, 'S4 réglages sans événement global'); end if;
  -- S5 : préférences de l'espace Analyse.
  j := public.admin_update_preferences('{"initialBudgetEur": 10}', adm);
  if (j ->> 'initialBudgetEur')::numeric = 10 and exists (select 1 from public.events where resource = 'Préférence initialBudgetEur' and before_value = '5.00') then passed := passed + 1; else failures := array_append(failures, 'S5 préférences ' || j::text); end if;
  -- S6 : photographie complète et cohérente.
  j := public.admin_snapshot();
  if jsonb_array_length(j -> 'users') = 2 and jsonb_array_length(j -> 'requests') = 1 and (j #>> '{requests,0,3}')::int = 1
     and jsonb_array_length(j -> 'outcomes') = 1 and (j #>> '{outcomes,0,3}')::int = 1 and jsonb_array_length(j -> 'log') = 1
     and jsonb_array_length(j -> 'usage') = 1 and (j #>> '{usage,0,2}')::int = 1 and j ? 'alerts' and (j #>> '{prefs,initialBudgetEur}')::numeric = 10
  then passed := passed + 1; else failures := array_append(failures, 'S6 photographie ' || left(j::text, 400)); end if;
  -- S7 : un étudiant ne peut pas lire la photographie.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.admin_snapshot(); failures := array_append(failures, 'S7 étudiant lit la photographie');
  exception when insufficient_privilege then passed := passed + 1; end;
  execute 'reset role';
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── Alertes budget 50 / 80 / 95 % : une seule fois, immédiates si le budget baisse, réarmées s'il monte ──
do $$
declare adm uuid := gen_random_uuid(); passed int := 0; failures text[] := '{}'; j jsonb; r bigint; n int;
begin
  update public.app_settings set admin_emails = '{admin@test.invalid}', signup_domains = '{}', eur_per_usd = 1, budget_eur = 100, initial_budget_eur = 1, admin_unlimited = true where id;
  insert into auth.users (id, email, aud, role, raw_app_meta_data) values (adm, 'admin@test.invalid', 'authenticated', 'authenticated', '{"alexandrie_admin":true}');
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  j := public.ai_begin(adm, 'sonnet', 0.01); r := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r, 'success', 'claude-sonnet-5-5', 1, 1, 0, 0, 0.60);
  j := public.ai_begin(adm, 'sonnet', 0.01); r := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r, 'success', 'claude-sonnet-5-5', 1, 1, 0, 0, 0.01);
  execute 'reset role';
  -- B1 : 0,61 € sur 1 € → une seule alerte 50 %.
  select count(*) into n from public.events where type = 'budget_alert';
  if n = 1 and exists (select 1 from public.events where type = 'budget_alert' and detail like '50 %%') then passed := passed + 1; else failures := array_append(failures, 'B1 alerte 50 % unique (' || n || ')'); end if;
  -- B2 : budget relevé → alertes réarmées, sans nouvel événement.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  perform public.admin_update_preferences('{"initialBudgetEur": 10}', adm);
  execute 'reset role';
  if not exists (select 1 from private.budget_alerts_sent) and (select count(*) from public.events where type = 'budget_alert') = 1 then passed := passed + 1; else failures := array_append(failures, 'B2 réarmement'); end if;
  -- B3 : budget abaissé sous la dépense → alertes 50 % et 80 % émises tout de suite.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  perform public.admin_update_preferences('{"initialBudgetEur": 0.7}', adm);
  j := public.admin_snapshot();
  execute 'reset role';
  if (select count(*) from public.events where type = 'budget_alert') = 3
     and exists (select 1 from public.events where type = 'budget_alert' and detail like '80 %%')
     and j #> '{alerts,50}' <> 'null'::jsonb and j #> '{alerts,80}' <> 'null'::jsonb and j #> '{alerts,95}' = 'null'::jsonb
  then passed := passed + 1; else failures := array_append(failures, 'B3 alerte immédiate ' || (j -> 'alerts')::text); end if;
  -- B4 : nouvelle dépense sans franchir 95 % → rien de nouveau.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  j := public.ai_begin(adm, 'haiku', 0.001); r := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r, 'success', 'claude-haiku-5-5', 1, 1, 0, 0, 0.001);
  execute 'reset role';
  if (select count(*) from public.events where type = 'budget_alert') = 3 then passed := passed + 1; else failures := array_append(failures, 'B4 pas de doublon'); end if;
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── OpenMind (20261020000000) : quota ALMA du plan Gratuit, remboursement, espace de travail privé ──
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pr uuid := gen_random_uuid();
  passed int := 0; failures text[] := '{}'; j jsonb; r bigint; i int; n int;
begin
  update public.app_settings set signup_domains = '{ecole.test}', daily_limit = 5, openmind_free_daily = 4, budget_eur = 100, allowed_models = '{haiku,sonnet,opus}' where id;
  insert into auth.users (id, email, aud, role) values (a, 'a@ecole.test', 'authenticated', 'authenticated'), (b, 'b@ecole.test', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  -- O1 : 4 requêtes ALMA passent, la 5e est refusée (openmind_quota) ; le quota du chat n'a pas bougé.
  for i in 1..4 loop
    j := public.ai_begin(a, 'sonnet', 0.001, 'alma'); r := (j ->> 'requestId')::bigint;
    perform public.ai_finish(r, 'success', 'claude-sonnet-5-5', 1, 1, 0, 0, 0.001);
  end loop;
  j := public.ai_begin(a, 'sonnet', 0.001, 'review');
  if j ->> 'code' = 'openmind_quota' and (j #>> '{quota,used}')::int = 0 and (j #>> '{quota,openmind,remaining}')::int = 0
  then passed := passed + 1; else failures := array_append(failures, 'O1 quota ALMA ' || j::text); end if;
  -- O2 : le chat reste disponible.
  j := public.ai_begin(a, 'sonnet', 0.001); r := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r, 'success', 'claude-sonnet-5-5', 1, 1, 0, 0, 0.001);
  if (j ->> 'ok')::boolean then passed := passed + 1; else failures := array_append(failures, 'O2 chat bloqué'); end if;
  -- O3 : remboursement d'une requête ALMA (compte b) → rendue au compteur OpenMind.
  j := public.ai_begin(b, 'sonnet', 0.001, 'alma'); r := (j ->> 'requestId')::bigint;
  j := public.ai_finish(r, 'error', null, 0, 0, 0, 0, 0, null, null, null, 'upstream', true);
  if (j #>> '{openmind,used}')::int = 0 then passed := passed + 1; else failures := array_append(failures, 'O3 remboursement ' || j::text); end if;
  -- O4 : offre payante → pas de compteur OpenMind, quota habituel.
  update public.profiles set plan = 'rat' where id = b;
  j := public.ai_begin(b, 'sonnet', 0.001, 'alma'); r := (j ->> 'requestId')::bigint;
  perform public.ai_finish(r, 'success', 'claude-sonnet-5-5', 1, 1, 0, 0, 0.001);
  if (j -> 'quota' -> 'openmind') = 'null'::jsonb and (j #>> '{quota,used}')::int = 1 then passed := passed + 1; else failures := array_append(failures, 'O4 offre payante ' || j::text); end if;
  execute 'reset role';
  -- O5 : un étudiant ne peut pas changer son offre.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.profiles set plan = 'max' where id = a;
    failures := array_append(failures, 'O5 offre modifiable');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  -- O6 : projets, conversations et revues visibles seulement par leur propriétaire.
  insert into public.openmind_projects (id, name) values (pr, 'Mon site');
  insert into public.openmind_threads (id, project_id, title) values (gen_random_uuid(), pr, 'Accueil');
  insert into public.code_reviews (id, project_id, original) values (gen_random_uuid(), pr, '<p>test');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select (select count(*) from public.openmind_projects) + (select count(*) from public.openmind_threads) + (select count(*) from public.code_reviews) into n;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, 'O6 isolation (' || n || ')'); end if;
  -- O7 : impossible d'écrire dans le projet d'un autre.
  begin
    insert into public.openmind_threads (id, project_id) values (gen_random_uuid(), pr);
    failures := array_append(failures, 'O7 écriture dans le projet d''un autre');
  exception when foreign_key_violation or insufficient_privilege then passed := passed + 1;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── QuantX (20261021000000) : écritures réservées au serveur, lecture par le propriétaire, ordres toujours en démo ──
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  passed int := 0; failures text[] := '{}'; v int; n int;
begin
  update public.app_settings set signup_domains = '{ecole.test}' where id;
  insert into auth.users (id, email, aud, role) values (a, 'qa@ecole.test', 'authenticated', 'authenticated'), (b, 'qb@ecole.test', 'authenticated', 'authenticated');
  -- Q1 : le serveur enregistre un portefeuille démo (verrou optimiste) et ses ordres.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  v := public.quantx_commit(a, 0, '{"initial":10000,"cash":9000,"startedAt":1792540800000,"agent":{}}'::jsonb,
    '[{"ticker":"NVDA","source":"herzig","qty":5,"avg":180,"costEur":1000,"openedAt":1792540800000,"reason":"test"}]'::jsonb,
    '[{"id":"t1","at":1792540800000,"ticker":"NVDA","side":"achat","qty":5,"price":180,"currency":"USD","valueEur":999,"feeEur":1,"source":"herzig"}]'::jsonb);
  if v = 1 then passed := passed + 1; else failures := array_append(failures, 'Q1 commit ' || coalesce(v::text, 'null')); end if;
  -- Q2 : une version périmée est refusée (deux onglets).
  v := public.quantx_commit(a, 0, '{"initial":10000,"cash":1,"startedAt":1792540800000,"agent":{}}'::jsonb, '[]'::jsonb, '[]'::jsonb);
  if v is null and (select cash_eur from public.quantx_portfolios where user_id = a) = 9000 then passed := passed + 1; else failures := array_append(failures, 'Q2 verrou'); end if;
  -- Q3 : impossible d'enregistrer un ordre qui ne serait pas en démo.
  begin
    insert into public.quantx_orders (user_id, id, at, ticker, side, qty, price, currency, value_eur, fee_eur, source, demo)
    values (a, 't2', now(), 'NVDA', 'achat', 1, 1, 'USD', 1, 0, 'manuel', false);
    failures := array_append(failures, 'Q3 ordre réel accepté');
  exception when check_violation then passed := passed + 1;
  end;
  execute 'reset role';
  -- Q4 : un utilisateur ne voit que ses lignes et ne peut rien écrire.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select (select count(*) from public.quantx_portfolios) + (select count(*) from public.quantx_positions) + (select count(*) from public.quantx_orders) into n;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, 'Q4 isolation (' || n || ')'); end if;
  begin
    insert into public.quantx_profiles (user_id, first_name, risk, start_band, horizon, experience, ack_at) values (b, 'B', 'prudent', 'x', '5 ans', 'Jamais', now());
    failures := array_append(failures, 'Q5 écriture directe acceptée');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.quantx_commit(b, 0, '{"initial":10000,"cash":99999999,"startedAt":0,"agent":{}}'::jsonb, '[]'::jsonb, '[]'::jsonb);
    failures := array_append(failures, 'Q6 commit par un utilisateur');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.quantx_positions) = 1 then passed := passed + 1; else failures := array_append(failures, 'Q7 lecture par le propriétaire'); end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ── Actions Alexandrie : intentions sans engagement (verrou, plafond, prix calculé par la base, aucun accès direct) ──
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  passed int := 0; failures text[] := '{}'; j jsonb; ok boolean;
begin
  update public.app_settings set signup_domains = '{ecole.test}' where id;
  insert into auth.users (id, email, aud, role) values (a, 'sa@ecole.test', 'authenticated', 'authenticated'), (b, 'sb@ecole.test', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
  -- S1 : 10 premières actions à 1,00 € (même formule que src/lib/shares/config.ts).
  j := public.shares_reserve(a, 'sa@ecole.test', 'Sa', 10, 935, 100, 0.015);
  if (j->'intent'->>'amount_cents')::int = 1000 then passed := passed + 1; else failures := array_append(failures, 'S1 prix ' || j::text); end if;
  -- S2 : une seule intention active par compte.
  if public.shares_reserve(a, 'sa@ecole.test', 'Sa', 1, 935, 100, 0.015)->>'error' = 'exists' then passed := passed + 1; else failures := array_append(failures, 'S2 doublon'); end if;
  -- S3 : jamais plus de 935 actions.
  j := public.shares_reserve(b, 'sb@ecole.test', 'Sb', 926, 935, 100, 0.015);
  if j->>'error' = 'sold_out' and (j->>'left')::int = 925 then passed := passed + 1; else failures := array_append(failures, 'S3 plafond ' || j::text); end if;
  -- S4 : annulation, les actions repartent.
  -- (deux instructions : dans une seule, la lecture verrait l'état d'avant l'annulation)
  ok := public.shares_cancel(a, 935, 100, 0.015);
  if ok and not exists (select 1 from public.share_intents where status = 'active') then passed := passed + 1; else failures := array_append(failures, 'S4 annulation'); end if;
  execute 'reset role';
  -- S5 : un utilisateur ne lit ni n'écrit rien directement, ni n'appelle les fonctions.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform count(*) from public.share_intents;
    failures := array_append(failures, 'S5 lecture directe');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  begin
    perform public.shares_reserve(b, 'sb@ecole.test', 'Sb', 1, 935, 100, 0.015);
    failures := array_append(failures, 'S6 réservation par un utilisateur');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;

-- ══════════ Recrutement (test IA + test trader) ══════════
-- Aucun accès direct pour anon / authenticated ; une tentative par email et par test ; une tentative publique par IP au test trader.
do $$
declare
  passed int := 0;
  failures text[] := '{}';
  c1 uuid := gen_random_uuid();
begin
  insert into public.recruitment_candidates (id, first_name, last_name, email, session_token, test)
    values (c1, 'R', 'T', 'r@test.invalid', 'tok-r1', 'ia');
  -- R1 : la même adresse peut passer le test trader.
  begin
    insert into public.recruitment_candidates (first_name, last_name, email, session_token, test, ip_hash)
      values ('R', 'T', 'r@test.invalid', 'tok-r2', 'trader', 'iphash-1');
    passed := passed + 1;
  exception when unique_violation then failures := array_append(failures, 'R1 email partagé entre tests');
  end;
  -- R2 : mais pas deux fois le même test.
  begin
    insert into public.recruitment_candidates (first_name, last_name, email, session_token, test)
      values ('R', 'T', 'r@test.invalid', 'tok-r3', 'trader');
    failures := array_append(failures, 'R2 deux tentatives trader avec le même email');
  exception when unique_violation then passed := passed + 1;
  end;
  -- R3 : une seule tentative publique par IP au test trader…
  begin
    insert into public.recruitment_candidates (first_name, last_name, email, session_token, test, ip_hash)
      values ('S', 'T', 's@test.invalid', 'tok-r4', 'trader', 'iphash-1');
    failures := array_append(failures, 'R3 deux tentatives publiques depuis la même IP');
  exception when unique_violation then passed := passed + 1;
  end;
  -- R4 : … sauf sur invitation.
  begin
    insert into public.recruitment_candidates (first_name, last_name, email, session_token, test, ip_hash, invite_code)
      values ('S', 'T', 's@test.invalid', 'tok-r5', 'trader', 'iphash-1', 'invitation-test');
    passed := passed + 1;
  exception when unique_violation then failures := array_append(failures, 'R4 invitation bloquée par l''IP');
  end;
  -- R5 : aucun accès direct aux tables du recrutement.
  execute 'set local role anon';
  begin
    perform count(*) from public.recruitment_invites;
    failures := array_append(failures, 'R5 lecture des invitations par anon');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  execute 'reset role';
  execute 'set local role authenticated';
  begin
    perform count(*) from public.recruitment_candidates;
    failures := array_append(failures, 'R5b lecture des candidats par un utilisateur');
  exception when insufficient_privilege then passed := passed + 1;
  end;
  execute 'reset role';
  if cardinality(failures) = 0 then raise exception 'TESTS OK : %/%', passed, passed;
  else raise exception 'TESTS EN ÉCHEC (% réussis) : %', passed, array_to_string(failures, ' | '); end if;
end $$;
