-- Alexandrie — deux invariants du serveur, désormais garantis par la base (valables entre plusieurs instances Vercel) :
--   1. une seule requête en cours par étudiant (code « busy ») ;
--   2. le niveau de la réponse précédente, par conversation, pour le routage des questions de suivi.

alter table public.ai_requests add column conversation_id uuid;  -- identifiant opaque, sans lien vers le contenu
create index ai_requests_conversation on public.ai_requests (conversation_id, id desc) where conversation_id is not null;
create unique index ai_requests_one_pending_per_user on public.ai_requests (user_id) where status = 'pending';

-- Contexte de routage en un seul appel : état du budget + niveau précédent de la conversation.
create or replace function public.ai_route_context(p_user uuid, p_conversation uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_service();
  return public.ai_budget_state() || jsonb_build_object(
    'previousTier', (select tier from public.ai_requests
                      where p_conversation is not null and conversation_id = p_conversation and user_id = p_user and status in ('success','aborted')
                      order by id desc limit 1),
    'busy', exists (select 1 from public.ai_requests where user_id = p_user and status = 'pending'));
end $$;

-- ai_begin : mêmes règles qu'avant, plus « busy » et l'identifiant de conversation.
drop function public.ai_begin(uuid, text, numeric, text, numeric, text[]);
create function public.ai_begin(
  p_user uuid,
  p_tier text,
  p_estimate_usd numeric,
  p_kind text default 'chat',
  p_route_score numeric default null,
  p_route_reasons text[] default null,
  p_conversation uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.app_settings;
  p public.profiles;
  u public.daily_usage;
  today date := private.paris_today();
  unlimited boolean;
  lim integer;
  code text;
  spent numeric;
  tier_spent numeric;
  tier_cap numeric;
  req_id bigint;
begin
  perform private.assert_service();
  if p_tier not in ('haiku','sonnet','opus') or p_estimate_usd is null or p_estimate_usd < 0 then
    raise exception 'Paramètres de requête invalides.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('alexandrie:ai_begin'));
  perform private.expire_stale_requests();

  select * into s from public.app_settings where id;
  select * into p from public.profiles where id = p_user;
  if not found then raise exception 'Compte inconnu.' using errcode = 'P0002'; end if;

  insert into public.daily_usage (user_id, day) values (p_user, today) on conflict do nothing;
  select * into u from public.daily_usage where user_id = p_user and day = today for update;

  unlimited := p.role = 'admin' and s.admin_unlimited;
  lim := case when unlimited then null else coalesce(p.daily_limit, s.daily_limit) end;

  if p.status <> 'active' then
    code := 'account_' || p.status;
  elsif exists (select 1 from public.ai_requests where user_id = p_user and status = 'pending') then
    -- Pas de ligne « blocked » : ce n'est pas un refus, juste un double clic ou un second onglet.
    return jsonb_build_object('ok', false, 'code', 'busy', 'quota', private.quota_json(p_user));
  elsif not (p_tier = any (s.allowed_models)) then
    code := 'model_disabled';
  elsif lim is not null and u.used >= lim then
    code := 'quota';
  elsif p_tier = 'opus' and not unlimited and s.opus_daily_per_user is not null and u.opus_used >= s.opus_daily_per_user then
    code := 'opus_limit';
  else
    spent := private.spend_usd();
    if (spent + p_estimate_usd) * s.eur_per_usd > s.budget_eur then
      code := 'budget';
    else
      tier_cap := case p_tier when 'opus' then s.opus_budget_eur when 'haiku' then s.haiku_budget_eur else s.sonnet_budget_eur end;
      if tier_cap is not null then
        tier_spent := private.spend_usd(p_tier);
        if (tier_spent + p_estimate_usd) * s.eur_per_usd > tier_cap then code := p_tier || '_budget'; end if;
      end if;
    end if;
  end if;

  if code is not null then
    insert into public.ai_requests (user_id, kind, status, tier, block_reason, route_score, route_reasons, conversation_id)
    values (p_user, p_kind, 'blocked', p_tier, code, p_route_score, p_route_reasons, p_conversation);
    insert into public.events (type, user_id, detail)
    values (case when code = 'quota' then 'quota_reached' else 'request_blocked' end, p_user, code);
    return jsonb_build_object('ok', false, 'code', code, 'quota', private.quota_json(p_user));
  end if;

  update public.daily_usage
     set used = used + 1, opus_used = opus_used + (p_tier = 'opus')::int
   where user_id = p_user and day = today;
  update public.profiles
     set requests_total = requests_total + 1, last_active_at = now()
   where id = p_user;
  insert into public.ai_requests (user_id, kind, status, tier, estimate_usd, route_score, route_reasons, conversation_id)
  values (p_user, p_kind, 'pending', p_tier, p_estimate_usd, p_route_score, p_route_reasons, p_conversation)
  returning id into req_id;

  return jsonb_build_object('ok', true, 'requestId', req_id, 'quota', private.quota_json(p_user));
end $$;

revoke execute on function public.ai_begin(uuid, text, numeric, text, numeric, text[], uuid), public.ai_route_context(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.ai_begin(uuid, text, numeric, text, numeric, text[], uuid), public.ai_route_context(uuid, uuid)
  to service_role;
