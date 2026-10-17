-- Alexandrie — enregistrement d'une conversation complète, en une transaction.
-- SECURITY INVOKER : exécutée avec les droits de l'étudiant, la RLS s'applique. Tenter d'écraser
-- la conversation ou le message d'un autre compte (même identifiant) provoque une erreur RLS.
-- Les pièces jointes sont réduites à leur nom et leur type : jamais de contenu (ni image, ni PDF).

create or replace function public.save_conversation(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  cid uuid;
  ids uuid[];
begin
  if uid is null then raise exception 'Connecte-toi pour enregistrer tes conversations.' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'messages') is distinct from 'array' then
    raise exception 'Conversation invalide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p -> 'messages') > 1000 then
    raise exception 'Conversation trop longue.' using errcode = '22023';
  end if;
  cid := (p ->> 'id')::uuid;

  insert into public.conversations (id, user_id, title, pinned, project_id, created_at)
  values (cid, uid, left(coalesce(p ->> 'title', ''), 200), coalesce((p ->> 'pinned')::boolean, false),
          nullif(left(coalesce(p ->> 'projectId', ''), 100), ''),
          coalesce(to_timestamp((p ->> 'createdAt')::numeric / 1000), now()))
  on conflict (id) do update
    set title = excluded.title, pinned = excluded.pinned, project_id = excluded.project_id;

  ids := array(select (m ->> 'id')::uuid from jsonb_array_elements(p -> 'messages') m);
  delete from public.messages where conversation_id = cid and not (id = any (ids));

  insert into public.messages (id, conversation_id, user_id, role, content, attachments, effort, status, error, feedback)
  select (m ->> 'id')::uuid, cid, uid, m ->> 'role', coalesce(m ->> 'text', ''),
         (select coalesce(jsonb_agg(jsonb_build_object('name', left(a ->> 'name', 200), 'type', left(a ->> 'type', 100))), '[]'::jsonb)
            from jsonb_array_elements(case when jsonb_typeof(m -> 'attachments') = 'array' then m -> 'attachments' else '[]'::jsonb end) a),
         nullif(m ->> 'effort', ''),
         case when (m ->> 'stopped')::boolean then 'stopped' when coalesce(m ->> 'error', '') <> '' then 'error' else 'done' end,
         nullif(left(m ->> 'error', 500), ''),
         nullif(m ->> 'feedback', '')
    from jsonb_array_elements(p -> 'messages') with ordinality as x(m, o)
   order by o
  on conflict (id) do update
    set content = excluded.content, attachments = excluded.attachments, effort = excluded.effort,
        status = excluded.status, error = excluded.error, feedback = excluded.feedback
    where messages.conversation_id = excluded.conversation_id;

  return jsonb_build_object('id', cid, 'messages', cardinality(ids));
end $$;

revoke execute on function public.save_conversation(jsonb) from public, anon;
grant execute on function public.save_conversation(jsonb) to authenticated;
