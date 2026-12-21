-- Comment Strategy: a post's phase (test = buying off, buying = on) is set when
-- the post is first seen, so missed posts carry it too and the weekly summary
-- keeps one row per week and phase. Found in a local test of
-- 20261221085155_comment_strategy_first_hour before go-live.
create or replace function public.comment_strategy_add_posts(p_posts jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start  timestamptz;
  v_phase  text;
  v_new    int := 0;
  r        record;
begin
  select started_at, case when buying_on then 'buying' else 'test' end into v_start, v_phase
    from comment_strategy_settings;
  if v_start is null then
    return 0;
  end if;

  for r in
    insert into comment_strategy_checks
      (account_id, account_handle, media_id, permalink, media_type, caption, posted_at, due_at, status, last_error, phase)
    select (p ->> 'account_id')::bigint, p ->> 'account_handle', p ->> 'media_id', p ->> 'permalink',
           p ->> 'media_type', p ->> 'caption', (p ->> 'posted_at')::timestamptz,
           (p ->> 'posted_at')::timestamptz + interval '60 minutes',
           case when (p ->> 'posted_at')::timestamptz < now() - interval '90 minutes' then 'missed' else 'waiting' end,
           case when (p ->> 'posted_at')::timestamptz < now() - interval '90 minutes' then 'Found after its first hour had passed' end,
           v_phase
      from jsonb_array_elements(p_posts) p
     where (p ->> 'posted_at')::timestamptz >= v_start
    on conflict (media_id) do nothing
    returning id
  loop
    v_new := v_new + 1;
    perform comment_strategy_link_delivery(r.id);
  end loop;
  return v_new;
end;
$$;

revoke all on function public.comment_strategy_add_posts(jsonb) from public, anon, authenticated;
grant execute on function public.comment_strategy_add_posts(jsonb) to service_role;
