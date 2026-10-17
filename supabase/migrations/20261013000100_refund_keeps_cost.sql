-- Alexandrie — rendre une requête au quota (p_refund) ne doit pas effacer son coût :
-- une réponse arrêtée avant le premier mot peut avoir consommé des jetons d'entrée, qui comptent dans le budget.
create or replace function public.ai_finish(
  p_request bigint,
  p_status text,
  p_model text default null,
  p_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_cache_write_tokens integer default 0,
  p_cache_read_tokens integer default 0,
  p_cost_usd numeric default 0,
  p_duration_ms integer default null,
  p_ttft_ms integer default null,
  p_stop_reason text default null,
  p_error_code text default null,
  p_refund boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.ai_requests;
  s public.app_settings;
  before_eur numeric;
  after_eur numeric;
  t integer;
begin
  perform private.assert_service();
  if p_status not in ('success','error','aborted') then
    raise exception 'Statut invalide.' using errcode = '22023';
  end if;
  select * into s from public.app_settings where id;
  before_eur := (private.spend_usd() - coalesce((select estimate_usd from public.ai_requests where id = p_request and status = 'pending'), 0)) * s.eur_per_usd;

  update public.ai_requests
     set status = p_status,
         model = p_model,
         input_tokens = greatest(0, coalesce(p_input_tokens, 0)),
         output_tokens = greatest(0, coalesce(p_output_tokens, 0)),
         cache_write_tokens = greatest(0, coalesce(p_cache_write_tokens, 0)),
         cache_read_tokens = greatest(0, coalesce(p_cache_read_tokens, 0)),
         cost_usd = greatest(0, coalesce(p_cost_usd, 0)),
         duration_ms = p_duration_ms,
         ttft_ms = p_ttft_ms,
         stop_reason = p_stop_reason,
         error_code = p_error_code,
         finished_at = now()
   where id = p_request and status = 'pending'
  returning * into r;
  if not found then return null; end if;

  if p_refund and r.user_id is not null then
    update public.daily_usage
       set used = greatest(0, used - 1), opus_used = greatest(0, opus_used - (r.tier = 'opus')::int)
     where user_id = r.user_id and day = r.day;
    update public.profiles set requests_total = greatest(0, requests_total - 1) where id = r.user_id;
  end if;

  insert into public.events (type, user_id, detail)
  values (case when p_status = 'success' then 'ai_success' else 'ai_error' end, r.user_id,
          concat_ws(' · ', r.tier, nullif(p_error_code, ''), case when p_status = 'aborted' then 'interrompue' end));

  after_eur := private.spend_usd() * s.eur_per_usd;
  if s.budget_eur > 0 then
    foreach t in array array[50, 80, 95] loop
      if before_eur < s.budget_eur * t / 100 and after_eur >= s.budget_eur * t / 100 then
        insert into public.events (type, detail) values ('budget_alert', t || ' %');
      end if;
    end loop;
  end if;

  return private.quota_json(r.user_id);
end $$;
